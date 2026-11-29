import {persistShop,shopHeaders} from '../app/shop/multi-shop-data';
import type {Shop} from '../app/shop/shop-data';
type DraftStorage=Pick<Storage,'getItem'|'setItem'>;
export function saveShopDraft(shop:Shop,storage:DraftStorage){persistShop(shop,storage);}
/** Explicit publishing shares the same auth and catalog validation as existing shop mutations. */
export async function publishShopDraft(shop:Shop,storage:DraftStorage,request:typeof fetch=fetch){
 saveShopDraft(shop,storage);
 return publishShopCatalog(shop,storage,request);
}
export async function publishShopCatalog(shop:Shop,storage:Pick<Storage,'getItem'>,request:typeof fetch=fetch){
 const response=await request('/api/shops',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',...shopHeaders(storage)},body:JSON.stringify(shop)});
 if(!response.ok){const result=await response.json().catch(()=>null);throw Error(['INVENTORY_CONFLICT','INVENTORY_IN_USE'].includes(result?.error)?result.error:'PUBLISH_FAILED');}
 const result=await response.json();if(typeof result.slug!=='string'||!/^[a-z0-9][a-z0-9-]{2,63}$/.test(result.slug))throw Error('INVALID_PUBLISH_RESPONSE');
 return {slug:result.slug};
}
