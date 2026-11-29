'use client';

import {useEffect,useState} from 'react';
import {useLanguage} from '../language-context';
import {shopHeaders} from './multi-shop-data';
import type {Shop} from './shop-data';

type ShopContext = Pick<Shop,'shopId'|'shopMode'|'storeMode'>;

export default function OwnerShopNav({shopId,shopMode,storeMode}: ShopContext) {
  const {language,t}=useLanguage();
  const [ownedShop,setOwnedShop]=useState<ShopContext>();

  useEffect(()=>{
    if(!shopId)return;
    const controller=new AbortController();
    async function checkOwnership(){
      try {
        const response=await fetch('/api/shops',{
          headers:shopHeaders(localStorage),
          cache:'no-store',
          signal:controller.signal,
        });
        if(!response.ok)return;
        const {shops}=await response.json() as {shops?: ShopContext[]};
        const match=shops?.find(shop=>shop.shopId===shopId&&shop.shopMode===shopMode&&shop.storeMode===storeMode);
        if(!controller.signal.aborted)setOwnedShop(match);
      }catch{
        // Keep seller navigation hidden if ownership cannot be confirmed.
      }
    }
    void checkOwnership();
    return ()=>controller.abort();
  },[shopId,shopMode,storeMode]);

  if(!ownedShop||ownedShop.shopId!==shopId||ownedShop.shopMode!==shopMode||ownedShop.storeMode!==storeMode)return null;
  const selection=new URLSearchParams(storeMode==='niche'&&shopId?[['shopId',shopId]]:[['mode',shopMode]]);
  const builderHref='/shop?'+selection.toString();

  return <nav aria-label={t('Seller navigation')} className="border-b border-slate-200 bg-slate-50 text-slate-800">
    <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2 text-sm sm:px-6">
      <a href={builderHref} className="inline-flex items-center gap-2 font-semibold hover:underline">
        <span aria-hidden="true">{language==='ar'?'→':'←'}</span>
        {t('Back to Shop Builder')}
      </a>
      <a href="/dashboard" className="font-medium hover:underline">{t('Dashboard')}</a>
    </div>
  </nav>;
}
