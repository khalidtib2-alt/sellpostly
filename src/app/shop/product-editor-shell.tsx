'use client';
import {useEffect,useRef,type ReactNode} from 'react';
import {useLanguage} from '../language-context';

export default function ProductEditorShell({editing,onClose,children}:{editing:boolean;onClose:()=>void;children:ReactNode}){
 const {t}=useLanguage(),dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(editing&&!dialog.current?.open)dialog.current?.showModal();},[editing]);
 if(!editing)return children;
 return <dialog ref={dialog} onClose={onClose} aria-labelledby="edit-product-title" className="fixed inset-y-0 start-auto end-0 m-0 h-dvh max-h-none w-[min(100vw,48rem)] max-w-none overflow-y-auto bg-white p-4 text-slate-900 backdrop:bg-black/50">
  <header className="mb-4 flex items-center justify-between gap-4">
   <h2 id="edit-product-title" className="text-xl font-bold">{t('Edit Product')}</h2>
   <button type="button" className="rounded-lg border px-3 py-2" onClick={()=>dialog.current?.close()}>{t('Close')}</button>
  </header>
  {children}
 </dialog>;
}
