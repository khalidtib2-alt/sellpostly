'use client';
import {useEffect,useRef,useState} from 'react';
import type {Message} from '../translations';
import {useLanguage} from '../language-context';
import SocialBrandIcon from './social-brand-icon';
import {socialBrandAction,type SharePlatform} from './social-brand-links';
import {downloadProductImage,productImageFile} from './share-product-image';

type Props={url:string;title:string;image?:string;getText?:()=>string;caption?:string;heading?:'Share this page'|'Share Store'|'Share Product'};
export default function SocialShareBar({url,title,image='',getText,caption,heading='Share this page'}:Props){
 const {t}=useLanguage(),[status,setStatus]=useState<Message|''>('');
 const [sharing,setSharing]=useState(false),[showCaption,setShowCaption]=useState(false);
 const pending=useRef<{image:string;file:Promise<File|undefined>}|null>(null);
 const fullCaption=caption&&url?caption+'\n\n'+url:'';
 useEffect(()=>{if(status){const timer=setTimeout(()=>setStatus(''),5000);return()=>clearTimeout(timer);}},[status]);

 function copy(value:string,success:Message='Copied!'){
  try{
   return navigator.clipboard.writeText(value).then(()=>{setStatus(success);return true;}).catch(()=>{copyFailed();return false;});
  }catch{copyFailed();return Promise.resolve(false);}
 }
 function copyFailed(){
  if(caption)setShowCaption(true);
  setStatus('Copy failed. Select the text to copy it manually.');
 }
 function share(platform:SharePlatform){
  if(!url)return;
  try{
   const action=socialBrandAction(platform,url,title,image,caption||getText?.()||'',!!caption);
   if(action.copy)void copy(action.copyText);
   if(action.href)window.open(action.href,'_blank','noopener,noreferrer');
  }catch{copyFailed();}
 }
 function prepareImage(){
  if(pending.current?.image!==image)pending.current={image,file:productImageFile(image).catch(()=>undefined)};
  return pending.current.file;
 }
 async function shareImage(){
  if(!fullCaption||!image||sharing)return;
  setSharing(true);
  try{
   // Start clipboard access within the click when native file sharing is unavailable.
   const copied=typeof navigator.share!=='function'?copy(fullCaption):undefined;
   const file=await prepareImage();
   if(!file){
    pending.current=null;
    await (copied||copy(fullCaption));
    setStatus('Product image could not be downloaded.');
    return;
   }
   const payload={files:[file],text:fullCaption};
   if(typeof navigator.share==='function'&&navigator.canShare?.(payload)){
    try{await navigator.share(payload);return;}
    catch(error){if(error instanceof Error&&error.name==='AbortError')return;}
   }
   downloadProductImage(file);
   if(copied){if(await copied)setStatus('Image downloaded and caption copied.');}
   else await copy(fullCaption,'Image downloaded and caption copied.');
  }catch{
   await copy(fullCaption);
   setStatus('Product image could not be downloaded.');
  }finally{setSharing(false);}
 }

 return <section className="social-share-bar" aria-label={t(heading)}>
  <h2>{t(heading)}</h2>
  {caption&&image&&<button type="button" className="my-3 rounded-xl bg-emerald-700 px-4 py-3 font-bold text-white disabled:opacity-50" disabled={!url||sharing} onPointerEnter={()=>{void prepareImage();}} onPointerDown={()=>{void prepareImage();}} onFocus={()=>{void prepareImage();}} onClick={()=>void shareImage()}>{t('Share Image + Caption')}</button>}
  <div className="social-share-buttons">
   {(['WhatsApp','Facebook','X','Pinterest','Instagram','TikTok','Telegram','Copy'] as const).map(platform=>{
    const label=platform==='Copy'?t(caption?'Copy Caption':'Copy Link'):platform;
    return <button key={platform} type="button" disabled={!url} data-brand={platform.toLowerCase()} className="social-brand" onClick={()=>share(platform)} aria-label={label} title={label}><SocialBrandIcon name={platform}/><span>{label}</span></button>;
   })}
  </div>
  {showCaption&&fullCaption&&<label className="mt-3 block">{t('Copy Caption')}<textarea dir="auto" className="mt-1 w-full rounded-lg border p-3" rows={5} readOnly value={fullCaption} onFocus={e=>e.currentTarget.select()}/></label>}
  <p role="status">{status?t(status):!url?t('Publish your shop to create a shareable product link.'):caption?t('Paste the copied caption into the app if it does not appear automatically.'):t('Instagram and TikTok: copy the link or caption, then paste it into your post or bio.')}</p>
 </section>;
}
