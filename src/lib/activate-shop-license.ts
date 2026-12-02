import 'server-only';
import {body,failure,json} from './api-utils';
import {backOfficePlan} from './back-office-service';
import {db} from './db';
import {activateLicense,licenseFormat} from './license-keys';
import {ShopError} from './multi-shop-service';
import {object,text} from './order-validation';
import {verifyProKey} from './pro-auth';
import {freeOwner,resolveSellerPlan,sellerCredential} from './resolve-seller-plan';
import {sellerPlan} from './seller-plan';
import type {Query} from './order-service';

const run:Query=async(sql,args)=>(await db()).query(sql,args);

export async function activateShopLicense(request:Request,query:Query=run) {
  const origin=request.headers.get('origin');
  if ((origin && origin!==new URL(request.url).origin) || request.headers.get('sec-fetch-site')==='cross-site') {
    return json({error:'INVALID_ORIGIN'},403);
  }
  try {
    const key=text(object(await body(request,2048)).key,256);
    const issued=key.toUpperCase();
    const databaseReady=query!==run||Boolean(process.env.DATABASE_URL);
    let owner:string|null=null;
    if (databaseReady && /^SP-(?:PRO|B2B)-/i.test(key)) {
      const token=sellerCredential(request,'x-shop-key');
      const [session]=/^[a-f0-9]{64}$/i.test(token)?await query(
        "SELECT owner_key FROM subscriptions WHERE owner_key=$1 AND provider='free' AND status='active'",[freeOwner(token)]):[];
      owner=await activateLicense(issued,session?.owner_key ?? null,query);
      if (owner && await sellerPlan(owner,query)!=='pro') return json({error:'INVALID_LICENSE'},401);
    }
    if (!owner && !licenseFormat.test(issued)) {
      const headers=new Headers(request.headers);
      headers.set('x-pro-key',key);
      const legacy=await verifyProKey(key);
      if (!legacy) return json({error:'INVALID_LICENSE'},401);
      const identity=await resolveSellerPlan(new Request(request.url,{headers}),
        {...(query===run?{}:{query}),verifyKey:async()=>legacy,requireKey:true});
      if (identity?.tier==='pro') owner=identity.ownerKey;
    }
    if (!owner) return json({error:'INVALID_LICENSE'},401);
    const plan=databaseReady&&await backOfficePlan(owner,query)==='b2b'?'b2b':'pro';
    return json({valid:true,plan});
  } catch(error) {
    if (error instanceof ShopError) return json({error:error.message},error.status);
    return failure(error);
  }
}
