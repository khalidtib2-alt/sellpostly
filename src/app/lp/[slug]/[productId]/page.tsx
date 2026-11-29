import OwnerShopNav from '../../../shop/owner-shop-nav';
import {cache} from 'react';
import {notFound} from 'next/navigation';
import {publicFunnel} from '../../../../lib/public-product';
import {productDestination,productShareUrl} from '../../../shop/product-links';
import ProductLanding from '../../../shop/product-landing';

export const revalidate = 60;
export function generateStaticParams(){return [];}
const load = cache(publicFunnel);
type Props = {params:Promise<{slug:string;productId:string}>};

export async function generateMetadata({params}:Props){
  const {slug,productId}=await params;
  const data=await load(slug,productId);
  if(!data)return {robots:{index:false,follow:false}};
  const {shop,product}=data;
  const title=product.name+' | '+shop.name;
  const description=product.description?.slice(0,160);
  const url=productShareUrl(productDestination(product,shop.shopMode,slug));
  return {title,description,alternates:{canonical:url},openGraph:{title,description,url,images:product.image.startsWith('https://')?[product.image]:[]}};
}

export default async function Page({params}:Props){
  const {slug,productId}=await params;
  const data=await load(slug,productId);
  if(!data)notFound();
  const {shop}=data;
  return <><style>{'body > header, body > footer {display:none;}'}</style><OwnerShopNav shopId={shop.shopId} shopMode={shop.shopMode} storeMode={shop.storeMode}/><ProductLanding shop={shop} productId={productId} slug={slug} verified={shop.verified} funnel/></>;
}
