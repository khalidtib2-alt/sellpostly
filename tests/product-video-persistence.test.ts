import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {validateShop} from '../src/app/shop/shop-data';
import {PATCH} from '../src/app/api/shops/products/route';
import {saveCatalogProductVideo} from '../src/lib/catalog-product-video';
import {PUBLISH_SHOP_SQL,publicShop} from '../src/lib/db';
import {productDestination} from '../src/app/shop/product-links';
import {publicFunnel} from '../src/lib/public-product';
import type {Query} from '../src/lib/order-service';

test('Affiliate funnel settings persist without a video, update share links, and render the same media layout on both routes',async()=>{
 const pg=new PGlite(),query:Query=async(sql,args)=>(await pg.query(sql,args)).rows as Awaited<ReturnType<Query>>;
 try{
  await pg.exec(await readFile('src/db/schema.sql','utf8'));
  await pg.exec("INSERT INTO subscriptions(owner_key,provider) VALUES('seller','master'),('other','master')");
  const item={id:'bag',name:'Travel bag',price:'150 MAD',image:'https://images.example/bag.jpg',url:'https://merchant.example/deal',stock:4,
   keyHighlights:['Adjustable strap'],customerReviews:['Arrived on time']};
  const personal=validateShop({shopMode:'personal',name:'Shop',refundPolicy:'7_day',deliveryTimeframe:'2 days',products:[{...item,videoUrl:'https://media.example/initial.mp4'}]});
  const affiliate=validateShop({shopMode:'affiliate',name:'Deals',products:[{...item,id:'deal'}]});
  await query(PUBLISH_SHOP_SQL,['seller','video-store','Shop','',JSON.stringify(personal)]);
  const [row]=await query("UPDATE shops SET affiliate_catalog=$1::jsonb WHERE slug='video-store' RETURNING id",[JSON.stringify(affiliate)]);
  assert.equal((await publicFunnel('video-store','bag',query))?.product.videoUrl,'https://media.example/initial.mp4');
  const before=await publicShop('video-store',query,'affiliate');
  assert.ok(before);
  assert.equal(before.products[0].enableLandingPage,false);
  assert.equal(productDestination(before.products[0],'affiliate','video-store'),'/s/video-store/product/deal?type=affiliate');
  assert.equal(await publicFunnel('video-store','deal',query),null);
  const target={shopId:row.id,mode:'personal',productId:'bag',enableLandingPage:true};

  await assert.rejects(saveCatalogProductVideo('other',{...target,videoUrl:'https://media.example/demo.mp4'},query),/PRODUCT_NOT_FOUND/);
  await assert.rejects(saveCatalogProductVideo('seller',{...target,videoUrl:'javascript:alert(1)'},query),/INVALID_PRODUCT_VIDEO/);
  const demo='https://media.example/demo.webm?token=123';
  assert.deepEqual(await saveCatalogProductVideo('seller',{...target,videoUrl:demo},query),{slug:'video-store',productId:'bag',videoUrl:demo});
  const affiliateTarget={...target,mode:'affiliate',productId:'deal'};
  await saveCatalogProductVideo('seller',{...affiliateTarget,videoUrl:''},query);
  assert.equal((await publicFunnel('video-store','deal',query))?.product.enableLandingPage,true);
  const tiktok='https://www.tiktok.com/@seller/video/1234567890123';
  await saveCatalogProductVideo('seller',{...affiliateTarget,videoUrl:tiktok},query);

  const [stored]=await query('SELECT catalog, personal_catalog, affiliate_catalog FROM shops WHERE id=$1',[row.id]);
  assert.equal(stored.catalog.products[0].videoUrl,demo);
  assert.equal(stored.catalog.products[0].videoUrlSaved,true);
  assert.equal(stored.personal_catalog.products[0].stock,4);
  assert.equal(stored.affiliate_catalog.products[0].videoUrl,tiktok);
  assert.equal(stored.affiliate_catalog.products[0].enableLandingPage,true);
  const loaded=await publicFunnel('video-store','bag',query);
  assert.equal(loaded?.product.videoUrl,demo);
  assert.equal(loaded?.product.videoUrlSaved,undefined);
  const affiliateFunnel=await publicFunnel('video-store','deal',query);
  assert.equal(affiliateFunnel?.product.videoUrl,tiktok);
  assert.equal(productDestination(affiliateFunnel!.product,'affiliate','video-store'),'/lp/video-store/deal');

  const script=`
   import React,{act} from 'react';
   import {createRoot} from 'react-dom/client';
   import {renderToStaticMarkup} from 'react-dom/server';
   import {parseHTML} from 'linkedom';
   import assert from 'node:assert/strict';
   import ProductLanding from './src/app/shop/product-landing.tsx';
   import ShopBuilder from './src/app/shop/shop-builder.tsx';
   import {StorefrontProducts} from './src/app/shop/storefront-templates.tsx';
   import {LanguageProvider} from './src/app/language-context.tsx';
   const {loaded:{shop,product},affiliate,before}=JSON.parse(process.env.FUNNEL_TEST_PAYLOAD);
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

   const destination='/lp/video-store/deal';
   for(const funnel of [false,true]){
    const detail=parseHTML(renderToStaticMarkup(React.createElement(LanguageProvider,null,
     React.createElement(ProductLanding,{shop:affiliate.shop,productId:'deal',slug:'video-store',funnel})))).document;
    const left=detail.querySelector('.product-funnel-media');
    const right=detail.querySelector('.product-funnel-sales');
    assert.ok(left.classList.contains('lg:col-span-7'));
    assert.ok(right.classList.contains('lg:col-span-5')&&right.classList.contains('lg:sticky'));
    for(const token of ['text-2xl','sm:text-3xl','font-bold','leading-snug'])assert.ok(right.querySelector('h1').classList.contains(token));
    assert.equal(left.querySelector('.product-hero-card').nextElementSibling.className,'product-video-card');
    assert.equal(left.querySelector('iframe').getAttribute('src'),'https://www.tiktok.com/player/v1/1234567890123');
    assert.ok(left.querySelector('.product-image-frame img').classList.contains('object-contain'));
    assert.match(left.textContent,/Adjustable strap/);
    assert.match(left.textContent,/Specifications/);
    assert.ok(right.querySelector('.social-share-bar'));
   }
   const storefront=parseHTML(renderToStaticMarkup(React.createElement(LanguageProvider,null,
    React.createElement(StorefrontProducts,{shop:affiliate.shop,slug:'video-store',products:[affiliate.product]})))).document;
   assert.equal(storefront.querySelector('#product-deal h3 a').getAttribute('href'),destination);
   assert.equal(storefront.querySelector('#product-deal .store-photo-frame').getAttribute('href'),destination);
   assert.equal(storefront.querySelector('#product-deal .store-buy-button').getAttribute('href'),destination);

   const {window}=parseHTML('<html><body><div id="root"></div></body></html>');
   Object.assign(globalThis,{window,document:window.document,location:new URL('https://shop.example/shop'),IS_REACT_ACT_ENVIRONMENT:true});
   window.HTMLElement.prototype.showModal=function(){this.setAttribute('open','');};
   window.HTMLElement.prototype.close=function(){this.removeAttribute('open');};
   const storage=new Map();
   globalThis.localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
   let patch,copy;
   Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{writeText:async value=>{copy=value;}}}});
   globalThis.fetch=async (url,options)=>{
    if(url==='/api/shops/products'&&options.method==='PATCH'){
     patch=JSON.parse(options.body);
     return Response.json({slug:'video-store',productId:'deal',videoUrl:''});
    }
    assert.equal(url,'/api/shops');
    assert.notEqual(options?.method,'POST');
    return Response.json({shops:[before],slug:'video-store',tier:'pro'});
   };
   const FormDataBase=globalThis.FormData;
   globalThis.FormData=class extends FormDataBase{
    constructor(form){
     super();
     if(!form)return;
     this.set('videoUrl',form.querySelector('[name=videoUrl]').value);
     if(form.querySelector('[name=enableLandingPage]').checked)this.set('enableLandingPage','on');
    }
   };
   const root=createRoot(window.document.getElementById('root'));
   await act(async()=>root.render(React.createElement(LanguageProvider,null,React.createElement(ShopBuilder))));
   const card=window.document.querySelector('input[name=enableLandingPage]').closest('article');
   const form=card.querySelector('form');
   const toggle=form.querySelector('[name=enableLandingPage]');
   assert.ok(!toggle.checked);
   const button=(label)=>Array.from(card.querySelectorAll('button')).find(button=>button.textContent===label);
   assert.equal(button('Copy Funnel Link'),undefined);
   toggle.checked=true;
   form.querySelector('[name=videoUrl]').value='';
   await act(async()=>form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
   assert.deepEqual(patch,{shopId:before.shopId,mode:'affiliate',productId:'deal',videoUrl:'',enableLandingPage:true});
   await act(async()=>button('Copy Funnel Link').click());
   assert.equal(new URL(copy).pathname,destination);
   await act(async()=>button('Share Product').click());
   assert.equal(new URL(window.document.querySelector('[aria-labelledby=share-heading] input').value).pathname,destination);
   await act(async()=>root.unmount());
  `;
  const rendered=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',script],{
   encoding:'utf8',timeout:30000,env:{...process.env,FUNNEL_TEST_PAYLOAD:JSON.stringify({loaded,affiliate:affiliateFunnel,before})},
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
  await saveCatalogProductVideo('seller',{...affiliateTarget,enableLandingPage:false,videoUrl:tiktok},query);
  assert.equal(await publicFunnel('video-store','deal',query),null);
  assert.equal((await publicShop('video-store',query,'affiliate'))?.products[0].videoUrl,tiktok);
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
