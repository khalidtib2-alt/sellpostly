import type {Shop} from './shop-data';
import {shopHeaders} from './multi-shop-data';

export async function saveLogo(shop: Shop, logo: string, storage: Pick<Storage,'getItem'>, request = fetch) {
  const response = await request('/api/shops/logo', {
    method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json',...shopHeaders(storage)},
    body:JSON.stringify({shopId:shop.shopId,shopMode:shop.shopMode,logo}),
  });
  if (!response.ok) throw Error('LOGO_SAVE_FAILED');
}
