'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {useLanguage} from '../language-context';
import {officeMessage} from '../dashboard/back-office-messages';
import {cartLineAvailable,cartLineName,checkoutItem,type CartLine} from './cart-data';
import {codMessage,codTotal} from './cod-data';
import {digitalOnly} from './digital-data';
import {storePolicyReady} from './store-policy-data';
import {storefrontVisitor} from './storefront-visit';
import type {Shop} from './shop-data';
import BuyerSafety from './buyer-safety';
import DigitalOrderDelivery from './digital-order-delivery';
import StorePolicy from './store-policy';

type Props={shop:Shop;lines:CartLine[];storeSlug?:string;onClose?:()=>void;inline?:boolean;blocked?:boolean};
type OrderReceipt={id:string;amount:string;currency:string;message:string};
const dialogClass='m-auto max-h-[90vh] w-[min(95vw,32rem)] overflow-y-auto rounded-3xl bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/60';

export default function CodCheckout({shop,lines,storeSlug,onClose,inline=false,blocked=false}:Props){
 const {t,language}=useLanguage();
 const dialog=useRef<HTMLDialogElement>(null),receiptDialog=useRef<HTMLDialogElement>(null),requestId=useRef('');
 const [name,setName]=useState(''),[email,setEmail]=useState(''),[phone,setPhone]=useState('');
 const [city,setCity]=useState(''),[address,setAddress]=useState('');
 const [busy,setBusy]=useState(false),[receipt,setReceipt]=useState<OrderReceipt>(),[error,setError]=useState<string>();

 useEffect(()=>{dialog.current?.showModal();},[]);
 useEffect(()=>{if(inline&&receipt)receiptDialog.current?.showModal();},[inline,receipt]);

 const allDigital=digitalOnly(lines),total=codTotal(lines),seller=shop.phone.replace(/\D/g,'');
 const unavailable=blocked||!storePolicyReady(shop)||!storeSlug||!total||!lines.length||!lines.every(cartLineAvailable)||shop.codEnabled===false;
 const locked=busy||!!receipt;
 const fields=[
  {label:inline?'Full Name':'Buyer Name',value:name,set:setName,type:'text',auto:'name',max:100},
  {label:'Phone',value:phone,set:setPhone,type:'tel',auto:'tel',max:30},
  ...(!inline||allDigital?[{label:'Buyer Email',value:email,set:setEmail,type:'email',auto:'email',max:254} as const]:[]),
 ] as const;

 async function placeOrder(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(unavailable||locked||!total)return;
  setBusy(true);setError(undefined);
  if(!requestId.current)requestId.current=crypto.randomUUID();
  try{
   const response=await fetch('/api/orders/cod',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
     slug:storeSlug,request_id:requestId.current,visitorId:storefrontVisitor(),
     buyer:{name,contact:email||undefined,phone,city},delivery_address:allDigital?'':address,
     items:lines.map(checkoutItem),language,
    }),
   });
   const data=await response.json();
   if(!response.ok)throw Error(data.error);
   const message=codMessage(shop,lines,{name,phone,address},{
    heading:t('Cash on Delivery (COD)'),buyer:t('Buyer Name'),phone:t('Phone'),address:t('Delivery Address'),
    total:t('Total'),confirm:t('Confirm prices with the seller.'),
   });
   setReceipt({id:data.id,amount:String(data.gross_amount||total.amount).replace(/\.?0+$/,''),currency:data.coin||total.currency,message});
  }catch(error){
   setError(error instanceof Error?error.message:'ORDER_FAILED');
  }finally{
   setBusy(false);
  }
 }

 const confirmation=receipt&&<section role="status" className="mt-5 rounded-xl bg-emerald-50 p-4">
  <p className="font-bold">{t('COD order recorded. Keep your Order ID.')}</p>
  <p dir="ltr" className="my-3 break-all font-mono">{receipt.id}</p>
  {inline&&<p>{t('Total')}: <bdi>{receipt.amount} {receipt.currency}</bdi></p>}
  {seller&&<a className="font-semibold underline" href={'https://wa.me/'+seller+'?text='+encodeURIComponent(t('Order ID')+': '+receipt.id+'\n'+receipt.message)} target="_blank" rel="noopener noreferrer">{t('Confirm COD on WhatsApp')}</a>}
 </section>;

 const content=<>
  <header className="flex items-center justify-between gap-3">
   <h2 id="cod-heading" className="text-2xl font-bold">{t(inline?'Quick order':'Cash on Delivery (COD)')}</h2>
   {!inline&&<button type="button" className="rounded-lg border px-3 py-2" onClick={()=>dialog.current?.close()}>{t('Close')}</button>}
  </header>
  {!inline&&<p className="my-4 text-sm text-slate-600">{t('COD is paid to the seller on delivery. No crypto escrow hold or escrow commission applies.')}</p>}
  <ul className="mt-3 space-y-2">{lines.map(line=><li key={line.key||line.product.id}>{cartLineName(line)} × {line.quantity} — {line.product.price}</li>)}</ul>
  <p className="my-4 font-bold">{t('Total')}: <bdi>{total?total.displayAmount+' '+total.currency:t('Confirm prices with the seller.')}</bdi></p>
  {!inline&&<><p className="mb-4 text-sm">{t(allDigital?'Digital order: no shipping address needed. Delivery is sent to your email after payment confirmation.':'Delivery fees are confirmed by the seller.')}</p><StorePolicy shop={shop}/><BuyerSafety/></>}
  {inline&&!storePolicyReady(shop)&&<StorePolicy shop={shop}/>}
  <form className="space-y-4" onSubmit={placeOrder}>
   <div className={inline?'grid gap-4 sm:grid-cols-2':'space-y-4'}>
    {fields.map(input=><label key={input.label} className="block font-semibold">{t(input.label)}
     <input required disabled={locked} maxLength={input.max} type={input.type} autoComplete={input.auto} value={input.value} onChange={e=>input.set(e.target.value)} className="mt-2 w-full rounded-lg border p-3 font-normal"/>
    </label>)}
   </div>
   {!allDigital&&<>
    <label className="block font-semibold">{officeMessage(language,'city')}
     <input required={inline} disabled={locked} maxLength={100} autoComplete="address-level2" className="mt-2 block w-full rounded-lg border p-3 font-normal" value={city} onChange={e=>setCity(e.target.value)}/>
    </label>
    <label className="block font-semibold">{t('Delivery Address')}
     <input required disabled={locked} maxLength={400} autoComplete="street-address" className="mt-2 block w-full rounded-lg border p-3 font-normal" value={address} onChange={e=>setAddress(e.target.value)}/>
    </label>
   </>}
   {inline&&<label className="block font-semibold">{t('Payment Method')}
    <select className="mt-2 w-full rounded-lg border p-3 font-normal" disabled={locked}><option>{t('Cash on Delivery (COD)')}</option></select>
   </label>}
   <button disabled={unavailable||locked} className="w-full rounded-xl bg-emerald-700 px-4 py-3 font-bold text-white disabled:opacity-50">{t(busy?'Saving…':'Place COD Order')}</button>
  </form>
  {!storeSlug&&<p className="mt-3" role="status">{t('Publish your personal store to accept recorded COD orders.')}</p>}
  {!inline&&confirmation}
  {inline&&receipt&&<>
   <button type="button" className="mt-3 underline" onClick={()=>receiptDialog.current?.showModal()}>{t('Order confirmation')}</button>
   <dialog ref={receiptDialog} aria-label={t('Order confirmation')} className={dialogClass}>
    <h3 className="text-xl font-bold">{t('Order confirmation')}</h3>{confirmation}
    <button type="button" className="mt-4 rounded-lg border px-4 py-2" onClick={()=>receiptDialog.current?.close()}>{t('Close')}</button>
   </dialog>
  </>}
  {receipt&&allDigital&&<DigitalOrderDelivery orderId={receipt.id} contact={email}/>}
  {error&&<p className="mt-3" role="alert">{t(['OUT_OF_STOCK','INVALID_VARIANT'].includes(error)?'Not enough stock.':'Could not place the order. Check the current price, COD availability and your contact details.')}</p>}
 </>;
 return inline?<section className="rounded-2xl border bg-white p-5 text-slate-900">{content}</section>:<dialog ref={dialog} onClose={onClose} aria-labelledby="cod-heading" className={dialogClass}>{content}</dialog>;
}
