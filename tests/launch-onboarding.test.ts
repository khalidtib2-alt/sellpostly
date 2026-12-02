import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {activateLicense,generateLicenseKey,issueWhopLicense,licenseAdminHandlers,licensedSeller,licenseFormat} from '../src/lib/license-keys';
import {resolveSellerPlan} from '../src/lib/resolve-seller-plan';
import {activateShopLicense} from '../src/lib/activate-shop-license';
import {sellerPlan} from '../src/lib/seller-plan';
import {backOfficePlan} from '../src/lib/back-office-service';
import {handleWhopWebhook} from '../src/lib/whop-webhook';
import {pricingPaymentMethods,pricingMetadata} from '../src/app/pricing/pricing-data';
import {paymentLabels,paymentMethods} from '../src/app/shop/payment-config';
import guide from '../src/app/user-guide-data.json';
import {translations,type Message} from '../src/app/translations';
import {pageSeo,marketingSchema} from '../src/lib/marketing-seo';
import robots from '../src/app/robots';
import type {Query} from '../src/lib/order-service';

test('pricing, localized FAQs and SEO agree with the eight actual checkout methods', async()=>{
  assert.equal(paymentMethods.length,8);
  assert.deepEqual(pricingPaymentMethods,paymentMethods.map(method=>paymentLabels[method]));
  const paymentFAQ=guide.faq.find(([question])=>question.includes('eight payment methods'))!;
  assert.ok(paymentFAQ);
  const locales=['en','fr','es','ar'] as const;
  const counts=[/eight/i,/huit/i,/ocho/i,/ثمان/i];
  for(const [index,lang] of locales.entries()) {
    const t=(key:string)=>lang==='en'?key:translations[key as Message]?.[lang];
    assert.match(t(paymentFAQ[0]),counts[index]);
    for(const name of ['PayPal','Payoneer','Wise','USDC','TRON','USDT-TRC20']) assert.ok(t(paymentFAQ[1]).includes(name),lang);
    assert.ok(pricingPaymentMethods.every(label=>t(label)?.length),lang);
    assert.match(String(pricingMetadata(lang).alternates?.canonical),/^https:\/\/sellpostly\.com\/pricing$/);
    assert.equal(pageSeo('tools',lang).alternates?.canonical,'https://sellpostly.com/studio');
    const schema=marketingSchema('home',lang);
    assert.ok('featureList' in schema);
    assert.match(JSON.stringify(schema.featureList),counts[index]);
    const pdf=await readFile('public/guides/sellpostly-guide-'+lang+'.pdf');
    assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
    assert.ok(pdf.byteLength>10000);
  }
  assert.equal(robots().sitemap,'https://sellpostly.com/sitemap.xml');
  for(const file of ['src/app/translations.ts','src/app/user-guide-data.json','src/lib/marketing-seo.ts']) {
    assert.doesNotMatch(await readFile(file,'utf8'),/(?:all 7|seven|7|[sS]ept|[sS]iete|سبع).{0,24}(?:payment|paiement|pago|دفع)/i,file);
  }
});

test('admin send and resend, license redemption, and signed Whop delivery use localized guides',async(t)=>{
  const pg=new PGlite();
  t.after(()=>pg.close());
  const query:Query=async(sql,args)=>(await pg.query(sql,args)).rows as Awaited<ReturnType<Query>>;
  const secret='ws_license-test-secret';
  for(const [name,value] of Object.entries({ADMIN_SECRET_KEY:'test-admin',RESEND_API_KEY:'test-resend',WHOP_WEBHOOK_SECRET:secret,WHOP_API_KEY:'test-whop',RESEND_FROM_EMAIL:'SellPostly <support@sellpostly.com>'})){
    const previous=process.env[name];process.env[name]=value;
    t.after(()=>{if(previous===undefined)delete process.env[name];else process.env[name]=previous;});
  }
  await pg.exec(await readFile('src/db/schema.sql','utf8'));
  const deliveries:{payload:any; idempotency:string|null}[]=[];
  const resend:typeof fetch=async(url,init)=>{
    assert.equal(url,'https://api.resend.com/emails');
    const headers=new Headers(init?.headers);
    assert.equal(headers.get('authorization'),'Bearer test-resend');
    deliveries.push({payload:JSON.parse(String(init?.body)),idempotency:headers.get('idempotency-key')});
    return Response.json({id:'test-send'});
  };
  const admin=licenseAdminHandlers(query,resend);
  const adminRequest=(value:object, key='test-admin')=>new Request('https://sellpostly.com/api/admin/license-keys',{
    method:'POST',headers:{'x-admin-key':key,'content-type':'application/json'},body:JSON.stringify(value),
  });
  const generate={action:'generate',email:' Buyer@example.com ',plan:'b2b',locale:'ar'};
  assert.equal((await admin.POST(adminRequest(generate,'wrong'))).status,401);
  const created=await admin.POST(adminRequest(generate));
  assert.equal(created.status,200);
  const license=await created.json();
  assert.match(license.key_code,licenseFormat);
  assert.match(license.key_code,/^SP-B2B-/);
  assert.notEqual(generateLicenseKey('pro'),generateLicenseKey('pro'));
  const email=deliveries[0].payload;
  assert.deepEqual(email.to,['buyer@example.com']);
  assert.equal(email.from,'SellPostly <support@sellpostly.com>');
  assert.match(email.html,/dir="rtl"/);
  assert.ok(email.html.includes(license.key_code));
  assert.equal(email.attachments[0].filename,'SellPostly-User-Guide-AR.pdf');
  assert.deepEqual(Buffer.from(email.attachments[0].content,'base64'),await readFile('public/guides/sellpostly-guide-ar.pdf'));

  const repeated=await admin.POST(adminRequest({action:'resend',id:license.id}));
  assert.equal(repeated.status,200);
  assert.equal((await repeated.json()).resend_count,1);
  assert.notEqual(deliveries[0].idempotency,deliveries[1].idempotency);
  assert.deepEqual(deliveries[0].payload,deliveries[1].payload);
  const listing=await admin.GET(new Request('https://sellpostly.com/api/admin/license-keys',{headers:{'x-admin-key':'test-admin'}}));
  assert.equal((await listing.json())[0].key_code,license.key_code);

  assert.equal(await licensedSeller(license.key_code,query),null);
  const activate=(key:string)=>activateShopLicense(new Request('https://sellpostly.com/api/licenses/activate',{
    method:'POST',headers:{origin:'https://sellpostly.com','content-type':'application/json'},
    body:JSON.stringify({key:'  '+key.toLowerCase()+'\n'}),
  }),query);
  const adminActivation=await activate(license.key_code);
  assert.equal(adminActivation.status,200);
  assert.deepEqual(await adminActivation.json(),{valid:true,plan:'b2b'});
  const owner=await licensedSeller(license.key_code,query);
  assert.ok(owner);
  assert.equal(await activateLicense(license.key_code,null,query),owner);
  assert.equal(await activateLicense(license.key_code,'another-owner',query),null);
  assert.equal(await backOfficePlan(owner,query),'b2b');
  const credentials=new Request('https://sellpostly.com/api/pro/verify',{headers:{'x-pro-key':license.key_code}});
  assert.equal((await resolveSellerPlan(credentials,{query}))?.ownerKey,owner);

  await query("INSERT INTO subscriptions(owner_key,provider,email,language) VALUES('whop-owner','free','whop@example.com','fr')",[]);
  const timestamp=String(Math.floor(Date.now()/1000));
  function webhook(type:string,delivery:string,seconds:number,email='whop@example.com',id='mem_license') {
    const body=JSON.stringify({type,timestamp:new Date((Number(timestamp)+seconds)*1000).toISOString(),
      data:{id,user:{email},product:{title:'SellPostly Creator Pro'}}});
    const signature=createHmac('sha256',secret).update(delivery+'.'+timestamp+'.'+body).digest('base64');
    return new Request('https://sellpostly.com/api/webhooks/whop',{method:'POST',body,
      headers:{'webhook-id':delivery,'webhook-timestamp':timestamp,'webhook-signature':'v1,'+signature}});
  }
  const send=(id:string,email:string,query:Query)=>issueWhopLicense(id,email,query,resend);
  let firstFailure=true;
  const retry=(id:string,email:string,query:Query)=>issueWhopLicense(id,email,query,async(url,init)=>{
    if(firstFailure){firstFailure=false;return new Response(null,{status:503});}
    return resend(url,init);
  });
  assert.equal((await handleWhopWebhook(webhook('membership.activated','evt-license',0),query,retry)).status,503);
  assert.equal((await handleWhopWebhook(webhook('membership.activated','evt-license',0),query,retry)).status,200);
  assert.equal((await handleWhopWebhook(webhook('membership.activated','evt-license',0),query,send)).status,200);
  assert.equal(deliveries.length,3);
  assert.equal(deliveries[2].payload.attachments[0].filename,'SellPostly-User-Guide-FR.pdf');
  const [whopLicense]=await query("SELECT * FROM license_keys WHERE whop_membership_id='mem_license'",[]);
  const whopActivation=await activate(whopLicense.key_code);
  assert.equal(whopActivation.status,200);
  assert.deepEqual(await whopActivation.json(),{valid:true,plan:'pro'});
  assert.equal(await licensedSeller(whopLicense.key_code,query),'whop-owner');
  assert.equal(await sellerPlan('whop-owner',query),'pro');
  assert.equal((await handleWhopWebhook(webhook('membership.deactivated','evt-cancel',1),query,send)).status,200);
  assert.equal(await licensedSeller(whopLicense.key_code,query),null);
  assert.equal(await sellerPlan('whop-owner',query),'free');

  t.mock.method(globalThis,'fetch',async(url:unknown)=>{
    if (String(url).endsWith('/mem_guest')) return Response.json({
      id:'mem_guest', status:'active', product:{title:'SellPostly Creator Pro'},
    });
    return new Response(null,{status:404});
  });
  const sample=await handleWhopWebhook(webhook('membership.activated','evt-sample',2,'sample@example.com','mem_sample'),query,send);
  assert.deepEqual(await sample.json(),{received:true,ignored:'user_not_found'});
  assert.equal(deliveries.length,3);
  const guest=await handleWhopWebhook(webhook('membership.activated','evt-guest',3,'guest@example.com','mem_guest'),query,send);
  assert.equal(guest.status,200);
  assert.equal(deliveries.length,4);
  const [guestLicense]=await query("SELECT * FROM license_keys WHERE whop_membership_id='mem_guest'",[]);
  assert.equal(guestLicense.user_id,null);
  await query("INSERT INTO subscriptions(owner_key,provider) VALUES('existing-free-shop','free')",[]);
  assert.equal(await activateLicense(guestLicense.key_code,'existing-free-shop',query),'existing-free-shop');
  assert.equal(await sellerPlan('existing-free-shop',query),'pro');
});

test('an authenticated admin can delete a key and invalidate its future redemption and sign-in',async(t)=>{
  const previous=process.env.ADMIN_SECRET_KEY;
  process.env.ADMIN_SECRET_KEY='test-admin-delete';
  t.after(()=>{if(previous===undefined)delete process.env.ADMIN_SECRET_KEY;else process.env.ADMIN_SECRET_KEY=previous;});
  const pg=new PGlite();
  t.after(()=>pg.close());
  const query:Query=async(sql,args)=>(await pg.query(sql,args)).rows as Awaited<ReturnType<Query>>;
  await pg.exec(await readFile('src/db/schema.sql','utf8'));

  const code=generateLicenseKey('pro');
  const [key]=await query("INSERT INTO license_keys(key_code,email,plan,locale) VALUES($1,'buyer@example.com','pro','en') RETURNING id",[code]);
  const request=(secret:string)=>new Request('https://sellpostly.com/api/admin/license-keys?'+new URLSearchParams({id:key.id}),{
    method:'DELETE',headers:{'x-admin-key':secret},
  });
  const admin=licenseAdminHandlers(query);
  assert.equal((await admin.DELETE(request('wrong'))).status,401);
  const owner=await activateLicense(code,null,query);
  assert.ok(owner);
  assert.equal(await licensedSeller(code,query),owner);
  assert.equal(await sellerPlan(owner,query),'pro');

  const response=await admin.DELETE(request('test-admin-delete'));
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{id:key.id});
  assert.deepEqual(await query('SELECT id FROM license_keys WHERE id=$1',[key.id]),[]);
  assert.equal(await activateLicense(code,null,query),null);
  assert.equal(await licensedSeller(code,query),null);
  assert.equal(await sellerPlan(owner,query),'free');
  assert.equal((await admin.DELETE(request('test-admin-delete'))).status,404);
});

test('admin send and resend use the persisted locale for the email and exact PDF bytes',async(t)=>{
  const pg=new PGlite();
  t.after(()=>pg.close());
  const query:Query=async(sql,args)=>(await pg.query(sql,args)).rows as Awaited<ReturnType<Query>>;
  for(const [name,value] of Object.entries({ADMIN_SECRET_KEY:'attachments-admin',RESEND_API_KEY:'attachments-resend'})){
    const previous=process.env[name];
    process.env[name]=value;
    t.after(()=>{if(previous===undefined)delete process.env[name];else process.env[name]=previous;});
  }
  await pg.exec(await readFile('src/db/schema.sql','utf8'));
  const payloads:{subject:string;html:string;text:string;attachments:{filename:string;content:string}[]}[]=[];
  const admin=licenseAdminHandlers(query,async(_url,init)=>{
    payloads.push(JSON.parse(String(init?.body)));
    return Response.json({id:'synthetic-email'});
  });
  const request=(value:object)=>new Request('https://sellpostly.com/api/admin/license-keys',{
    method:'POST',headers:{'x-admin-key':'attachments-admin','content-type':'application/json'},
    body:JSON.stringify(value),
  });
  for(const [locale,input,subject,greeting,instructions] of [
    ['en','unknown','Your SellPostly Secret Key','Hello,','Open your dashboard and enter this Secret Key'],
    ['fr',' FR ','Votre clé secrète SellPostly','Bonjour,','Ouvrez le tableau de bord et saisissez cette clé'],
    ['es','es','Tu clave secreta de SellPostly','Hola,','Abre el panel e introduce esta clave'],
    ['ar','ar','مفتاح SellPostly السري','مرحبًا،','افتح لوحة التحكم وأدخل المفتاح'],
  ] as const){
    payloads.length=0;
    const sent=await admin.POST(request({action:'generate',plan:'pro',email:locale+'@example.com',locale:input}));
    assert.equal(sent.status,200);
    const key=await sent.json();
    assert.equal(key.locale,locale);
    const resent=await admin.POST(request({action:'resend',id:key.id,locale:locale==='en'?'es':'en'}));
    assert.equal(resent.status,200);
    assert.equal((await resent.json()).resend_count,1);
    assert.equal(payloads.length,2);
    const guide=await readFile('public/guides/sellpostly-guide-'+locale+'.pdf');
    for(const email of payloads){
      assert.equal(email.subject,subject);
      assert.ok(email.html.includes('<p>'+greeting+'</p>'));
      assert.ok(email.html.includes(instructions));
      assert.ok(email.text.includes(greeting));
      assert.ok(email.text.includes(instructions));
      assert.ok(email.html.includes('lang="'+locale+'" dir="'+(locale==='ar'?'rtl':'ltr')+'"'));
      assert.equal(email.attachments.length,1);
      assert.equal(email.attachments[0].filename,'SellPostly-User-Guide-'+locale.toUpperCase()+'.pdf');
      assert.deepEqual(Buffer.from(email.attachments[0].content,'base64'),guide);
    }
  }
});
