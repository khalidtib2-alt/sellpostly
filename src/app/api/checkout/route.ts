import {db} from '../../../lib/db';
import {resolveSellerPlan} from '../../../lib/resolve-seller-plan';
import {whopCheckoutUrl} from '../../../lib/whop-checkout';
import {locale} from '../../../lib/locale';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const plan = params.get('plan');
  const headers = {'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer'};
  if (plan !== 'pro' && plan !== 'b2b') return Response.json({error:'INVALID_PLAN'}, {status:400, headers});
  try {
    const seller = await resolveSellerPlan(request);
    let email: string | undefined;
    if (seller && process.env.DATABASE_URL) {
      const sql = await db();
      const [account] = await sql.query(`SELECT coalesce(nullif(trim(a.email),''),
        (SELECT nullif(trim(s.email),'') FROM shop_account_links l JOIN subscriptions s ON s.owner_key=l.pro_owner
         WHERE l.account_owner=a.owner_key),
        (SELECT trim(seller_email) FROM shops WHERE owner_key=a.owner_key AND deleted_at IS NULL
         AND trim(seller_email)<>'' ORDER BY updated_at DESC LIMIT 1)) AS email
        FROM subscriptions a WHERE a.owner_key=$1`, [seller.ownerKey]);
      email = account?.email;
      if (params.has('locale') && request.headers.get('sec-fetch-site')!=='cross-site') {
        await sql.query('UPDATE subscriptions SET language=$2 WHERE owner_key=$1 AND language IS DISTINCT FROM $2',
          [seller.ownerKey,locale(params.get('locale'))]);
      }
    }
    const url = whopCheckoutUrl(plan, email);
    if (request.headers.get('accept') === 'application/json') return Response.json({url}, {headers});
    return new Response(null, {status:303, headers:{...headers, Location:url}});
  } catch {
    return Response.json({error:'CHECKOUT_UNAVAILABLE'}, {status:503, headers});
  }
}
