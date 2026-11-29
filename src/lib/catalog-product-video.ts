import 'server-only';
import {promoVideo} from '../app/shop/promo-video';
import {runShopQuery,ShopError} from './multi-shop-service';

export async function saveCatalogProductVideo(owner:string,value:unknown,query=runShopQuery){
 const body=value as {shopId?:string;mode?:string;productId?:string;videoUrl?:string;enableLandingPage?:boolean}|null;
 if(!body||typeof body.shopId!=='string'||!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(body.shopId)
  || !['personal','affiliate'].includes(body.mode||'')||typeof body.productId!=='string'||!body.productId||body.productId.length>100
  || typeof body.videoUrl!=='string'||body.videoUrl.length>2048||typeof body.enableLandingPage!=='boolean')throw new ShopError('INVALID_PRODUCT_VIDEO');
 const input=body.videoUrl.trim(),videoUrl=promoVideo(input)?.url||'';
 if(input&&!videoUrl)throw new ShopError('INVALID_PRODUCT_VIDEO');

 const column=body.mode==='personal'?'personal_catalog':'affiliate_catalog';
 const [saved]=await query(`WITH target AS MATERIALIZED (
   SELECT id,coalesce(catalog->>'shopMode','affiliate')=$3 AS current_mode,
     coalesce(${column},CASE WHEN coalesce(catalog->>'shopMode','affiliate')=$3 THEN catalog END) AS active
   FROM shops WHERE id=$1::uuid AND owner_key=$2 AND deleted_at IS NULL
     AND (store_mode='general' OR (shop_type=$3 AND seller_effective_plan(owner_key)='pro'))
   FOR NO KEY UPDATE
 ), matched AS (
   SELECT id,current_mode,active,(position-1)::text AS idx,product
   FROM target CROSS JOIN LATERAL jsonb_array_elements(coalesce(active->'products','[]'::jsonb)) WITH ORDINALITY AS p(product,position)
   WHERE product->>'id'=$4 LIMIT 1
 ), updated AS (
   SELECT id,current_mode,jsonb_set(active,ARRAY['products',idx],
     product||jsonb_build_object('videoUrl',$5::text,'videoUrlSaved',true,'promo_video_url',$5::text,'enableLandingPage',$6::boolean),false) AS active
   FROM matched
 )
 UPDATE shops s SET ${column}=u.active,catalog=CASE WHEN u.current_mode THEN u.active ELSE s.catalog END,updated_at=now()
 FROM updated u WHERE s.id=u.id RETURNING s.slug`,
 [body.shopId,owner,body.mode,body.productId,videoUrl,body.mode==='personal'||body.enableLandingPage]);
 if(!saved)throw new ShopError('PRODUCT_NOT_FOUND',404);
 return {slug:String(saved.slug),productId:body.productId,videoUrl};
}
