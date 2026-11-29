'use client';

import {useLanguage} from '../language-context';
import {productVideo} from './promo-video';
import type {Product} from './shop-data';

export default function ProductMediaFields({product,affiliate}:{product?:Product;affiliate:boolean}){
 const {t}=useLanguage();
 return <div className="grid gap-3 sm:col-span-2">
  {affiliate&&<label className="flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm font-semibold">
   <input type="checkbox" className="size-4 shrink-0 accent-emerald-700" name="enableLandingPage" defaultChecked={product?.enableLandingPage===true}/>
   {t('Enable Warm-Up Landing Page (/lp)')}
  </label>}
  <label className="block text-sm font-semibold">
   {t('Product Video URL (MP4, WebM, YouTube, or TikTok)')}
   <input className="mt-1 block w-full rounded-lg border border-slate-300 p-2 font-normal" type="url" dir="ltr" name="videoUrl" maxLength={2048} defaultValue={product?productVideo(product)?.url||'':''} placeholder="https://www.youtube.com/shorts/..." onChange={event=>event.target.setCustomValidity('')}/>
  </label>
 </div>;
}
