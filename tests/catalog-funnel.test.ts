import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {DELETE} from '../src/app/api/shops/products/route';
import {productDestination,productShareUrl} from '../src/app/shop/product-links';
import {saveLogo} from '../src/app/shop/save-shop-logo';
import {validateShop} from '../src/app/shop/shop-data';
import {publicShop} from '../src/lib/db';
import {commitExternalCatalog,ensurePrimaryCatalogShop} from '../src/lib/external-catalog-service';
import {selectedCatalogItems} from '../src/lib/external-catalog-products';
import {removeCatalogProducts} from '../src/lib/catalog-removal';
import {findProductStore} from '../src/lib/product-store';
import {submitCodOrder} from '../src/lib/cod-service';
import {checkoutItem} from '../src/app/shop/cart-data';
import {readBackOffice} from '../src/lib/back-office-service';
import type {Query} from '../src/lib/order-service';

test('first catalog import yields a public product URL, and scoped removal preserves the other catalog',async()=>{
 const pg=new PGlite(),query:Query=async(sql,args)=>(await pg.query(sql,args)).rows as Awaited<ReturnType<Query>>;
 try{
  await pg.exec(await readFile('src/db/schema.sql','utf8'));
  await pg.exec("INSERT INTO subscriptions(owner_key,provider) VALUES('seller','master'),('other','master')");
  const id=await ensurePrimaryCatalogShop('seller','Import Store',query);
  const items=selectedCatalogItems([{title:'First',sourceUrl:'https://merchant.example/products/first',price:'10',currency:'USD'},{title:'Second',price:'12',currency:'USD'}]);
  const personal=await commitExternalCatalog('seller',id,items,'personal',true,query);
  const affiliate=await commitExternalCatalog('seller',id,items,'affiliate',true,query);
  const item=personal.products[0];
  const url=new URL(productShareUrl(productDestination(item,'personal',personal.slug)));
  assert.equal(url.pathname,'/lp/'+personal.slug+'/'+item.id);
  const lookup=(slug:string,mode:'personal'|'affiliate')=>publicShop(slug,query,mode);
  assert.ok(await findProductStore(personal.slug,item.id,undefined,lookup));
  const deal=affiliate.products[0];
  assert.equal(productDestination(deal,'affiliate',affiliate.slug),'/s/'+affiliate.slug+'/product/'+deal.id+'?type=affiliate');
  assert.equal(productDestination({...deal,enableLandingPage:true},'affiliate',affiliate.slug),'/lp/'+affiliate.slug+'/'+deal.id);
  assert.ok(await findProductStore(affiliate.slug,deal.id,'affiliate',lookup));
  await assert.rejects(removeCatalogProducts('other',{shopId:id,mode:'personal',all:true},query),/SHOP_NOT_FOUND/);
  assert.deepEqual(await removeCatalogProducts('seller',{shopId:id,mode:'personal',ids:[item.id,deal.id]},query),{removed:1});
  assert.equal((await lookup(personal.slug,'personal'))?.products.length,1);
  assert.equal((await lookup(affiliate.slug,'affiliate'))?.products.length,2);
  assert.deepEqual(await removeCatalogProducts('seller',{shopId:id,mode:'affiliate',all:true},query),{removed:2});
  assert.equal((await lookup(affiliate.slug,'affiliate'))?.products.length,0);
  assert.equal((await lookup(personal.slug,'personal'))?.products.length,1);
 }finally{await pg.close();}
});

test('bulk endpoint enforces same-origin and seller authentication',async()=>{
 const url='https://seller.example/api/shops/products';
 assert.equal((await DELETE(new Request(url,{method:'DELETE',headers:{origin:'https://other.example'}}))).status,403);
 assert.equal((await DELETE(new Request(url,{method:'DELETE',body:'{}'}))).status,401);
});

test('logo removal sends the active catalog identity and a blank logo to the logo API',async()=>{
 const shop=validateShop({shopId:'11111111-1111-4111-8111-111111111111',shopMode:'affiliate',products:[]});
 const request:typeof fetch=async(url,config)=>{
  assert.equal(url,'/api/shops/logo');
  assert.equal(config?.method,'POST');
  assert.deepEqual(JSON.parse(String(config?.body)),{shopId:shop.shopId,shopMode:'affiliate',logo:''});
  return Response.json({logo:''});
 };
 await saveLogo(shop,'',{getItem:()=>null},request);
});

test('phone-only inline COD reserves the selected variant and creates a shop CRM customer',async()=>{
 const pg=new PGlite(),query:Query=async(sql,args)=>(await pg.query(sql,args)).rows as Awaited<ReturnType<Query>>;
 try{
  await pg.exec(await readFile('src/db/schema.sql','utf8'));
  await pg.exec("INSERT INTO subscriptions(owner_key,provider) VALUES('seller','master')");
  const shop=validateShop({name:'Funnel Store',shopMode:'personal',refundPolicy:'7_day',deliveryTimeframe:'Three days',products:[
   {id:'shirt',name:'Shirt',price:'150 MAD',variants:[{id:'small-black',size:'S',color:'Black',stockCount:1},{id:'large-white',size:'L',color:'White',stockCount:4}]},
  ]});
  await query("INSERT INTO shops(owner_key,slug,name,catalog,personal_catalog) VALUES('seller','funnel-store','Funnel Store',$1::jsonb,$1::jsonb)",[JSON.stringify(shop)]);
  const product=shop.products[0];
  const order={slug:'funnel-store',request_id:'11111111-1111-4111-8111-111111111111',buyer:{name:'Funnel Buyer',phone:'+1 555 123 4567',city:'Casablanca'},delivery_address:'200 Cedar Street',items:[checkoutItem({product,variant:product.variants![0],quantity:1})]};
  const receipt=await submitCodOrder(order,query);
  assert.equal(receipt.payment_method,'COD');
  assert.equal(receipt.coin,'MAD');
  assert.equal(receipt.gross_amount,'150.000000');
  assert.equal((await submitCodOrder(order,query)).id,receipt.id);
  const publicCatalog=await publicShop('funnel-store',query,'personal');
  assert.deepEqual(publicCatalog?.products[0].variants?.map(row=>row.stockCount),[0,4]);
  const view=await readBackOffice('seller',new URLSearchParams(),query);
  assert.match(JSON.stringify(view),/Funnel Buyer/);
 }finally{await pg.close();}
});

test('manual COD documents render an Invoice heading, current logo, and one COD label',()=>{
 const script=`
  import React from 'react';
  import {renderToStaticMarkup} from 'react-dom/server';
  import assert from 'node:assert/strict';
  import Document from './src/app/dashboard/invoice-document.tsx';
  import {LanguageProvider} from './src/app/language-context.tsx';
  const sale={source:'manual',status:'pending',payment_method:'COD',details:{buyer:{name:'Buyer'}},created_at:'2026-01-01',coin:'USD',gross_amount:'15',shipping_amount:'0',discount_amount:'0',invoice_number:'INV-1'};
  const html=renderToStaticMarkup(React.createElement(LanguageProvider,null,React.createElement(Document,{invoice:{sale,paid:false,hideBrand:false,seller:{name:'Store',logo:'https://example.com/logo.png',email:'',phone:'',slug:'store'}}})));
  assert.match(html,/<h1[^>]*>Invoice<\\/h1>/);
  assert.doesNotMatch(html,/Manual receipt/i);
  assert.equal((html.match(/Cash on Delivery/gi)||[]).length,1);
  assert.match(html,/Status: Pending/);
  assert.match(html,/<img src="https:\\/\\/example.com\\/logo.png"/);
 `;
 const result=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',script],{encoding:'utf8',timeout:30000});
 assert.equal(result.status,0,result.stderr||result.stdout);
});

test('imported legacy and funnel product views render active share controls with a public destination',()=>{
 const script=`
  import React from 'react';
  import {renderToStaticMarkup} from 'react-dom/server';
  import {parseHTML} from 'linkedom';
  import assert from 'node:assert/strict';
  import ProductLanding from './src/app/shop/product-landing.tsx';
  import {validateShop} from './src/app/shop/shop-data.ts';
  import {LanguageProvider} from './src/app/language-context.tsx';
  function render(mode,funnel,slug){
   const shop=validateShop({name:'Store',customSlug:'import-store',shopMode:mode,refundPolicy:'7_day',deliveryTimeframe:'Three days',products:[{
    id:'item',name:'Imported item',price:'15 USD',importSourceUrl:'https://example.com/item',url:'https://example.com/item',
    enableLandingPage:true,videoUrl:'https://youtu.be/dQw4w9WgXcQ',rating:4.7,customerReviews:['A real review'],
   }]});
   const html=renderToStaticMarkup(React.createElement(LanguageProvider,null,React.createElement(ProductLanding,{shop,productId:'item',slug,funnel})));
   const {document}=parseHTML(html);
   const share=document.querySelector('.social-share-bar');
   assert.equal(share.querySelectorAll('button[data-brand]:not([disabled])').length,8);
   assert.doesNotMatch(share.textContent,/Publish your shop/);
   return {html,document};
  }
  render('personal',false,undefined);
  render('personal',false,'import-store');
  const personal=render('personal',true,'import-store');
  assert.match(personal.html,/youtube-nocookie/);
  assert.match(personal.html,/A real review/);
  assert.match(personal.document.querySelector('#funnel-order form').textContent,/Full Name.*Phone.*City.*Delivery Address.*Payment Method/);
  const affiliate=render('affiliate',true,'import-store');
  assert.equal(affiliate.document.querySelector('#funnel-order a').getAttribute('href'),'https://example.com/item');
  assert.equal(affiliate.document.querySelector('#funnel-order form'),null);
 `;
 const result=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',script],{encoding:'utf8',timeout:30000});
 assert.equal(result.status,0,result.stderr||result.stdout);
});
