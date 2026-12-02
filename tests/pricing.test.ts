import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {freeFeatures,proFeatures,pricingPaymentMethods,pricingMetadata,proUpgradeHref} from '../src/app/pricing/pricing-data';
import {upgradePrice} from '../src/lib/pro-upgrade';
import {paidPlans} from '../src/lib/paid-plans';
import {translations,type Message} from '../src/app/translations';

test('shop offers both Whop and crypto plans at the same advertised monthly prices',async()=>{
 const modal=await readFile('src/app/shop/pro-crypto-upgrade.tsx','utf8');
 const checkout=await readFile('src/app/pricing/whop-upgrade-link.tsx','utf8');
 assert.match(modal,/<WhopUpgradeLink plan=\{tier\}/);
 assert.match(checkout,/\/api\/checkout/);
 for(const [tier,price] of [['pro',19],['b2b',49]] as const){
  assert.equal(paidPlans[tier].monthlyUsd,price);
  assert.equal(upgradePrice(paidPlans[tier].cryptoPlan),String(price));
 }
 assert.doesNotMatch(modal,/NEXT_PUBLIC_(?:PRO_PRICE_USD|B2B_PLAN_PRICE)|\$15\b|\b15 USD\b/);
 assert.doesNotMatch(await readFile('src/app/translations.ts','utf8'),/\$15\b|\b15 USD\b/);
});

test('plan comparison and metadata cover requested capabilities in all languages and link to the real activation flow',async()=>{
 assert.equal(freeFeatures.length,6);assert.equal(proFeatures.length,6);assert.equal(pricingPaymentMethods.length,8);
 assert.ok(freeFeatures.includes('1 Primary Personal Store'));assert.ok(freeFeatures.includes('1 Primary Affiliate Deals Shop'));assert.ok(proFeatures.includes('Up to 10 Specialty Niche Stores'));
 const page=await readFile('src/app/pricing/pricing-content.tsx','utf8');
 const keys=[...freeFeatures,...proFeatures,...pricingPaymentMethods,...Array.from(page.matchAll(/t\('([^']+)'\)/g),m=>m[1])];
 for(const key of keys){const item=translations[key as Message];assert.ok(item?.fr,key);if(['PayPal','Payoneer','Wise','USDC'].includes(key))assert.equal(item?.ar,key);else assert.match(item?.ar||'',/[\u0600-\u06ff]/,key);}
 for(const lang of ['en','fr','ar'] as const){const meta=pricingMetadata(lang);assert.match(String(meta.alternates?.canonical),/\/pricing$/);assert.equal((meta.openGraph as any).title,meta.title);assert.equal((meta.twitter as any).card,'summary_large_image');if(lang==='ar')assert.match(String(meta.description),/[\u0600-\u06ff]/);}
 assert.equal(proUpgradeHref,'/shop?upgrade=pro');assert.match(page,/href=\{proUpgradeHref\}/);assert.match(page,/5% platform commission/);
 const gate=await readFile('src/app/shop/pro-gate.tsx','utf8');assert.match(gate,/!children&&!upgradeRequested/);assert.match(gate,/if\(!verified\)dialog.current\?\.showModal\(\)/);
 assert.match(await readFile('src/app/sitemap.ts','utf8'),/"\/pricing"/);
});
