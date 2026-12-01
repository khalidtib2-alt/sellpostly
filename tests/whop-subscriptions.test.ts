import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {whopCheckoutUrl} from '../src/lib/whop-checkout';
import {handleWhopWebhook, processWhopEvent, verifyWhopSignature} from '../src/lib/whop-webhook';
import {sellerPlan} from '../src/lib/seller-plan';
import {backOfficePlan} from '../src/lib/back-office-service';
import {GET} from '../src/app/api/checkout/route';
import {POST} from '../src/app/api/webhooks/whop/route';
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

test('Whop dashboard test deliveries and unknown buyers receive HTTP 200 after signature verification', async (t) => {
  const pg = new PGlite();
  const query: Query = async (sql, args) => (await pg.query(sql, args)).rows as Awaited<ReturnType<Query>>;
  const secret = 'ws_dashboard-regression-test';
  for (const [name, value] of Object.entries({WHOP_WEBHOOK_SECRET:secret, WHOP_API_KEY:'synthetic-key'})) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  t.after(() => pg.close());
  const lookup = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected Whop API lookup'); });
  await pg.exec(await readFile('src/db/schema.sql', 'utf8'));
  const timestamp = String(Math.floor(Date.now() / 1000));
  const payload = {
    api_version:'v1', type:'membership.activated', timestamp:new Date().toISOString(),
    data:{id:'mem_sample', user:{email:'unmatched@example.com'}, product:{id:'prod_sample'}},
  };
  function request(event: object, valid = true) {
    const body = JSON.stringify(event);
    const signature = createHmac('sha256', secret).update('msg_sample.' + timestamp + '.' + body).digest('base64');
    return new Request('https://sellpostly.example/api/webhooks/whop', {
      method:'POST', body,
      headers:{'webhook-id':'msg_sample', 'webhook-timestamp':timestamp,
        'webhook-signature':'v1,' + (valid ? signature : Buffer.alloc(32).toString('base64'))},
    });
  }

  const expected = {received:true, ignored:'user_not_found'};
  const markedTest = {...payload, is_test:true};
  const dashboardResponse = await POST(request(markedTest));
  assert.equal(dashboardResponse.status, 200);
  assert.deepEqual(await dashboardResponse.json(), expected);
  assert.equal((await POST(request(markedTest, false))).status, 401);

  const unmatchedResponse = await handleWhopWebhook(request(payload), query);
  assert.equal(unmatchedResponse.status, 200);
  assert.deepEqual(await unmatchedResponse.json(), expected);
  assert.equal(lookup.mock.callCount(), 0);
  assert.equal((await query('SELECT * FROM whop_memberships', [])).length, 0);

  const log = t.mock.method(console, 'error', () => {});
  const failedResponse = await handleWhopWebhook(request(payload), async () => {
    throw new Error('Database connection failed for buyer@example.com using ' + secret);
  });
  assert.equal(failedResponse.status, 503);
  assert.deepEqual(await failedResponse.json(), {error:'WEBHOOK_PROCESSING_FAILED'});
  assert.deepEqual(log.mock.calls[0].arguments, [
    'Whop webhook processing failed:', 'Database connection failed for [email] using [redacted]',
  ]);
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
