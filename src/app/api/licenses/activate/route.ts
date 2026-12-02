import {body, failure, json} from '../../../../lib/api-utils';
import {activateLicense} from '../../../../lib/license-keys';
import {freeOwner, sellerCredential} from '../../../../lib/resolve-seller-plan';
import {db} from '../../../../lib/db';
import {object, text} from '../../../../lib/order-validation';
export const runtime='nodejs';

export async function POST(request:Request) {
  const origin=request.headers.get('origin');
  if ((origin && origin!==new URL(request.url).origin) || request.headers.get('sec-fetch-site')==='cross-site') {
    return json({error:'INVALID_ORIGIN'},403);
  }
  try {
    const input=object(await body(request,1024));
    const token=sellerCredential(request,'x-shop-key');
    let owner:string|null=null;
    if (/^[a-f0-9]{64}$/i.test(token)) {
      const [account]=await (await db()).query("SELECT owner_key FROM subscriptions WHERE owner_key=$1 AND provider='free' AND status='active'",[freeOwner(token)]);
      owner=account?.owner_key ?? null;
    }
    const activated=await activateLicense(text(input.key,128).toUpperCase(),owner);
    return activated?json({valid:true}):json({error:'INVALID_LICENSE'},401);
  } catch (error) { return failure(error); }
}
