import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {validateShop} from '../src/app/shop/shop-data';
import {PATCH} from '../src/app/api/shops/products/route';
import {saveCatalogProductVideo} from '../src/lib/catalog-product-video';
import {PUBLISH_SHOP_SQL} from '../src/lib/db';
import {publicFunnel} from '../src/lib/public-product';
import type {Query} from '../src/lib/order-service';

test('video edits persist independently in the two catalogs and the funnel renders the database payload',async()=>{
 const pg=new PGlite(),query:Query=async(sql,args)=>(await pg.query(sql,args)).rows as Awaited<ReturnType<Query>>;
 try{
  await pg.exec(await readFile('src/db/schema.sql','utf8'));
  await pg.exec("INSERT INTO subscriptions(owner_key,provider) VALUES('seller','master'),('other','master')");
  const item={id:'bag',name:'Travel bag',price:'150 MAD',image:'https://images.example/bag.jpg',url:'https://merchant.example/deal',stock:4,
   keyHighlights:['Adjustable strap'],customerReviews:['Arrived on time']};
  const personal=validateShop({shopMode:'personal',name:'Shop',refundPolicy:'7_day',deliveryTimeframe:'2 days',products:[{...item,videoUrl:'https://media.example/initial.mp4'}]});
  const affiliate=validateShop({shopMode:'affiliate',name:'Deals',products:[{...item,id:'deal',promo_video_url:'https://youtu.be/dQw4w9WgXcQ'}]});
  await query(PUBLISH_SHOP_SQL,['seller','video-store','Shop','',JSON.stringify(personal)]);
  const [row]=await query("UPDATE shops SET affiliate_catalog=$1::jsonb WHERE slug='video-store' RETURNING id",[JSON.stringify(affiliate)]);
  assert.equal((await publicFunnel('video-store','bag',query))?.product.videoUrl,'https://media.example/initial.mp4');
  const target={shopId:row.id,mode:'personal',productId:'bag',enableLandingPage:true};

  await assert.rejects(saveCatalogProductVideo('other',{...target,videoUrl:'https://media.example/demo.mp4'},query),/PRODUCT_NOT_FOUND/);
  await assert.rejects(saveCatalogProductVideo('seller',{...target,videoUrl:'javascript:alert(1)'},query),/INVALID_PRODUCT_VIDEO/);
  const demo='https://media.example/demo.webm?token=123';
  assert.deepEqual(await saveCatalogProductVideo('seller',{...target,videoUrl:demo},query),{slug:'video-store',productId:'bag',videoUrl:demo});
  const affiliateTarget={...target,mode:'affiliate',productId:'deal'};
  const tiktok='https://www.tiktok.com/@seller/video/1234567890123';
  await saveCatalogProductVideo('seller',{...affiliateTarget,videoUrl:tiktok},query);

  const [stored]=await query('SELECT catalog, personal_catalog, affiliate_catalog FROM shops WHERE id=$1',[row.id]);
  assert.equal(stored.catalog.products[0].videoUrl,demo);
  assert.equal(stored.catalog.products[0].videoUrlSaved,true);
  assert.equal(stored.personal_catalog.products[0].stock,4);
  assert.equal(stored.affiliate_catalog.products[0].videoUrl,tiktok);
  const loaded=await publicFunnel('video-store','bag',query);
  assert.equal(loaded?.product.videoUrl,demo);
  assert.equal(loaded?.product.videoUrlSaved,undefined);
  assert.equal((await publicFunnel('video-store','deal',query))?.product.videoUrl,tiktok);

  const script=`
   import React from 'react';
   import {renderToStaticMarkup} from 'react-dom/server';
   import {parseHTML} from 'linkedom';
   import assert from 'node:assert/strict';
   import ProductLanding from './src/app/shop/product-landing.tsx';
   import {LanguageProvider} from './src/app/language-context.tsx';
   const {shop,product}=JSON.parse(process.env.FUNNEL_TEST_PAYLOAD);
   const html=renderToStaticMarkup(React.createElement(LanguageProvider,null,React.createElement(ProductLanding,{
    shop,productId:product.id,slug:'video-store',funnel:true,
   })));
   const {document}=parseHTML(html);
   const media=document.querySelector('.product-funnel-media'),buy=document.querySelector('.product-funnel-sales');
   assert.ok(media.classList.contains('lg:col-span-7'));
   assert.ok(buy.classList.contains('lg:col-span-5')&&buy.classList.contains('lg:sticky'));
   assert.equal(media.querySelector('.product-hero-card').nextElementSibling.className,'product-video-card');
   assert.equal(media.querySelector('video').getAttribute('src'),product.videoUrl);
   const photo=media.querySelector('.product-image-frame img');
   assert.ok(photo.classList.contains('w-full')&&photo.classList.contains('h-auto'));
   assert.match(media.textContent,/Specifications/);
   assert.match(media.textContent,/Arrived on time/);
   assert.ok(media.querySelector('details'));
   assert.ok(buy.querySelector('#funnel-order form'));
   assert.ok(buy.querySelector('.social-share-bar'));
  `;
  const rendered=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',script],{
   encoding:'utf8',timeout:30000,env:{...process.env,FUNNEL_TEST_PAYLOAD:JSON.stringify(loaded)},
  });
  assert.equal(rendered.status,0,rendered.stderr||rendered.stdout);

  for(const url of [
   'https://youtu.be/dQw4w9WgXcQ','https://www.youtube.com/shorts/dQw4w9WgXcQ','https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  ]){
   await saveCatalogProductVideo('seller',{...target,videoUrl:url},query);
   assert.equal((await publicFunnel('video-store','bag',query))?.product.videoUrl,'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  }
  await saveCatalogProductVideo('seller',{...target,videoUrl:''},query);
  const cleared=await publicFunnel('video-store','bag',query);
  assert.equal(cleared?.product.videoUrl,'');
  assert.equal(cleared?.product.promo_video_url,'');
 }finally{await pg.close();}
});

test('video PATCH rejects cross-origin and unauthenticated mutations',async()=>{
 const url='https://shop.example/api/shops/products';
 assert.equal((await PATCH(new Request(url,{method:'PATCH',headers:{origin:'https://other.example'}}))).status,403);
 assert.equal((await PATCH(new Request(url,{method:'PATCH',body:'{}'}))).status,401);
});

test('old catalogs still load a populated legacy video when the canonical field is blank',()=>{
 const [product]=validateShop({shopMode:'personal',products:[{id:'legacy',name:'Legacy product',videoUrl:'',promo_video_url:'https://youtu.be/dQw4w9WgXcQ'}]}).products;
 assert.equal(product.videoUrl,'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
});
