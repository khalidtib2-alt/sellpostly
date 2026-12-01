import 'server-only';
import {createHmac, timingSafeEqual} from 'node:crypto';
import type {Query} from './order-service';
import type {WhopPlan} from './whop-checkout';

export function verifyWhopSignature(body: string, headers: Headers, secret: string, now = Date.now()) {
  const id = headers.get('webhook-id');
  const timestamp = headers.get('webhook-timestamp');
  const signatures = headers.get('webhook-signature');
  if (!id || !timestamp || !/^\d+$/.test(timestamp) || !signatures ||
      Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const signingSecret = secret.trim();
  const encoded = signingSecret.replace(/^whsec_/, '');
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(encoded)) return false;
  const key = signingSecret.startsWith('ws_') ? Buffer.from(signingSecret) : Buffer.from(encoded, 'base64');
  if (!key.length) return false;
  const expected = createHmac('sha256', key).update(id + '.' + timestamp + '.' + body).digest();
  return signatures.split(/\s+/).some(signature => {
    if (!/^v1,[A-Za-z0-9+/]{43}=$/.test(signature)) return false;
    return timingSafeEqual(expected, Buffer.from(signature.slice(3), 'base64'));
  });
}

const activations = new Set(['membership.activated', 'membership.went_valid', 'payment.succeeded']);
const deactivations = new Set(['membership.deactivated', 'membership.went_invalid', 'membership.expired']);

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function string(...values: unknown[]) {
  for (const value of values) if (typeof value === 'string' && value.trim()) return value.trim();
  return '';
}

async function retrieve(resource: 'memberships' | 'members' | 'payments', id: string, key: string) {
  const response = await fetch('https://api.whop.com/api/v1/' + resource + '/' + encodeURIComponent(id), {
    headers: {Authorization: 'Bearer ' + key},
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('WHOP_LOOKUP_FAILED');
  return object(await response.json());
}

function identifyPlan(data: Record<string, unknown>, membership: Record<string, unknown>): WhopPlan | null {
  const names = [membership, data].flatMap(value => {
    const plan = object(value.plan), product = object(value.product);
    return [value.plan, value.product, value.plan_id, value.variant_id, value.product_id, value.plan_title, value.product_title, value.variant_title,
      plan.id, plan.title, plan.name, product.id, product.title, product.name, product.route];
  });
  for (const [tier, url] of [
    ['b2b', process.env.WHOP_B2B_CHECKOUT_URL], ['pro', process.env.WHOP_PRO_CHECKOUT_URL],
  ] as const) {
    const id = url?.match(/\b(?:plan|prod)_[a-z0-9]+\b/i)?.[0];
    if (id && names.includes(id)) return tier;
  }
  if (names.some(name => /b2b|brands?[\s_-]+(?:and[\s_-]+)?(?:&[\s_-]+)?agenc/i.test(string(name)))) return 'b2b';
  if (names.some(name => /\bpro\b|creator[_-]?pro/i.test(string(name)))) return 'pro';
  for (const value of [membership, data]) {
    const plan = object(value.plan);
    for (const price of [value.renewal_price, plan.renewal_price, value.subtotal, value.amount, value.total, value.amount_charged]) {
      const money = object(price);
      const currency = string(money.currency, plan.base_currency, value.currency, 'usd');
      if (currency.toLowerCase() !== 'usd') continue;
      const amount = Number(money.amount ?? price);
      if (amount === 49 || amount === 4900) return 'b2b';
      if (amount === 19 || amount === 1900) return 'pro';
    }
  }
  return null;
}

export async function processWhopEvent(payload: unknown, timestamp: string, query: Query, key = process.env.WHOP_API_KEY, deliveryId?: string) {
  const event = object(payload);
  const type = string(event.type, event.action);
  const active = activations.has(type);
  if (!active && !deactivations.has(type)) return 'ignored';

  const delivery = deliveryId || string(event.id);
  if (delivery && (await query('SELECT 1 FROM whop_webhook_receipts WHERE webhook_id=$1', [delivery])).length) {
    return 'ignored';
  }
  let data = object(event.data);
  const payment = type === 'payment.succeeded';
  let membership = payment ? object(data.membership) : data;
  let id = string(membership.id, data.membership_id, payment ? data.membership : undefined);
  if (!id && payment && key && string(data.id)) {
    data = {...data, ...await retrieve('payments', string(data.id), key)};
    membership = object(data.membership);
    id = string(membership.id, data.membership_id, data.membership);
  }
  if (!id) return 'ignored';

  const createdAt = event.created_at ?? event.timestamp;
  const eventTime = typeof createdAt === 'number'
    ? new Date(createdAt < 1e12 ? createdAt * 1000 : createdAt)
    : new Date(string(createdAt) || Number(timestamp) * 1000);
  if (!Number.isFinite(eventTime.getTime())) return 'ignored';

  const [prior] = await query('SELECT owner_key, plan, event_at, active FROM whop_memberships WHERE membership_id=$1', [id]);
  if (prior && (new Date(prior.event_at) > eventTime ||
      (+new Date(prior.event_at) === +eventTime && (prior.active === active || !prior.active)))) {
    if (delivery) await query('INSERT INTO whop_webhook_receipts VALUES ($1) ON CONFLICT DO NOTHING', [delivery]);
    return 'ignored';
  }

  const buyer = () => ({
    owner: string(object(membership.metadata).userId, object(data.metadata).userId),
    email: string(data.customer_email, data.buyer_email, object(data.buyer).email, object(data.user).email,
      data.email, object(membership.user).email, object(membership.member).email, membership.email),
  });
  let identity = buyer();
  let plan = active ? identifyPlan(data, membership) : null;
  const needsIdentity = () => !prior?.owner_key && !identity.owner && !identity.email;
  let memberId = string(membership.member_id, object(membership.member).id, data.member_id);
  if (active && key && ((needsIdentity() && !memberId) || (!plan && !prior?.plan))) {
    membership = {...membership, ...await retrieve('memberships', id, key)};
    identity = buyer();
    plan = identifyPlan(data, membership);
    memberId = string(membership.member_id, object(membership.member).id, data.member_id);
  }
  if (active && key && needsIdentity() && memberId) {
    identity.email = string((await retrieve('members', memberId, key)).email);
  }
  if (active && !plan && !prior?.plan) return 'ignored';

  const [result] = await query(`WITH candidates AS (
    SELECT DISTINCT coalesce(l.account_owner, a.owner_key) AS owner_key
    FROM subscriptions a LEFT JOIN shop_account_links l ON l.pro_owner=a.owner_key
    WHERE a.status='active' AND (CASE WHEN $5::text<>'' THEN a.owner_key=$5
      ELSE $6::text<>'' AND (lower(trim(a.email))=$6 OR EXISTS (
        SELECT 1 FROM shops s WHERE s.owner_key=a.owner_key AND s.deleted_at IS NULL AND lower(trim(s.seller_email))=$6
      )) END)
  ), target AS (
    SELECT coalesce($7::text, (SELECT min(owner_key) FROM candidates HAVING count(*)=1)) AS owner_key
  ), receipt AS (
    INSERT INTO whop_webhook_receipts(webhook_id)
    SELECT $9 FROM target WHERE $9::text<>'' AND (NOT $3::boolean OR owner_key IS NOT NULL)
    ON CONFLICT DO NOTHING RETURNING webhook_id
  )
  INSERT INTO whop_memberships AS w (membership_id,owner_key,plan,active,event_at)
  SELECT $1,owner_key,coalesce($2,$8),$3,$4 FROM target
   WHERE (NOT $3::boolean OR owner_key IS NOT NULL) AND ($9='' OR EXISTS (SELECT 1 FROM receipt))
  ON CONFLICT(membership_id) DO UPDATE SET
    owner_key=coalesce(w.owner_key,excluded.owner_key), plan=coalesce(excluded.plan,w.plan),
    active=excluded.active,event_at=excluded.event_at
  WHERE w.event_at<excluded.event_at OR (w.event_at=excluded.event_at AND w.active AND NOT excluded.active)
  RETURNING membership_id`, [id, plan, active, eventTime.toISOString(), identity.owner,
    identity.email.toLowerCase(), prior?.owner_key ?? null, prior?.plan ?? null, delivery]);
  if (result || !active) return 'accepted';
  if (delivery && (await query('SELECT 1 FROM whop_webhook_receipts WHERE webhook_id=$1', [delivery])).length) return 'ignored';
  return 'unmatched';
}
