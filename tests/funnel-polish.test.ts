import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {PGlite} from '@electric-sql/pglite';
import {validateShop} from '../src/app/shop/shop-data';
import {cartTotal,checkoutItem} from '../src/app/shop/cart-data';
import {codTotal} from '../src/app/shop/cod-data';
import {promoVideo} from '../src/app/shop/promo-video';
import {productShareCaption} from '../src/app/shop/product-share-caption';
import {socialBrandAction} from '../src/app/shop/social-brand-links';
import {commitExternalCatalog} from '../src/lib/external-catalog-service';
import {selectedCatalogItems} from '../src/lib/external-catalog-products';
import {submitCodOrder} from '../src/lib/cod-service';
import {readInvoice,receiptCatalog} from '../src/lib/back-office-service';
import type {Query} from '../src/lib/order-service';

test('saved MAD and CAD settings apply to numeric prices, imports, cart, COD and invoices',async()=>{
 const pg=new PGlite(),query:Query=async(sql,args)=>(await pg.query(sql,args)).rows as Awaited<ReturnType<Query>>;
 try{
  await pg.exec(await readFile('src/db/schema.sql','utf8'));
  await pg.exec("INSERT INTO subscriptions(owner_key,provider) VALUES('seller','master')");
  const shop=validateShop({currency:'MAD',name:'Test shop',shopMode:'personal',refundPolicy:'7_day',deliveryTimeframe:'2 days',products:[
   {id:'manual',name:'Manual item',price:'45.50',compareAtPrice:'60 USD'},
  ]});
  assert.equal(shop.products[0].price,'45.50 MAD');
  assert.equal(shop.products[0].compareAtPrice,'60 MAD');
  assert.equal(validateShop({...shop,products:[{...shop.products[0],price:'1 250,50 EUR'}]}).products[0].price,'1250.50 MAD');
  const [saved]=await query("INSERT INTO shops(owner_key,slug,name,catalog,personal_catalog) VALUES('seller','test-shop','Test shop',$1::jsonb,$1::jsonb) RETURNING id",[JSON.stringify(shop)]);
  const items=selectedCatalogItems([{title:'Imported item',price:'30',currency:'EUR'}]);
  const result=await commitExternalCatalog('seller',saved.id,items,'personal',true,query);
  assert.equal(result.products[0].price,'30 MAD');
  const line={product:result.products[0],quantity:2};
  assert.deepEqual(cartTotal([line]),{amount:'60',currency:'MAD'});
  assert.equal(codTotal([line])?.currency,'MAD');
  const buyer={name:'Buyer',phone:'+212622000000',city:'Rabat'};
  const order={slug:'test-shop',request_id:crypto.randomUUID(),buyer,delivery_address:'10 Main Street',items:[checkoutItem(line)]};
  const receipt=await submitCodOrder(order,query);
  assert.equal(receipt.coin,'MAD');
  assert.equal((await readInvoice('seller',receipt.id,query)).sale.coin,'MAD');
  assert.equal((await receiptCatalog('seller',saved.id,query)).currency,'MAD');

  const cad=validateShop({...shop,currency:'CAD'});
  await query('UPDATE shops SET catalog=$1::jsonb,personal_catalog=$1::jsonb WHERE id=$2',[JSON.stringify(cad),saved.id]);
  const cadReceipt=await submitCodOrder({...order,request_id:crypto.randomUUID(),items:[{id:'manual',quantity:1}]},query);
  assert.equal(cadReceipt.coin,'CAD');
  assert.equal((await readInvoice('seller',receipt.id,query)).sale.coin,'MAD');
 }finally{await pg.close();}
});

test('product videos accept HTTPS MP4, WebM, YouTube and TikTok links',()=>{
 assert.equal(promoVideo('https://media.example/demo.mp4')?.kind,'direct');
 assert.equal(promoVideo('https://media.example/demo.WEBM?token=123')?.provider,'WEBM');
 assert.equal(promoVideo('https://youtu.be/dQw4w9WgXcQ')?.embed,'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
 assert.equal(promoVideo('https://www.tiktok.com/@seller/video/1234567890123')?.embed,'https://www.tiktok.com/player/v1/1234567890123');
 assert.equal(promoVideo('javascript:alert(1)'),null);
});

test('all social actions preserve the formatted caption and link, and Pinterest receives a product photo',()=>{
 const caption=productShareCaption({title:'Travel Bag',price:'150 MAD',savings:25,highlights:['Adjustable strap','Waterproof lining'],category:'Travel gear',priceLabel:'Price',savingsLabel:'You save'});
 const url='https://sellpostly.example/lp/test-shop/bag',photo='https://images.example/bag.jpg';
 assert.equal(caption,'Travel Bag\n\nPrice: 150 MAD · You save 25%\n\n• Adjustable strap\n• Waterproof lining\n\n#Travelgear #SellPostly');
 for(const platform of ['WhatsApp','Facebook','X','Pinterest','Instagram','TikTok','Telegram'] as const){
  const result=socialBrandAction(platform,url,'Travel Bag',photo,caption,true);
  assert.equal(result.copy,true);
  assert.equal(result.copyText,caption+'\n\n'+url);
 }
 const longCaption=caption.replace('Adjustable strap','Adjustable strap '+ 'text '.repeat(50));
 const x=new URL(socialBrandAction('X',url,'Travel Bag',photo,longCaption,true).href);
 assert.match(x.searchParams.get('text')||'',/Price: 150 MAD[\s\S]*Adjustable strap[\s\S]*#Travelgear/);
 assert.equal(new URL(socialBrandAction('Pinterest',url,'Travel Bag',photo,caption).href).searchParams.get('media'),photo);
});

test('funnel renders a self-aligned media column with the video, highlights and trust, alongside checkout',async()=>{
 const css=await readFile('src/app/globals.css','utf8');
 assert.match(css,/\[data-gallery-zoom\]:not\(\[open\]\)\{display:none;\}/);
 const script=`
 import React from 'react';
 import {renderToStaticMarkup} from 'react-dom/server';
 import {parseHTML} from 'linkedom';
 import assert from 'node:assert/strict';
 import ProductLanding from './src/app/shop/product-landing.tsx';
 import {validateShop} from './src/app/shop/shop-data.ts';
 import {LanguageProvider} from './src/app/language-context.tsx';
 function render(videoUrl){
  const shop=validateShop({currency:'MAD',name:'Shop',shopMode:'personal',deliveryTimeframe:'2 days',refundPolicy:'7_day',products:[{
   id:'bag',name:'Bag',price:'150',image:'https://media.example/bag.jpg',keyHighlights:['Adjustable strap'],videoUrl,
  }]});
  const html=renderToStaticMarkup(React.createElement(LanguageProvider,null,React.createElement(ProductLanding,{shop,productId:'bag',slug:'test-shop',funnel:true})));
  return parseHTML(html).document;
 }
 const doc=render('https://media.example/demo.webm'),media=doc.querySelector('.product-funnel-media');
 const heading=doc.querySelector('.product-funnel-sales h1');
 for(const className of ['text-2xl','sm:text-3xl','font-bold','leading-snug'])assert.ok(heading.classList.contains(className));
 assert.ok(!heading.classList.contains('sm:text-5xl'));
 assert.ok(media.classList.contains('self-start'));
 assert.equal(media.querySelector('video').getAttribute('src'),'https://media.example/demo.webm');
 assert.match(media.querySelector('.product-key-highlights').textContent,/Adjustable strap/);
 assert.ok(media.querySelector('.product-checkout-trust'));
 assert.match(doc.querySelector('#funnel-order').textContent,/150 MAD/);
 assert.match(doc.querySelector('.social-share-bar').textContent,/Share Image \\+ Caption/);
 assert.match(render('https://www.tiktok.com/@seller/video/1234567890123').querySelector('.product-video-card iframe').getAttribute('src'),/tiktok.com\\/player/);
 `;
 const result=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',script],{encoding:'utf8',timeout:30000});
 assert.equal(result.status,0,result.stderr||result.stdout);
});
