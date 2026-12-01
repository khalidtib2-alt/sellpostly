import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {whopCheckoutUrl} from '../src/lib/whop-checkout';
import {processWhopEvent, verifyWhopSignature} from '../src/lib/whop-webhook';
import {sellerPlan} from '../src/lib/seller-plan';
import {backOfficePlan} from '../src/lib/back-office-service';
import {GET} from '../src/app/api/checkout/route';
import type {Query} from '../src/lib/order-service';

test('checkout selects the matching Whop plan and encodes the account email', async () => {
  assert.equal(whopCheckoutUrl('pro', undefined, {}), 'https://whop.com/sellpostly/sellpostly-creator-pro');
  assert.equal(whopCheckoutUrl('b2b', undefined, {}), 'https://whop.com/sellpostly/sellpostly-b2b-brands-agencies');
  const url = new URL(whopCheckoutUrl('b2b', 'seller+plans@example.com', {
    WHOP_B2B_CHECKOUT_URL: 'https://whop.com/checkout/plan_abc?ref=shop&email=old',
  }));
  assert.equal(url.pathname, '/checkout/plan_abc');
  assert.equal(url.searchParams.get('email'), 'seller+plans@example.com');
  assert.equal(url.searchParams.get('ref'), 'shop');
  const response = await GET(new Request('https://sellpostly.example/api/checkout?plan=pro&email=untrusted@example.com'));
  assert.equal(response.status, 303);
  assert.equal(new URL(response.headers.get('location')!).searchParams.has('email'), false);
});

test('signature verification accepts Standard Webhooks and Whop keys and rejects stale or modified messages', () => {
  const timestamp = 1_800_000_000;
  const body = '{"type":"membership.activated"}';
  const key = Buffer.from('standard-signing-key');
  for (const [secret, signingKey] of [
    ['whsec_' + key.toString('base64'), key],
    ['ws_synthetic-test-secret', Buffer.from('ws_synthetic-test-secret')],
  ] as const) {
    const signature = createHmac('sha256', signingKey).update('msg_a.' + timestamp + '.' + body).digest('base64');
    const headers = new Headers({'webhook-id':'msg_a', 'webhook-timestamp':String(timestamp),
      'webhook-signature':'v0,ignored v1,' + signature});
    assert.equal(verifyWhopSignature(body, headers, secret, timestamp * 1000), true);
    assert.equal(verifyWhopSignature(body + ' ', headers, secret, timestamp * 1000), false);
    assert.equal(verifyWhopSignature(body, headers, secret, (timestamp + 301) * 1000), false);
  }
});

test('signed-event processor grants Pro and B2B, deduplicates deliveries and revokes only the ended membership', async () => {
  const pg = new PGlite();
  const query: Query = async (sql, args) => (await pg.query(sql, args)).rows as Awaited<ReturnType<Query>>;
  const owner = 'f'.repeat(64);
  const timestamp = 1_800_000_000;
  const send = (type: string, data: object, seconds: number, id: string) =>
    processWhopEvent({type, data}, String(timestamp + seconds), query, '', id);
  try {
    await pg.exec(await readFile('src/db/schema.sql', 'utf8'));
    await query("INSERT INTO subscriptions(owner_key,provider,email) VALUES ($1,'free','buyer@example.com')", [owner]);
    const pro = {id:'mem_pro', user:{email:'Buyer@Example.com'}, product:{title:'SellPostly Creator Pro'}};
    assert.equal(await send('membership.activated', pro, 1, 'evt_pro'), 'accepted');
    assert.equal(await sellerPlan(owner, query), 'pro');
    assert.equal(await backOfficePlan(owner, query), 'pro');

    const b2b = {id:'pay_b2b', membership_id:'mem_b2b', metadata:{userId:owner},
      amount_charged:{amount:'49.00', currency:'usd'}};
    assert.equal(await send('payment.succeeded', b2b, 2, 'evt_b2b'), 'accepted');
    assert.equal(await backOfficePlan(owner, query), 'b2b');
    assert.equal(await send('membership.deactivated', {id:'mem_b2b'}, 3, 'evt_b2b_end'), 'accepted');
    assert.equal(await backOfficePlan(owner, query), 'pro');
    assert.equal(await send('payment.succeeded', b2b, 4, 'evt_b2b'), 'ignored');

    assert.equal(await send('membership.deactivated', {id:'mem_pro'}, 5, 'evt_pro_end'), 'accepted');
    assert.equal(await send('membership.activated', pro, 1, 'evt_old'), 'ignored');
    assert.equal(await sellerPlan(owner, query), 'free');
    assert.equal(await backOfficePlan(owner, query), 'free');
    assert.equal((await query('SELECT * FROM whop_memberships', [])).length, 2);
  } finally {
    await pg.close();
  }
});
