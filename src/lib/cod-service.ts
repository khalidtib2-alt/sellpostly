import {containsCardData} from '../app/shop/payment-config';
import 'server-only';
import {storePolicyReady} from '../app/shop/store-policy-data';
import {deliverySnapshot} from '../app/shop/digital-data';
import {db} from './db';
import {ApiError,object,text,contact,uuid,resolveOrderLines,orderLineItem} from './order-validation';
import {validateShop} from '../app/shop/shop-data';
import {codPrice,codTotal} from '../app/shop/cod-data';
import {decimalMoney} from '../app/shop/direct-prices';
import {locale} from './locale';
import {buyerPhone} from './whatsapp-replies';
import {emailAddress} from './email';
import type {Query} from './order-service';
export async function submitCodOrder(value:unknown,query:Query=async(sql,args)=>await (await db()).query(sql,args)){
 const raw=object(value);if(containsCardData(raw))throw new ApiError('CARD_DATA_NOT_ALLOWED');const slug=text(raw.slug,64),requestId=uuid(raw.request_id),buyer=object(raw.buyer);
 const buyerContact=contact(buyer.contact||buyer.phone),email=emailAddress(buyerContact);
 const phone=buyerPhone(text(buyer.phone,30)),address=text(raw.delivery_address||'',400,false),name=text(buyer.name,100);
 if(!phone)throw new ApiError('INVALID_CONTACT');
 const row=(await query(`SELECT id,coalesce(personal_catalog,catalog) AS catalog,cod_enabled,suspended FROM shops WHERE slug=$1 AND deleted_at IS NULL AND published=true AND (store_mode='general' OR seller_effective_plan(owner_key)='pro')`,[slug]))[0];
 if(!row)throw new ApiError('SHOP_NOT_FOUND',404);if(row.suspended)throw new ApiError('STORE_SUSPENDED',403);
 const shop=validateShop(row.catalog);if(!storePolicyReady(shop))throw new ApiError('STORE_POLICY_REQUIRED',409);
 if(shop.shopMode!=='personal'||row.cod_enabled===false||shop.codEnabled===false)throw new ApiError('COD_UNAVAILABLE',409);
 const lines=resolveOrderLines(shop.products,raw.items,false),total=codTotal(lines);
 if(!total)throw new ApiError('PRICE_UNAVAILABLE');
 const items=lines.map(({product,quantity,variant})=>{
  const price=codPrice(product.price)!.amount;
  return {...orderLineItem(product,quantity,variant),unit_price:decimalMoney(price),line_total:decimalMoney(price*BigInt(quantity))};
 });
 const delivery=deliverySnapshot(lines);if(delivery.digital_only&&!email)throw new ApiError('INVALID_CONTACT');if(!delivery.digital_only&&!address)throw new ApiError('INVALID_INPUT');
 const details={...delivery,...(raw.visitorId?{visitor_id:uuid(raw.visitorId)}:{}),store_name:shop.name,request_id:requestId,language:locale(raw.language),items,buyer:{name,contact:email||phone,phone,...(buyer.city?{city:text(buyer.city,100,false)}:{})},delivery_note:delivery.digital_only?'':address};
 const result=await query(`INSERT INTO orders(shop_id,gross_amount,coin,network,payment_method,escrow_status,details)
 SELECT id,$2::numeric,$5,'COD','COD','NONE',$3::jsonb FROM shops WHERE id=$1::uuid AND published=true AND suspended=false AND (store_mode='general' OR seller_effective_plan(owner_key)='pro') AND cod_enabled=true AND coalesce(personal_catalog,catalog)=$4::jsonb FOR NO KEY UPDATE
 ON CONFLICT DO NOTHING RETURNING id,status,payment_method,escrow_status,gross_amount::text,coin`,[row.id,total.amount,JSON.stringify(details),JSON.stringify(row.catalog),total.currency]);
 if(result.length)return result[0];
 const previous=await query("SELECT id,status,payment_method,escrow_status,gross_amount::text,coin FROM orders WHERE shop_id=$1::uuid AND payment_method='COD' AND details->>'request_id'=$2 AND details=$3::jsonb",[row.id,requestId,JSON.stringify(details)]);
 if(previous.length)return previous[0];throw new ApiError('CATALOG_CHANGED',409);
}
