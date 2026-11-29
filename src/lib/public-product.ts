import {publicShop} from './db';
import {findProductStore} from './product-store';
import {landingEnabled} from '../app/shop/product-links';

export async function publicFunnel(slug: string, id: string) {
  const shop = await findProductStore(slug,id,undefined,(key,mode)=>publicShop(key,undefined,mode));
  const product = shop?.products.find(item=>item.id===id);
  if (!shop || shop.suspended || !product || !landingEnabled(shop.shopMode,product)) return null;
  return {shop,product};
}
