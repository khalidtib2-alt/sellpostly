import { pageMetadata } from '../site';
import ShopBuilder from './shop-builder';
import ProGate from './pro-gate';
export const metadata=pageMetadata('/shop','Build a Personal or Affiliate Store | SellPostly','Publish two free storefronts for products and affiliate deals. Manage separate catalogs, configure checkout, and upgrade to publish specialty shops.');
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const params=await searchParams;
  // Preserve existing buyer snapshot links; these never expose the seller builder.
  const shared=Object.prototype.hasOwnProperty.call(params,'s');
  return shared?<><style>{'body > header, body > footer { display: none; }'}</style><ShopBuilder isSharedBuyerView/></>:<ProGate/>;
}
