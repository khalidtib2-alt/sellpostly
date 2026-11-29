"use client";
import SocialShareBar from './social-share-bar';
import ShopLogo from './shop-logo';
import {saveLogo} from './save-shop-logo';
import {storeCurrencies,storeCurrency} from './store-currency';
import ProductEditorShell from './product-editor-shell';
import ProductMediaFields from './product-media-fields';
import ShopLogoEditor from './shop-logo-editor';
import {saveShopDraft,publishShopDraft,publishShopCatalog} from '../../lib/shop-publishing';
import PublishControls,{type PublishState} from './publish-controls';
import {StorefrontVisit} from './storefront-visit';
import CategoryManager from './category-manager';
import {activeCategory,addCustomCategory,categoryKey,categoryOptions,cleanCategory} from './category-data';
import ProductPrice from './product-price';
import DeleteShopDialog from './delete-shop-dialog';
import {removeNicheShopDraft} from './delete-shop-storage';
import {studioImportKey} from '../../lib/studio-handoff';
import CopyAssistant from '../generation/copy-assistant';
import type {CopyResult} from '../../lib/generation-data';
import StorePolicy from './store-policy';
import {refundPolicies,refundPolicyLabels} from './store-policy-data';
import MainStoreLink from './main-store-link';
import ExternalCatalogImport,{catalogRequest,type CatalogImportCounts} from './external-catalog-import';
import {catalogMessage} from './external-catalog-messages';
import {catalogImageLimit,type NormalizedCatalogItem} from '../../lib/external-catalog-data';
import MultiShopSwitcher from './multi-shop-switcher';
import {shopListKey,activeShopKey,shopSelection,readShopList,persistShop,switchShop,shopDraftKey,shopHeaders,targetPendingShop} from './multi-shop-data';
import {cardShareUrl} from '../../lib/storefront-seo';
import {defaultStock,isLocalStock,resolvePhotos,selectStock,type StockPhoto} from './stock-photos';
import {unbrandedQuery} from './unbranded-query';
import {productVideo,promoVideo} from './promo-video';
import {savePaymentSettings} from '../../lib/save-payment-settings';
import StorefrontSeoLocale from './storefront-seo-locale';
import PaymentSettingsEditor from './payment-settings';
import AffiliateImageEditor from './affiliate-image-editor';
import {extractProductIdentity,studioCover,isStudioCover,type VisualNiche} from './product-identity';
import {disclosurePresets,isAmazonDestination,amazonImageNotice,amazonAffiliateProduct,isAmazonCdnImage,affiliateImage,studioCategoryImage} from './affiliate-compliance';
import {translations} from '../translations';
import {StorefrontHero,StorefrontProducts} from './storefront-templates';
import {shopAccents,shopAccentNames} from './storefront-style';
import {productCheckout} from './product-checkout';
import ShareModal from './share-modal';
import CodCheckout from './cod-checkout';
import {switchCatalog,modeCatalogKey} from './catalog-modes';
import {createSampleShop,upgradeDemoPhotos} from './demo-products';
import {useShopCart} from './use-shop-cart';
import {productDestination,landingEnabled,productShareUrl,storePath} from './product-links';
import {publicLink} from "../../lib/public-url";

import { escrowReady, holdDays } from "./escrow-config";
import BuyerStoreFooter from "./buyer-store-footer";
import { consumePending,importFromHash,pendingShopKey,normalizePending } from "../../lib/shop-handoff";
import CartDrawer from "./cart-drawer";
import {VariantEditor} from './variant-controls';
import {inventoryMessage} from './inventory-messages';
import {normalizeVariants,type OrderItem,type StockVariant} from './inventory-data';
import { cartTotal,catalogCartLines,moveCartVariant,type CartLine } from "./cart-data";

import CryptoCheckout from "./peer-checkout";
import { Fragment, useEffect, useState, useRef } from "react";
import { surfaces, surfaceNames, type Surface } from "../theme-picker";
import { useLanguage } from "../language-context";
import type { Message } from "../translations";
import { normalizeGender, type Gender, categories, decodeShop, safeImage, safeUrl, shopKey, validateShop, dealBadges, type DealBadge, type Product, type Shop } from "./shop-data";

const field="mt-1 block w-full rounded-lg border border-slate-300 p-2";
const button="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white";
function mergeSavedProductFields(draft:Shop,server:Shop,discardEdits=false):Shop {
 const current=new Map(server.products.map(product=>[product.id,product]));
 return {...draft,shopId:server.shopId||draft.shopId,products:draft.products.map(product=>{
  const saved=current.get(product.id);
  if(!saved)return product;
  const currentVideo=saved.videoUrl||saved.videoUrlSaved?{...product,videoUrl:saved.videoUrl,videoUrlSaved:saved.videoUrlSaved,promo_video_url:saved.promo_video_url}:product;
  if(draft.shopMode==='affiliate')return {...currentVideo,enableLandingPage:saved.enableLandingPage};
  return product.inventoryEdit&&!discardEdits?currentVideo:{...currentVideo,stock:saved.stock,variants:saved.variants,inventoryVersion:saved.inventoryVersion,inventoryEdit:undefined};
 })};
}
export default function ShopBuilder({isSharedBuyerView=false,initialShop,publicSlug,verifiedStore=false,workspace='products'}:{workspace?:'products'|'settings';isSharedBuyerView?:boolean;initialShop?:Shop;publicSlug?:string;verifiedStore?:boolean}){
  const {t,language,setLanguage}=useLanguage();
  const [shop,setShop]=useState<Shop>(initialShop?validateShop(initialShop):{name:"",bio:"",phone:"",shopMode:"affiliate",shopTheme:"white",products:[]});
  const importDialog=useRef<HTMLDialogElement>(null);
  const [importBusy,setImportBusy]=useState(false),[importOpen,setImportOpen]=useState(false),[createdImport,setCreatedImport]=useState<CatalogImportCounts>();
  const [shops,setShops]=useState<Shop[]>([]),[tier,setTier]=useState<'free'|'pro'>('free');
  const [syncState,setSyncState]=useState<PublishState>('draft');
  const publishedSnapshot=useRef('');
  const [publishedSlug,setPublishedSlug]=useState(publicSlug||''),[publishing,setPublishing]=useState(false);
  const [assignedHold,setAssignedHold]=useState(holdDays(initialShop?.escrowHoldDays));
  const [policyLoaded,setPolicyLoaded]=useState(!!initialShop);
  const [loaded,setLoaded]=useState(!!initialShop),[shared,setShared]=useState(isSharedBuyerView),[preview,setPreview]=useState(isSharedBuyerView),[adding,setAdding]=useState(false);
  const [checkout,setCheckout]=useState<{product:Product;details:string;items?:OrderItem[]} | null>(null);

  const [cartOpen,setCartOpen]=useState(false);
  const [shareTarget,setShareTarget]=useState<{url:string;title:string;product?:boolean}|null>(null),[codLines,setCodLines]=useState<CartLine[]|null>(null);
  const [imageNotice,setImageNotice]=useState(false);
  const [paymentMessage,setPaymentMessage]=useState<Message|''>('');
  const [draftUrl,setDraftUrl]=useState(''),[draftAmazonBlocked,setDraftAmazonBlocked]=useState(false);
  const [draftAiImage,setDraftAiImage]=useState(false),[draftAiPrompt,setDraftAiPrompt]=useState('');
  const [draftDigital,setDraftDigital]=useState(false);
  const [draftStock,setDraftStock]=useState<StockPhoto|undefined>();const [draftGender,setDraftGender]=useState<Gender>('unisex');
  const [draftTitle,setDraftTitle]=useState(''),[draftCategory,setDraftCategory]=useState(''),[identityOverride,setIdentityOverride]=useState(''),[editorCover,setEditorCover]=useState<VisualNiche|undefined>();
  const [variants,setVariants]=useState<StockVariant[]>([]),[inventoryError,setInventoryError]=useState<'invalid'|'conflict'|'inUse'|'error'>();
  const [editing,setEditing]=useState<Product | null>(null);
  const [videoSaveFailed,setVideoSaveFailed]=useState(false);
  useEffect(()=>{setVariants(editing?.variants||[]);setDraftAiImage(editing?.aiGeneratedImage||false);setDraftAiPrompt(editing?.aiImagePrompt||'');setDraftDigital(editing?.isDigital??editing?.category==='Digital Product');setDraftTitle(editing?.name||'');setDraftUrl(editing?.url||'');setDraftAmazonBlocked(editing?.amazonImageBlocked||false);setDraftCategory(editing?.category||'');setIdentityOverride(editing?.identityOverride||'');setEditorCover(editing?.editorialCover);setDraftStock(editing?.stockPhoto);setDraftGender(editing?.gender||'unisex');},[editing,adding]);
  const [genderFilter,setGenderFilter]=useState<Gender | "all">("all");
  const [search,setSearch]=useState("");
  const [visible,setVisible]=useState(24);
  const snapshot=typeof window==='undefined'?undefined:new URLSearchParams(location.search).get('s')||undefined;
  const [cart,setCart]=useShopCart(shop,publicSlug,snapshot,loaded&&shop.shopMode==='personal');
  const [filter,setFilter]=useState("All"),[photo,setPhotoRaw]=useState(""),[status,setStatus]=useState<Message|"">("");
  useEffect(()=>{
    let cancelled=false;
    async function load(){
      if(initialShop){setShop(validateShop(initialShop));setShared(true);setPreview(true);setLoaded(true);return;}
      const params=new URLSearchParams(location.search);
      try{
        if(isSharedBuyerView || params.has("s")){
          const decoded=await decodeShop(params.get("s")!);if(cancelled)return;
          setShop(decoded);setShared(true);setPreview(true);
        } else {
          let initial=createSampleShop();
          try {
            const saved=localStorage.getItem(shopKey);if(saved)initial=upgradeDemoPhotos(validateShop(JSON.parse(saved)));
            const response=await fetch('/api/shops',{headers:shopHeaders(localStorage),cache:'no-store'});
            if(response.ok){const settings=await response.json();setTier(settings.tier==='pro'?'pro':'free');
 const server:Shop[]=Array.isArray(settings.shops)?settings.shops.map(validateShop):[];
 for(const mode of ['affiliate','personal'] as const){if(!server.some(s=>s.storeMode!=='niche'&&s.shopMode===mode)){const catalog=settings[mode+'_catalog'];const draft=localStorage.getItem(modeCatalogKey(mode));server.push(validateShop(catalog|| (draft?JSON.parse(draft):{name:initial.name,bio:'',products:[],shopMode:mode})));}}
 const list=server.map(target=>{const draft=localStorage.getItem(shopDraftKey(target))||(saved&&target.storeMode!=='niche'&&target.shopMode===initial.shopMode?saved:null);return draft?mergeSavedProductFields(validateShop({...JSON.parse(draft),shopId:target.shopId,customSlug:target.customSlug,storeMode:target.storeMode,shopMode:target.shopMode,escrowHoldDays:target.escrowHoldDays,mainStoreSlug:target.mainStoreSlug}),target):target;});
 localStorage.setItem(shopListKey,JSON.stringify(list));setShops(list);
 const requestedShopId=params.get('shopId'),requestedMode=params.get('mode');
 const requestedShop=requestedShopId
   ?list.find(s=>s.storeMode==='niche'&&s.shopId===requestedShopId)
   :list.find(s=>s.storeMode!=='niche'&&s.shopMode===requestedMode);
 const active=requestedShop||(!requestedMode?list.find(s=>shopSelection(s)===(localStorage.getItem(activeShopKey)||shopSelection(initial))):undefined);
 if(active)initial=active;else if(initial.storeMode==='niche'||!saved)initial=list.find(s=>s.storeMode!=='niche'&&s.shopMode===initial.shopMode)||list[0]||initial;
 if(initial.customSlug||settings.slug)setPublishedSlug(initial.customSlug||settings.slug);
 }
          }catch{}
          if(params.get("mode")==="personal"&&initial.shopMode!=="personal")initial=switchCatalog(initial,"personal",localStorage);
          if(workspace==='products'&&params.get("addTitle")){
            const destination=params.get("addDestination");initial=targetPendingShop(initial,params.get('addShopId')||undefined,destination==='affiliate'||destination==='personal'?destination:undefined,localStorage);if((destination==="affiliate"||destination==="personal")&&initial.shopMode!==destination)initial=switchCatalog(initial,destination,localStorage);
            setPreview(true);
            const product:Product={createdAt:new Date().toISOString(),id:crypto.randomUUID(),name:params.get("addTitle")!.slice(0,120),price:(params.get("addPrice")||"").slice(0,50),description:(params.get("addDescription")||"").slice(0,4000),image:safeImage(params.get("addImage")||""),url:safeUrl(params.get("addUrl")||""),gender:normalizeGender(params.get("addGender")),category:initial.storeMode==='niche'?initial.nicheName||'Other':(params.get("addCategory")||"Top Deals").slice(0,80),source:"Other"};
            initial.products.push(product);
            setFilter(initial.storeMode==='niche'?'All':product.category);
            try {localStorage.setItem(shopKey,JSON.stringify(initial));}catch{setStatus("Could not save. Device storage may be full.");}
            history.replaceState(null,"",location.pathname);
          }

          if(workspace==='products')try {
            const consume=()=>{
              const result=consumePending(initial,localStorage);initial=result.shop;
              if(result.category)setFilter(result.category);
              if(result.added){setStatus("Product added to My Shop!");setPreview(true);}
            };
            consume();
            const incoming=importFromHash(location.hash);
            if(incoming){
              localStorage.setItem(pendingShopKey,JSON.stringify(incoming.item));
              history.replaceState(history.state,"",location.pathname+location.search+incoming.remainingHash);
              consume();
            }
          }catch{setStatus("Could not save. Device storage may be full.");}
          if(cancelled)return;setShop(validateShop(initial));
        }
      }catch{setStatus("Could not open this shop link.");}
      if(!cancelled)setLoaded(true);
    }
    load();return()=>{cancelled=true;};
  },[initialShop,isSharedBuyerView]);
  useEffect(()=>{if(loaded&&!shared)try{localStorage.setItem(shopKey,JSON.stringify(shop));persistShop(shop,localStorage);setShops(readShopList(localStorage));}catch{setStatus("Could not save. Device storage may be full.");}},[shop,loaded,shared]);
  useEffect(()=>{
    if(shared||!loaded)return;
    let active=true;
    async function refreshPolicy(){
      try{
        const key=localStorage.getItem("sellpostly-pro-key")||"";
        const response=await fetch("/api/shops",{headers:shopHeaders(localStorage),cache:"no-store"});
        if(!response.ok)throw Error();
        const settings=await response.json();
        if(active){setTier(settings.tier==='pro'?'pro':'free');const current=shopRef.current;const assigned=(settings.shops||[]).find((s:Shop)=>shopSelection(s)===shopSelection(current));if(assigned?.customSlug||current.customSlug||settings.slug)setPublishedSlug(assigned?.customSlug||current.customSlug||settings.slug);const days=holdDays(assigned?.escrowHoldDays??settings.escrow_hold_days);setAssignedHold(days);setPolicyLoaded(true);setShop(previous=>({...previous,escrowHoldDays:days,mainStoreSlug:assigned?.mainStoreSlug}));}
      }catch{if(active)setStatus("Could not refresh the admin-assigned hold period. Try again.");}
    }
    refreshPolicy();window.addEventListener("focus",refreshPolicy);
    return()=>{active=false;window.removeEventListener("focus",refreshPolicy);};
  },[shared,loaded,shop.shopId,shop.shopMode]);
  const shopRef=useRef(shop);shopRef.current=shop;
  useEffect(()=>{
    if(!loaded||shared||workspace!=='products')return;
    const receive=()=>{try{const result=consumePending(shopRef.current,localStorage);if(result.added||shopSelection(result.shop)!==shopSelection(shopRef.current)){shopRef.current=result.shop;setShop(result.shop);setPublishedSlug(result.shop.customSlug||'');setFilter(result.category||'All');setGenderFilter('all');setPreview(true);setAdding(false);if(result.added)setStatus('Product added to My Shop!');}}catch{setStatus('Could not save. Device storage may be full.');}};
    const message=(event:MessageEvent)=>{if(event.source!==window||event.origin!==location.origin||event.data?.type!=='SELLPOSTLY_PRODUCT_IMPORT')return;try{const item=normalizePending(event.data.product);localStorage.setItem(pendingShopKey,JSON.stringify(item));receive();}catch{setStatus('Could not save. Device storage may be full.');}};
    const storage=(event:StorageEvent)=>{if(event.key===pendingShopKey)receive();};
    window.addEventListener('message',message);window.addEventListener('storage',storage);window.addEventListener('focus',receive);receive();
    return()=>{window.removeEventListener('message',message);window.removeEventListener('storage',storage);window.removeEventListener('focus',receive);};
  },[loaded,shared]);
  useEffect(()=>{if(loaded&&!shared)setSyncState(publishedSnapshot.current===JSON.stringify(shop)?'published':'draft');},[shop,loaded,shared]);
  function saveDraft(){setSyncState('saving');try{saveShopDraft(shopRef.current,localStorage);setShops(readShopList(localStorage));setSyncState('saved');}catch{setSyncState('error');}}
  async function readServerInventory(target:Shop,slug=target.customSlug){
    const response=await fetch('/api/shops',{headers:shopHeaders(localStorage),cache:'no-store'});
    if(!response.ok)throw Error();
    const {shops:list}=await response.json();
    const server=(list as Shop[]).find(value=>value.shopMode===target.shopMode&&(target.shopId?value.shopId===target.shopId:value.customSlug===slug));
    if(!server)throw Error();
    return validateShop(server);
  }

  async function reloadInventory(){
    const target=shopRef.current;
    try{
      const server=await readServerInventory(target);
      setShop(value=>shopSelection(value)===shopSelection(target)?mergeSavedProductFields(value,server,true):value);
      setEditing(null);setAdding(false);setInventoryError(undefined);
    }catch{setInventoryError('error');}
  }

  async function publishLive(current=shopRef.current){
    if(publishing)return;
    setPublishing(true);setSyncState('publishing');setInventoryError(undefined);
    try{
      const result=await publishShopDraft(current,localStorage);
      if(shopSelection(shopRef.current)!==shopSelection(current)){setSyncState('draft');return;}
      setPublishedSlug(result.slug);
      let saved=current;
      if(current.shopMode==='personal'){
        try{saved=mergeSavedProductFields(current,await readServerInventory(current,result.slug),true);}catch{}
      }
      publishedSnapshot.current=JSON.stringify(saved);
      if(shopRef.current===current&&saved!==current)setShop(saved);
      setSyncState(shopRef.current===current?'published':'draft');
    }catch(error){
      if(error instanceof Error&&error.message==='INVENTORY_CONFLICT')setInventoryError('conflict');
      if(error instanceof Error&&error.message==='INVENTORY_IN_USE')setInventoryError('inUse');
      setSyncState('error');
    }finally{setPublishing(false);}
  }
  async function share(product?:Product){
    if(!shared&&product&&publishedSlug&&(product.importSourceUrl!==undefined||(shop.shopMode==='affiliate'&&landingEnabled('affiliate',product)))){setShareTarget({url:productShareUrl(productDestination(product,shop.shopMode,publishedSlug)),title:product.name,product:true});return;}
    if(publicSlug||snapshot){setShareTarget({url:product?(publicSlug&&landingEnabled(shop.shopMode,product)?productShareUrl(productDestination(product,shop.shopMode,publicSlug)):cardShareUrl(shop.shopMode,product.id,publicSlug,snapshot)):productShareUrl(publicSlug?storePath(publicSlug,shop.shopMode):'/shop?'+new URLSearchParams({s:snapshot!})),title:product?.name||shop.name,product:!!product});return;}
    try{
      const response=await fetch("/api/shops",{method:"POST",headers:{"Content-Type":"application/json",...shopHeaders(localStorage)},body:JSON.stringify(shop)});
      if(!response.ok)throw Error();
      const result=await response.json();
      setPublishedSlug(result.slug);setShareTarget({url:product?productShareUrl(productDestination(product,shop.shopMode,result.slug)):productShareUrl(storePath(result.slug,shop.shopMode)),title:product?.name||shop.name,product:!!product});
    }catch{setStatus("Could not publish the shop. Check your Pro license and database setup.");}
  }
  async function savePayments(){
    if(publishing)return;setPublishing(true);setPaymentMessage('');
    const snapshot=shopRef.current;
    try{const result=await savePaymentSettings(snapshot,localStorage);setPublishedSlug(result.slug);
      if(shopRef.current===snapshot){setShop(result.shop);setPaymentMessage(result.localSaved?'Payment settings saved.':'Payment settings saved online. Local storage is full.');}
      else setPaymentMessage('Payment settings saved. New edits remain unsaved.');
    }catch(e){setPaymentMessage(e instanceof Error&&e.message==='STORE_POLICY_REQUIRED'?'Select a refund policy and enter a delivery timeframe before saving.':'Could not save payment settings. Check your license and connection.');}finally{setPublishing(false);}
  }
  async function saveStoreSettings(){
    if(publishing)return;setPublishing(true);setStatus('');
    try{const current=shopRef.current;const response=await fetch('/api/shops',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',...shopHeaders(localStorage)},body:JSON.stringify(current)});if(!response.ok)throw Error();const result=await response.json();let slug=result.slug;if(current.customSlug&&current.customSlug!==slug){const renamed=await fetch('/api/shops',{method:'POST',headers:{'Content-Type':'application/json',...shopHeaders(localStorage)},body:JSON.stringify({action:'rename',shopId:current.shopId,slug:current.customSlug,currentSlug:slug})});if(!renamed.ok)throw Error();slug=(await renamed.json()).slug;}setPublishedSlug(slug);setShop(value=>({...value,customSlug:slug}));setStatus(shopRef.current===current?'Store settings saved.':'Store settings saved. New edits remain unsaved.');}
    catch{setStatus('Could not save store settings. Try again.');}finally{setPublishing(false);}
  }
  async function shareMode(mode:'affiliate'|'personal',copyOnly=false){
    if(publishing)return;setPublishing(true);
    try{
      const headers={'Content-Type':'application/json',...shopHeaders(localStorage)};
      let selected=shop;
      if(mode!==shop.shopMode){const saved=localStorage.getItem(modeCatalogKey(mode));if(saved)selected=validateShop(JSON.parse(saved));else{const settings=await fetch('/api/shops',{headers,cache:'no-store'});if(!settings.ok)throw Error();const value=await settings.json();selected=value[mode+'_catalog']?validateShop(value[mode+'_catalog']):validateShop({...shop,shopMode:mode,products:[]});}}
      const response=await fetch('/api/shops',{method:'POST',headers,body:JSON.stringify(selected)});if(!response.ok)throw Error();
      const result=await response.json();setPublishedSlug(result.slug);const url=productShareUrl(storePath(result.slug,mode));
      if(copyOnly){await navigator.clipboard.writeText(url);setStatus('Copied!');}else setShareTarget({url,title:selected.name});
    }catch{setStatus('Could not publish the shop. Check your Pro license and database setup.');}finally{setPublishing(false);}
  }
  function primaryShop(mode:'affiliate'|'personal'){return readShopList(localStorage).find(s=>s.storeMode!=='niche'&&s.shopMode===mode)||validateShop({name:'',bio:'',shopMode:mode,products:[]});}
  function activateShop(target:Shop){try{const next=switchShop(shopRef.current,target,localStorage);shopRef.current=next;setShop(next);setPublishedSlug(next.customSlug||'');setAssignedHold(holdDays(next.escrowHoldDays));setFilter('All');setGenderFilter('all');setSearch('');setAdding(false);setEditing(null);setCartOpen(false);setCheckout(null);setCodLines(null);setPaymentMessage('');setStatus('');}catch{setStatus('Could not save. Device storage may be full.');}}
  async function deleteActiveNiche(){const target=shopRef.current;if(target.storeMode!=='niche'||target.isPrimary!==false||!target.shopId)throw Error('PRIMARY_SHOP_PROTECTED');setPublishing(true);try{const response=await fetch('/api/shops?id='+encodeURIComponent(target.shopId),{method:'DELETE',headers:shopHeaders(localStorage)});if(!response.ok)throw Error('DELETE_FAILED');try{const result=removeNicheShopDraft(target,localStorage);shopRef.current=result.shop;setShop(result.shop);setShops(result.shops);setPublishedSlug(result.shop.customSlug||'');setAssignedHold(holdDays(result.shop.escrowHoldDays));setAdding(false);setEditing(null);setCartOpen(false);setCheckout(null);setCodLines(null);setPaymentMessage('');setStatus('Niche shop deleted.');}catch{location.replace('/settings');}}finally{setPublishing(false);}}
  const [selectedProducts,setSelectedProducts]=useState<string[]>([]);
  const [bulkAction,setBulkAction]=useState<'all'|'selected'>();
  const bulkDialog=useRef<HTMLDialogElement>(null);
  const selectionKey=shopSelection(shop);
  useEffect(()=>{setSelectedProducts([]);setBulkAction(undefined);bulkDialog.current?.close();},[selectionKey]);
  const selectedIds=shop.products.filter(p=>selectedProducts.includes(p.id)).map(p=>p.id);
  function confirmRemoval(action:'all'|'selected'){
    setBulkAction(action);
    bulkDialog.current?.showModal();
  }
  async function catalogShopId(target:Shop){
    if(target.shopId||!publishedSlug)return target.shopId;
    const response=await fetch('/api/shops',{headers:shopHeaders(localStorage),cache:'no-store'});
    if(!response.ok)throw Error('SHOP_LOOKUP_FAILED');
    const settings=await response.json();
    return target.storeMode==='niche'?(settings.shops as Shop[]).find(value=>value.customSlug===publishedSlug)?.shopId:settings.id as string|undefined;
  }
  async function removeProducts(){
    if(publishing||!bulkAction)return;
    const target=shopRef.current,all=bulkAction==='all',ids=new Set(selectedIds);
    setPublishing(true);
    try{
      const shopId=await catalogShopId(target);
      if(shopId){
        const response=await fetch('/api/shops/products',{method:'DELETE',headers:{'Content-Type':'application/json',...shopHeaders(localStorage)},body:JSON.stringify({shopId,mode:target.shopMode,all,ids:[...ids]})});
        if(!response.ok){const result=await response.json();throw Error(result.error);}
      }
      const current=shopRef.current;
      if(shopSelection(current)===shopSelection(target)){
        const next=validateShop({...current,products:current.products.filter(p=>!all&&!ids.has(p.id))});
        setShop(next);setEditing(null);setSelectedProducts([]);
      }
      bulkDialog.current?.close();
      setStatus('Products removed.');
    }catch(error){
      if(error instanceof Error&&error.message==='INVENTORY_IN_USE')setInventoryError('inUse');
      setStatus('Could not remove products.');
      bulkDialog.current?.close();
    }finally{setPublishing(false);}
  }
  async function saveCatalogLogo(logo:string){
    if(publishing)return;
    const current=shopRef.current;
    setPublishing(true);
    try{
      const shopId=await catalogShopId(current);
      if(shopId)await saveLogo({...current,shopId},logo,localStorage);
      setStatus('Shop logo saved.');
    }catch{
      setShop(value=>shopSelection(value)===shopSelection(current)?{...value,logo:current.logo}:value);
      setStatus('Could not save store settings. Try again.');
    }finally{setPublishing(false);}
  }
  async function copyFunnelLink(product:Product){
    if(publishing)return;
    setPublishing(true);
    try{
      const current=shopRef.current;
      const slug=publishedSlug&&(current.shopMode==='affiliate'||product.importSourceUrl!==undefined)?publishedSlug:(await publishShopDraft(current,localStorage)).slug;
      setPublishedSlug(slug);
      await navigator.clipboard.writeText(productShareUrl(productDestination(product,current.shopMode,slug)));
      setStatus('Copied!');
    }catch{setStatus('Could not publish the shop. Check your Pro license and database setup.');}
    finally{setPublishing(false);}
  }
  async function importCatalog(items: NormalizedCatalogItem[]) {
    const target=shopRef.current;
    const result=await catalogRequest<CatalogImportCounts & {shopId:string;slug:string;products:Product[]}>({
      action:'commit', targetShopId:target.shopId, storeMode:target.shopMode,
      createPrimary:!target.shopId&&target.storeMode!=='niche', shopName:target.name, items, skipDuplicates:true,
    });
    const merge=(current:Shop)=>validateShop({...current,shopId:result.shopId,customSlug:result.slug,
      products:[...current.products,...result.products.filter(product=>!current.products.some(existing=>existing.id===product.id))]});
    if(shopSelection(shopRef.current)===shopSelection(target)){
      setShop(current=>shopSelection(current)===shopSelection(target)?merge(current):current);
      setPublishedSlug(result.slug);setFilter('All');setGenderFilter('all');
    }else{
      const list=readShopList(localStorage).map(current=>shopSelection(current)===shopSelection(target)?merge(current):current);
      try{
        localStorage.setItem(shopListKey,JSON.stringify(list));
        localStorage.setItem(shopDraftKey(target),JSON.stringify(list.find(current=>shopSelection(current)===shopSelection(target))||merge(target)));
        setShops(list);
      }catch{setStatus('Could not save. Device storage may be full.');}
    }
    return result;
  }
  async function createNiche(value:Record<string,string>,items:NormalizedCatalogItem[]){const r=await fetch('/api/shops',{method:'POST',headers:{'Content-Type':'application/json',...shopHeaders(localStorage)},body:JSON.stringify({action:'createNiche',shop:{...value,...(items.length?{externalCatalog:items}:{})}})});const result=await r.json();if(!r.ok)throw Error(result.error);const next=validateShop(result.shop);const list=[...readShopList(localStorage),next];localStorage.setItem(shopListKey,JSON.stringify(list));setShops(list);activateShop(next);setPreview(false);setCreatedImport(result.shop.catalogImport);}
  function productCopyInput(){const form=document.getElementById('shop-product-form') as HTMLFormElement|null;const data=form?new FormData(form):null;return {title:String(data?.get('name')||draftTitle),description:String(data?.get('description')||''),price:String(data?.get('price')||''),category:shop.nicheName||draftCategory,destination:shop.shopMode};}
  function applyProductCopy(copy:CopyResult){const form=document.getElementById('shop-product-form') as HTMLFormElement|null;if(!form)return;for(const [key,value] of Object.entries({description:copy.description,keyHighlights:copy.highlights.join('\n'),promoCaption:copy.caption})){const field=form.elements.namedItem(key) as HTMLTextAreaElement|null;if(field)field.value=value;}}
  function editInStudio(product:Product){try{localStorage.setItem(studioImportKey,JSON.stringify(normalizePending({...product,title:product.name,destination:shop.shopMode,targetShopId:shop.shopId})));location.href='/studio';}catch{setStatus('Could not save. Device storage may be full.');}}
  function createPost(product:Product){
    try{sessionStorage.setItem("sellpostly-post",JSON.stringify(product));location.href="/#formatter";}catch{setStatus("Could not save. Device storage may be full.");}
  }

  const lines=catalogCartLines(shop.products,cart);
  const count=lines.reduce((sum,line)=>sum+line.quantity,0);
  const total=cartTotal(lines);
  function changeCart(id:string,delta:number){setCart(previous=>({...previous,[id]:Math.max(0,Math.min(99,(previous[id]||0)+delta))}));}
  useEffect(()=>{setCartOpen(false);setCheckout(null);setCodLines(null);},[shop.shopMode]);
  const allCategoryOptions=categoryOptions(shop,true),options=allCategoryOptions.map(c=>c.name);
  const shopperView=shared||preview;
  const publicCategoryOptions=categoryOptions(shop,!shopperView);
  const activeFilter=activeCategory(shop,filter,shopperView);
  useEffect(()=>{if(activeFilter!==filter)setFilter(activeFilter);},[activeFilter,filter]);
  function resolveCategory(value:string){const clean=cleanCategory(value);return options.find(c=>categoryKey(c)===categoryKey(clean)||categoryKey(label(c))===categoryKey(clean))||clean;}
  function addDraftCategory(){const input=document.querySelector<HTMLInputElement>('#shop-product-form input[name="category"]');const name=resolveCategory(input?.value||draftCategory);if(options.some(c=>categoryKey(c)===categoryKey(name))){setStatus('This category already exists.');return;}try{setShop(current=>addCustomCategory(current,name));setDraftCategory(name);if(input)input.value=name;setStatus('Category added.');}catch{setStatus('Enter a category name.');}}
  function readProductVideo(form:HTMLFormElement,data:FormData){
    const value=String(data.get('videoUrl')||'').trim(),video=promoVideo(value);
    if(value&&!video){
      const input=form.elements.namedItem('videoUrl') as HTMLInputElement;
      input.setCustomValidity(t('Use a supported HTTPS video link.'));
      input.reportValidity();
      return undefined;
    }
    return video?.url||'';
  }

  async function saveProduct(product:Product,publish:boolean,previous=editing){
    if(publishing)return;
    const target=shopRef.current;
    setVideoSaveFailed(false);
    const affiliate=target.shopMode==='affiliate';
    const landingChanged=affiliate&&(product.enableLandingPage===true)!==(previous?.enableLandingPage===true);
    const previousVideo=previous&&productVideo(previous)?.url||'';
    const mediaChanged=landingChanged||product.videoUrl!==previousVideo||(!!product.videoUrl&&!previous?.videoUrlSaved);
    let publishFunnel=publish&&landingChanged;
    if(!publish&&((previous&&mediaChanged)||landingChanged)){
      setPublishing(true);
      try{
        const shopId=previous?await catalogShopId(target):undefined;
        let savedOnline=false;
        if(shopId){
          const response=await fetch('/api/shops/products',{
            method:'PATCH',headers:{'Content-Type':'application/json',...shopHeaders(localStorage)},
            body:JSON.stringify({shopId,mode:target.shopMode,productId:product.id,videoUrl:product.videoUrl,enableLandingPage:product.enableLandingPage}),
          });
          if(response.ok){
            const {slug}=await response.json();
            product={...product,videoUrlSaved:true};
            savedOnline=!!(target.customSlug||publishedSlug);
            if(savedOnline&&shopSelection(shopRef.current)===shopSelection(target)){
              setPublishedSlug(slug);
              setStatus(affiliate?'Product video and landing page saved.':'Product video saved.');
            }
          }
          else if(response.status!==404||(await response.json()).error!=='PRODUCT_NOT_FOUND')throw Error('VIDEO_SAVE_FAILED');
        }
        publishFunnel=!savedOnline&&landingChanged&&product.enableLandingPage===true;
      }catch{
        if(previous===editing)setVideoSaveFailed(true);
        else setStatus('Could not save the product video or landing page. Try again.');
        return;
      }
      finally{setPublishing(false);}
    }
    if(shopSelection(shopRef.current)!==shopSelection(target))return;
    const current=shopRef.current;
    const products=previous?current.products.map(item=>item.id===previous.id?product:item):[...current.products,product];
    const next=validateShop({...current,products:publishFunnel?products.map(item=>item.id===product.id?{...item,videoUrlSaved:true}:item):products});
    if(publishFunnel){
      setPublishing(true);
      try{
        const {slug}=await publishShopCatalog(next,localStorage);
        if(shopSelection(shopRef.current)!==shopSelection(target))return;
        setPublishedSlug(slug);
        publishedSnapshot.current=JSON.stringify(next);
        setStatus('Product video and landing page saved.');
      }catch{
        if(previous===editing)setVideoSaveFailed(true);
        else setStatus('Could not save the product video or landing page. Try again.');
        return;
      }finally{setPublishing(false);}
    }
    shopRef.current=next;
    setShop(next);
    if(filter!=='All'&&!products.some(p=>categoryKey(p.category)===categoryKey(filter)))setFilter('All');
    if(previous===editing){setEditing(null);setAdding(false);setPhoto('');}
    if(publish&&!publishFunnel)await publishLive(next);
  }

  const matches=shop.products.filter(p=>(shop.storeMode==='niche'||activeFilter==="All"||categoryKey(p.category)===categoryKey(activeFilter)) && (genderFilter==="all"||p.gender===genderFilter) && (p.name+" "+p.category+" "+p.source).toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  useEffect(()=>setVisible(24),[filter,genderFilter,search]);
  function setPhoto(value:string){setDraftAiImage(false);setPhotoRaw(value);}
  function label(value:string){return categories.includes(value as typeof categories[number])?t(value as Message):value;}
  return <main data-surface={shop.shopTheme} data-accent={shop.shopAccent||'emerald'} className="shop-surface storefront-layout mx-auto max-w-7xl px-5 py-12">{shared&&publicSlug&&loaded&&<StorefrontSeoLocale shop={shop} slug={publicSlug}/>}
<header className="mb-8 flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
<div>{publicSlug&&verifiedStore&&<p className="mb-4 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-800"><span aria-hidden="true">✓</span>{t("Verified Store")}</p>}<ShopLogo logo={shop.logo} name={shop.name} className="mb-4"/><h1 className="text-4xl font-black">{workspace==='settings'?t('Seller Settings'):shop.name==="My Shop"||!shop.name?t("My Shop"):shop.name}</h1><p className="mt-3 whitespace-pre-line text-slate-600">{shop.bio}</p></div>
{shared&&<div role="group" aria-label={t("Language")} className="flex gap-1 rounded-full border border-slate-300 bg-white p-1 text-slate-900">
{(["en","fr","es","ar"] as const).map(value=><button type="button" key={value} lang={value} aria-pressed={language===value} onClick={()=>setLanguage(value)} className={language===value?"rounded-full bg-emerald-700 px-3 py-2 text-sm font-semibold text-white":"rounded-full px-3 py-2 text-sm font-semibold"}>{value.toUpperCase()}</button>)}
</div>}</header>
{shared&&loaded&&<button type="button" className={button+" mb-5"} onClick={()=>void share()}>{t("Share Store")}</button>}
{!shared&&shop.products.some(p=>isAmazonDestination(p.url))&&<aside role="status" className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm">{t(amazonImageNotice)}</aside>}
{!loaded&&<p role="status">{t("Loading storefront…")}</p>}
    {(shared||preview)&&loaded&&shop.shopMode==='affiliate'&&<aside className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5" aria-label={t('Affiliate Disclosure')}><p className="mb-2 text-sm font-bold">{t('Affiliate Disclosure')}</p><p className="text-sm leading-relaxed">{(()=>{const value=shop.affiliateDisclosure||disclosurePresets[0].text;const preset=disclosurePresets.find(p=>[p.text,translations[p.text].fr,translations[p.text].es,translations[p.text].ar].some(candidate=>candidate===value));return preset?t(preset.text):value;})()}</p></aside>}
    {(shared||preview)&&loaded&&<SocialShareBar heading="Share Store" title={shop.name} image={shop.logo} url={publicSlug?productShareUrl(storePath(publicSlug,shop.shopMode)):snapshot?productShareUrl('/shop?'+new URLSearchParams({s:snapshot})):publishedSlug?productShareUrl(storePath(publishedSlug,shop.shopMode)):''}/>}
    {(shared||preview)&&loaded&&<><StorefrontHero shop={shop} products={matches} filtered={activeFilter!=='All'||genderFilter!=='all'||!!search} verified={verifiedStore}/><MainStoreLink shop={shop}/><StorePolicy shop={shop}/></>}
    {workspace==='products'&&<label className="mb-4 block">{t("Search Products")}<input type="search" className={field} value={search} onChange={e=>setSearch(e.target.value)}/></label>}
    {!shared&&<nav className="mb-6 flex flex-wrap gap-3 font-semibold" aria-label={t('Seller Workspace')}><a className="rounded-lg border px-4 py-2" href="/shop">{t('Products & Preview')}</a><a className="rounded-lg border px-4 py-2" href="/settings">{t('Store & Payment Settings →')}</a>{workspace==='products'&&<a className="rounded-lg border px-4 py-2" href="/settings#store-currency">{t('Store Currency')}</a>}<a className="rounded-lg border px-4 py-2" href="/studio">{t('Creator Studio')}</a></nav>}{!shared&&workspace==='settings'&&<section className="mb-6 rounded-xl border bg-white p-5"><h2 className="text-2xl font-bold">{t('Seller Settings')}</h2><p className="mt-3">{t(tier==='pro'?'Pro Plan':'Free Plan')}</p><a className="mt-3 inline-block underline" href="/shop?upgrade=pro">{t('Activate Pro License')}</a></section>}
    {!shared&&loaded&&workspace==='products'&&<PublishControls state={syncState} busy={publishing} onDraft={saveDraft} onPublish={()=>void publishLive()}/>}
    {!shared&&workspace==='products'&&<div className="mb-6 flex flex-wrap gap-3">
      {!shared && <><button aria-pressed={!preview} className={button} onClick={()=>setPreview(false)}>{t("Builder")}</button><button aria-pressed={preview} className={button} onClick={()=>{setPreview(true);setAdding(false);}}>{t("Storefront Preview")}</button></>}
      <button className={button} disabled={!loaded} onClick={()=>void share()}>{t("Share Store")}</button>
    </div>}
    {shared&&shop.shopMode==='personal'&&<StorefrontVisit slug={publicSlug}/>}
    {!shared&&loaded&&<MultiShopSwitcher shops={shops} active={shop} tier={tier} onSelect={activateShop} onCreate={createNiche}/> }
    {!shared&&workspace==='products'&&loaded&&<section className="shop-logo-card mt-6 mb-6 rounded-2xl border border-white/10 bg-slate-900/90 p-5 text-white"><ShopLogoEditor value={shop.logo||''} name={shop.name} disabled={publishing} onChange={logo=>setShop(current=>({...current,logo}))} onSave={logo=>void saveCatalogLogo(logo)}/></section>}
    {!shared&&workspace==='products'&&loaded&&shop.storeMode!=='niche'&&<div className="mb-6 flex flex-wrap gap-3" aria-label={t('Preview Template')}>{(['affiliate','personal'] as const).map(mode=><button type="button" key={mode} aria-pressed={shop.shopMode===mode} className={shop.shopMode===mode?button:'rounded-lg border px-4 py-2'} onClick={()=>{try{activateShop(primaryShop(mode));setPreview(true);setAdding(false);setFilter('All');setGenderFilter('all');}catch{setStatus('Could not save. Device storage may be full.');}}}>{t(mode==='affiliate'?'Affiliate Deals Shop':'Personal Seller Shop')}</button>)}</div>}
    {!shared&&workspace==='products'&&loaded&&shop.storeMode!=='niche'&&<section className="mb-6 grid gap-4 md:grid-cols-2">{(['affiliate','personal'] as const).map(mode=><article key={mode} className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-xl font-bold">{t(mode==='affiliate'?'Affiliate Store Link':'Personal Store Link')}</h2><p className="my-3 text-sm text-slate-600">{t(mode==='affiliate'?'External deals only. No cart or escrow.':'Your products, cart and enabled checkout methods.')}</p><input aria-label={t(mode==='affiliate'?'Affiliate Store Link':'Personal Store Link')} readOnly dir="ltr" className={field} value={publishedSlug?productShareUrl(storePath(publishedSlug,mode)):t('Publish to create this link')}/><div className="mt-3 flex gap-3"><button disabled={publishing} type="button" className={button} onClick={()=>shareMode(mode,true)}>{t('Copy Link')}</button><button disabled={publishing} type="button" className="rounded-lg border px-4 py-2" onClick={()=>shareMode(mode)}>{t('Social Share')}</button></div></article>)}</section>}
    {!shared&&workspace==='products'&&loaded&&shop.storeMode==='niche'&&<section className="mb-6 rounded-2xl border bg-white p-5"><h2 className="font-bold">{shop.name}</h2><input aria-label={t('Copy Link')} readOnly dir="ltr" className={field} value={shop.customSlug?productShareUrl(storePath(shop.customSlug,shop.shopMode)):''}/><button type="button" className={button+" mt-3"} onClick={()=>void share()}>{t('Social Share')}</button></section>}
    {!shared&&workspace==='products'&&<p className="mb-4 text-sm text-slate-600">{t("Publish your latest changes to update your public storefront.")}</p>}
    {workspace==='settings'&&!shared&&loaded && <section className="mb-8 grid gap-4 rounded-xl border bg-slate-50 p-5 sm:grid-cols-3">
      <fieldset disabled={shop.storeMode==='niche'} className="sm:col-span-3"><legend className="mb-2 font-semibold">{t("Shop Type")}</legend><div className="flex flex-wrap gap-3">{(["affiliate","personal"] as const).map(mode=><button type="button" key={mode} aria-pressed={shop.shopMode===mode} className={shop.shopMode===mode?button:"rounded-lg border px-4 py-2"} onClick={()=>{try{setShop(switchCatalog(shop,mode,localStorage));setAdding(false);setEditing(null);setFilter("All");setGenderFilter("all");}catch{setStatus("Could not save. Device storage may be full.");}}}>{t(mode==="affiliate"?"Affiliate Storefront":"Personal Seller Store")}</button>)}</div><p className="mt-2 text-sm text-slate-600">{t("Each shop type has its own catalog. Switching types never moves products.")}</p></fieldset>
      {shop.shopMode==='affiliate'&&<fieldset className="sm:col-span-3"><legend className="mb-3 font-semibold">{t('Affiliate Disclosure')}</legend><div className="mb-3 flex flex-wrap gap-2">{disclosurePresets.map(preset=><button type="button" key={preset.label} className="rounded-full border border-emerald-700 px-4 py-2 text-sm font-semibold" onClick={()=>setShop({...shop,affiliateDisclosure:t(preset.text)})}>{t(preset.label)}</button>)}</div><label className="block">{t('Editable Affiliate Disclosure')}<textarea className={field} rows={4} maxLength={500} value={shop.affiliateDisclosure||''} placeholder={t(disclosurePresets[0].text)} onChange={e=>setShop({...shop,affiliateDisclosure:e.target.value})}/></label><button type="button" className={button+' mt-3'} disabled={publishing} onClick={()=>shareMode('affiliate')}>{t('Save Disclosure')}</button></fieldset>}
      <div className="sm:col-span-3"><ShopLogoEditor value={shop.logo||''} name={shop.name} disabled={publishing} onChange={logo=>setShop(current=>({...current,logo}))} onSave={logo=>void saveCatalogLogo(logo)}/></div>
      {shop.shopMode==="personal"&&<><div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4"><p className="font-semibold">{t("Admin-assigned escrow hold")}: {assignedHold} {t("days")}</p><p className="mt-2 text-sm">{t("Only the Admin can change this period. Changes apply to new orders; existing orders keep their original hold.")}</p>{!policyLoaded&&<p className="mt-2 text-xs">{t("Default hold shown until admin settings load.")}</p>}</div>
      <p className="text-sm">{t("Payments are verified and releases are recorded by the Admin. Transfers are handled separately.")}</p>
      {!escrowReady&&<p className="text-sm sm:col-span-3" role="status">{t("Escrow checkout is unavailable. The platform escrow wallet has not been configured.")}</p>}</>}
      {shop.shopMode==='personal'&&<fieldset className="rounded-xl border bg-white p-5 sm:col-span-3"><legend className="font-bold">{t('Refund & Delivery Policy')}</legend><label className="block">{t('Refund Policy (Required)')}<select required className={field} value={shop.refundPolicy||''} onChange={e=>setShop({...shop,refundPolicy:e.target.value as Shop['refundPolicy']})}><option value="">{t('Select a refund policy')}</option>{refundPolicies.map(policy=><option key={policy} value={policy}>{t(refundPolicyLabels[policy])}</option>)}</select></label><label className="mt-4 block">{t('Delivery Timeframe (Required)')}<textarea required maxLength={300} rows={2} className={field} value={shop.deliveryTimeframe||''} onChange={e=>setShop({...shop,deliveryTimeframe:e.target.value})}/></label><p className="mt-3 text-sm text-slate-600">{t('Include dispatch or digital delivery timing. Save Payment Settings to publish this policy.')}</p></fieldset>}
      {shop.shopMode==='personal'&&<PaymentSettingsEditor shop={shop} onChange={setShop} saving={publishing} message={paymentMessage} onSave={()=>void savePayments()}/>}

      {shop.shopMode==='personal'&&<label>{t('Seller USDC Wallet Address (Polygon)')}<input dir="ltr" className={field} maxLength={42} placeholder="0x..." value={shop.cryptoWallet||''} onChange={e=>setShop({...shop,cryptoWallet:e.target.value.trim()})}/></label>}
      <fieldset className="grid gap-4 rounded-xl border p-4 sm:col-span-3 sm:grid-cols-2"><legend className="font-bold">{t('Template Design')}</legend><label>{t('Hero Headline')}<input className={field} maxLength={140} value={shop.heroTitle||''} onChange={e=>setShop({...shop,heroTitle:e.target.value})}/></label><label>{t('Hero Subtitle')}<input className={field} maxLength={400} value={shop.heroSubtitle||''} onChange={e=>setShop({...shop,heroSubtitle:e.target.value})}/></label><label>{t('Hero Image URL')}<input type="url" className={field} value={shop.heroImage||''} onChange={e=>setShop({...shop,heroImage:e.target.value})}/></label><label>{t('Store Accent Palette')}<select className={field} value={shop.shopAccent||'emerald'} onChange={e=>setShop({...shop,shopAccent:e.target.value as typeof shopAccents[number]})}>{shopAccents.map((value,i)=><option key={value} value={value}>{t(shopAccentNames[i])}</option>)}</select></label><p className="text-sm text-slate-600 sm:col-span-2">{t('Design changes apply only to this storefront template.')}</p></fieldset>
      <label>{t("Shop Background Color")}<select className={field} value={shop.shopTheme} onChange={e=>setShop({...shop,shopTheme:e.target.value as Surface})}>{surfaces.map((surface,index)=><option key={surface} value={surface}>{t(surfaceNames[index])}</option>)}</select></label>
      <label>{t("Seller Email")}<input type="email" className={field} maxLength={254} value={shop.sellerEmail||''} onChange={e=>setShop({...shop,sellerEmail:e.target.value})}/></label><label>{t("Custom URL Slug")}<input dir="ltr" className={field} maxLength={64} value={shop.customSlug||''} onChange={e=>setShop({...shop,customSlug:e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,'')})}/></label><label>{t("Shop Name")}<input className={field} maxLength={100} value={shop.name} onChange={e=>setShop({...shop,name:e.target.value})}/></label>
      {shop.storeMode==='niche'&&<fieldset className="rounded-xl border bg-white p-4 sm:col-span-3"><label className="flex cursor-pointer items-center gap-3 font-semibold"><input type="checkbox" disabled={publishing} checked={shop.showMainStoreLink!==false} onChange={e=>{setShop({...shop,showMainStoreLink:e.target.checked});setStatus('');}}/>{t('Show link to my main store')}</label><p className="mt-2 text-sm text-slate-600">{t(shop.mainStoreSlug?'Visitors can browse all categories in your matching primary store.':'The link appears after your matching primary store is published.')}</p><button type="button" aria-busy={publishing} disabled={publishing} className={button+" mt-4"} onClick={()=>void saveStoreSettings()}>{status==='Store settings saved.'&&!publishing&&<span aria-hidden="true">✓ </span>}{t(publishing?'Saving…':'Save Store Settings')}</button></fieldset>}
      {shop.storeMode==='niche'&&<label>{t('Niche Name')}<input className={field} value={shop.nicheName||''} maxLength={100} onChange={e=>setShop({...shop,nicheName:e.target.value})}/></label>}
      <label id="store-currency">{t('Store Currency')}<select className={field} value={shop.currency||''} onChange={e=>setShop(current=>validateShop({...current,currency:storeCurrency(e.target.value)}))}><option value="">{t('Use product currencies')}</option>{storeCurrencies.map(currency=><option key={currency}>{currency}</option>)}</select><span className="mt-1 block text-xs">{t('Changing the currency keeps the numeric prices. Review prices before publishing.')}</span></label>
      <label>{t("Bio")}<input className={field} maxLength={500} value={shop.bio} onChange={e=>setShop({...shop,bio:e.target.value})}/></label><div className="sm:col-span-3"><CopyAssistant goal="bio" getInput={()=>({title:shop.name||shop.nicheName||'',description:shop.bio,destination:shop.shopMode})} onGenerated={copy=>setShop(current=>({...current,bio:copy.bio}))}/></div>
      <label>{t("WhatsApp Order Number")}<input className={field} dir="ltr" placeholder="+1 555 123 4567" value={shop.phone} onChange={e=>setShop({...shop,phone:e.target.value})}/></label>
      {!shop.phone.replace(/\D/g,"")&&<p className="text-sm sm:col-span-3">{t("Add your WhatsApp number in Shop Settings above to enable WhatsApp checkout.")}</p>}
<button type="button" className={button} disabled={publishing} onClick={()=>void saveStoreSettings()}>{t(publishing?'Saving.':'Save Store Settings')}</button>
    </section>}
    {workspace==='settings'&&!shared&&loaded&&<DeleteShopDialog key={shop.shopId||shop.shopMode} shop={shop} onDelete={deleteActiveNiche} disabled={publishing}/>}
    {workspace==='products'&&!preview&&!shared&&loaded&&<button className={button+' mb-6'} onClick={()=>{setVideoSaveFailed(false);setEditing(null);setPhoto('');setAdding(!adding);}}>{t('Add Product')}</button>}
    {workspace==='products'&&!shared&&loaded&&<>
      {createdImport&&<p role="status" className="mb-3 text-sm text-emerald-800">{catalogMessage(language,'done',{count:createdImport.importedCount,skipped:createdImport.skippedCount})}</p>}
      <button type="button" disabled={publishing} className="mb-4 rounded-xl border border-emerald-700 px-4 py-2 font-semibold text-emerald-800 disabled:opacity-50" onClick={()=>{setImportOpen(true);importDialog.current?.showModal();}}>{catalogMessage(language,'open')}</button>
      <dialog ref={importDialog} aria-labelledby="external-catalog-title" onCancel={e=>{if(importBusy)e.preventDefault();}} onClose={()=>setImportOpen(false)} className="m-auto max-h-[90vh] w-[min(94vw,42rem)] overflow-y-auto rounded-2xl border bg-white p-6 text-slate-900 backdrop:bg-black/50">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id="external-catalog-title" className="text-xl font-bold">{catalogMessage(language,'open')}</h2>
          <button type="button" disabled={importBusy} onClick={()=>importDialog.current?.close()}>{t('Close')}</button>
        </div>
        {importOpen&&<ExternalCatalogImport onImport={importCatalog} onBusyChange={setImportBusy}/>}
      </dialog>
    </>}
    {workspace==='products'&&!shared&&!preview&&loaded&&<CategoryManager shop={shop} onChange={setShop}/>}
    {inventoryError&&!shared&&<p role="alert" className="mb-4 rounded-lg border p-3 text-red-700">{inventoryMessage(language,inventoryError)} {inventoryError==='conflict'&&<button type="button" className="underline" onClick={()=>void reloadInventory()}>{inventoryMessage(language,'reload')}</button>}</p>}
    {workspace==='products'&&adding&&!preview&&!shared && <ProductEditorShell editing={!!editing} onClose={()=>{setEditing(null);setAdding(false);}}> <form key={editing?.id || "new"} id="shop-product-form" className="mb-8 grid gap-4 rounded-xl border p-5 sm:grid-cols-2" onSubmit={e=>{
      e.preventDefault();const form=e.currentTarget,data=new FormData(form,(e.nativeEvent as SubmitEvent).submitter);
      const get=(key:string)=>String(data.get(key)||"").trim();


      const videoUrl=readProductVideo(form,data);
      if(videoUrl===undefined)return;
      const matrix=normalizeVariants(variants);
      if(shop.shopMode==='personal'&&matrix.length!==variants.length){setInventoryError('invalid');return;}
      setInventoryError(undefined);
      const stock=matrix.length?matrix.reduce((sum,row)=>sum+row.stockCount,0):get('stock')===''?undefined:Number(get('stock'));
      const changed=stock!==editing?.stock||JSON.stringify(matrix)!==JSON.stringify(editing?.variants||[]);
      const inventoryEdit=shop.shopMode==='personal'&&changed?{
        id:crypto.randomUUID(),reason:get('inventoryReason')==='restock'?'restock' as const:'adjustment' as const,note:get('inventoryNote'),
      }:editing?.inventoryEdit;
      const product:Product={rating:Number(get('rating'))||undefined,customerReviews:get('customerReviews').split(/\n/),videoUrl,videoUrlSaved:editing?.videoUrlSaved||(data.has('publishProduct')&&!!editing&&!!productVideo(editing)),enableLandingPage:shop.shopMode==='personal'||data.has('enableLandingPage'),variants:matrix.length?matrix:undefined,inventoryEdit,inventoryVersion:editing?.inventoryVersion,importSourceUrl:editing?.importSourceUrl,variantOptions:editing?.variantOptions,createdAt:editing?.createdAt||new Date().toISOString(),aiGeneratedImage:draftAiImage,aiImagePrompt:draftAiPrompt,promoCaption:get("promoCaption"),keyHighlights:get("keyHighlights").split(/\n/).map(v=>v.trim()).filter(Boolean).slice(0,3),isDigital:draftDigital,digitalDeliveryNote:get("digitalDeliveryNote"),digitalDownloadUrl:get("digitalDownloadUrl"),promo_video_url:videoUrl,amazonImageBlocked:shop.shopMode==='affiliate'&&draftAmazonBlocked,stockPhoto:draftStock,unbrandedQuery:unbrandedQuery(get("name"),get("category"),get("gender")),photoResolvedFor:draftStock?unbrandedQuery(get("name"),get("category"),get("gender")):undefined,editorialCover:undefined,identityOverride,stock,catalogMode:shop.shopMode,id:editing?.id || crypto.randomUUID(),name:get("name"),price:get("price"),compareAtPrice:get("compareAtPrice"),dealTag:get("dealTag").slice(0,80),badge:get("badge") as DealBadge,category:resolveCategory(get("category"))||"Top Deals",gender:normalizeGender(get("gender")),image:shop.shopMode==='affiliate'?affiliateImage(photo||safeImage(get("image")),get("category"),identityOverride||get("name"),editorCover,get('gender'),get('url'),draftAmazonBlocked):photo||safeImage(get("image")),url:safeUrl(get("url")),source:get("source"),images:get("images").split(/\n/).filter(value=>value.trim()).map(value=>shop.shopMode==='affiliate'?affiliateImage(safeImage(value),get("category"),identityOverride||get("name"),undefined,get("gender"),get("url")):safeImage(value)).filter(Boolean).slice(0,editing?.importSourceUrl!==undefined||editing?.variantOptions!==undefined?catalogImageLimit:8),description:get("description").slice(0,4000)};
      if(shop.shopMode==='affiliate'&&(isAmazonCdnImage(get("image"))||get("images").split(/\n/).some(isAmazonCdnImage)))setStatus(amazonImageNotice);
      void saveProduct(product,data.has('publishProduct'));
    }}>
      <ProductMediaFields product={editing||undefined} affiliate={shop.shopMode==='affiliate'}/>
      {shop.storeMode==='niche'&&<input type="hidden" name="category" value={shop.nicheName||"Other"}/>}
      {(["Product Name","Price","Category","Image URL","Affiliate / Checkout URL"] as const).map((text,i)=>shop.storeMode==='niche'&&i===2?null:<Fragment key={text}><label>{t(text)}<input className={field} defaultValue={editing ? String(editing[["name","price","category","image","url"][i] as keyof Product]||"") : ""} name={["name","price","category","image","url"][i]} type={i===4?"url":"text"} onChange={e=>{if(i===4)setDraftUrl(e.target.value);if(i===0)setDraftTitle(e.target.value);if(i===2){setDraftCategory(e.target.value);if(e.target.value==='Digital Product')setDraftDigital(true);}}} onBlur={event=>{if(i===3){setDraftAiImage(false);setPhoto(safeImage(event.target.value));setEditorCover(undefined);setDraftStock(undefined);setDraftAmazonBlocked(false);}}} required={i===0||(i===4&&shop.shopMode==="affiliate")} maxLength={i===0?120:i===3?20000:2048} list={i===2?"shop-categories":undefined}/>{i===2&&<button type="button" className="mt-2 rounded-lg border px-3 py-1 text-xs font-semibold" onClick={addDraftCategory}>{t("Add Category")}</button>}</label>{i===0&&<div className="sm:col-span-2"><CopyAssistant getInput={productCopyInput} onGenerated={applyProductCopy}/></div>}{i===1&&<><label>{t("Original Price (Optional)")}<input className={field} name="compareAtPrice" placeholder="145 MAD" maxLength={50} defaultValue={editing?.compareAtPrice||""}/></label><label>{t("Deal / Rating Badge (Optional)")}<input className={field} name="dealTag" maxLength={80} defaultValue={editing?.dealTag||""} placeholder={t("Flash Deal • 4.6★ or 9.4K+ Sold")}/></label></>}</Fragment>)}
      {isAmazonDestination(draftUrl)&&<p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm sm:col-span-2">{t(amazonImageNotice)}</p>}
      <datalist id="shop-categories">{options.filter(c=>c!=="All").map(c=><option key={c} value={c}>{label(c)}</option>)}</datalist>
      <label>{t("Gender / Audience")}<select className={field} name="gender" onChange={e=>setDraftGender(normalizeGender(e.target.value))} defaultValue={editing?.gender || "unisex"}><option value="unisex">{t("All / Unisex")}</option><option value="men">{t("Men")}</option><option value="women">{t("Women")}</option><option value="kids">{t("Kids")}</option></select></label>
      {shop.shopMode==='personal'&&variants.length>0
       ? <label>{inventoryMessage(language,'stock')}<output className={field}>{new Intl.NumberFormat(language).format(variants.reduce((sum,row)=>sum+row.stockCount,0))}</output></label>
       : <label>{t('Stock (Optional)')}<input type="number" name="stock" className={field} min={0} max={1000000} defaultValue={editing?.variants?.length?'':editing?.stock??''}/></label>}
      {shop.shopMode==='personal'&&<div className="space-y-3 sm:col-span-2"><VariantEditor rows={variants} onChange={setVariants}/>
        <label className="block">{inventoryMessage(language,'reason')}<select name="inventoryReason" className={field}>
          <option value="adjustment">{inventoryMessage(language,'adjustment')}</option><option value="restock">{inventoryMessage(language,'restock')}</option>
        </select></label>
        <label className="block">{inventoryMessage(language,'note')}<input name="inventoryNote" maxLength={500} className={field}/></label>
      </div>}
      <label>{t("Deal Badge")}<select className={field} name="badge" defaultValue={editing?.badge||"none"}>{dealBadges.map(badge=><option key={badge} value={badge}>{t(badge==="none"?"None":badge==="hot"?"Hot":badge==="sale"?"Sale":badge==="limited"?"Limited":"New")}</option>)}</select></label>
      <label>{t('Customer rating (1–5)')}<input className={field} type="number" name="rating" min={1} max={5} step={0.1} defaultValue={editing?.rating}/></label>
      <label className="sm:col-span-2">{t('Customer reviews (one genuine review per line)')}<textarea className={field} name="customerReviews" rows={3} maxLength={2000} defaultValue={editing?.customerReviews?.join('\n')}/></label>
      {shop.shopMode==='personal'&&<fieldset className="rounded-xl border p-4 sm:col-span-2"><label className="flex items-center gap-3 font-semibold"><input type="checkbox" checked={draftDigital} onChange={e=>setDraftDigital(e.target.checked)}/>{t('Digital Product')}</label><p className="my-3 text-sm text-slate-600">{t('Digital items need no shipping address. Access is released after payment verification or seller confirmation.')}</p>{draftDigital&&<><label className="block">{t('Post-payment Delivery Note')}<textarea name="digitalDeliveryNote" className={field} maxLength={2000} defaultValue={editing?.digitalDeliveryNote||''}/></label><label className="mt-4 block">{t('Private Download Link')}<input type="url" name="digitalDownloadUrl" pattern="https://.*" className={field} maxLength={2048} defaultValue={editing?.digitalDownloadUrl||''}/></label><p className="mt-3 text-xs text-slate-600">{t('Saved privately. Never put download secrets in the public product description.')}</p></>}</fieldset>}
      <label className="sm:col-span-2">{t("3 Key Highlights")}<textarea name="keyHighlights" className={field} rows={3} defaultValue={(editing?.keyHighlights||[]).join("\n")}/></label><label className="sm:col-span-2">{t("Social Promo Caption")}<textarea name="promoCaption" className={field} rows={3} maxLength={2000} defaultValue={editing?.promoCaption||""}/></label>
      <label className="sm:col-span-2">{t("Product Description")}<textarea className={field} name="description" rows={3} maxLength={4000} defaultValue={editing?.description||""}/></label>
      <label className="sm:col-span-2">{t("Additional Product Photos")}<textarea className={field} name="images" rows={3} maxLength={16000} defaultValue={(editing?.images||[]).join("\n")}/><span className="text-xs">{t("One image URL per line (up to 8).")}</span></label>
      <label>{t("Source Badge")}<select className={field} name="source" defaultValue={editing?.source || "Other"}>{["Amazon","Temu","AliExpress","Shopify","WhatsApp Direct","Other"].map(c=><option key={c} value={c}>{c==="Other"?t("Other"):c}</option>)}</select></label>
      <label className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white focus-within:ring-2 focus-within:ring-emerald-300">{t(shop.shopMode==='affiliate'?'Upload Custom Photo':'Upload Product Photo')}<input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{
        const file=e.target.files?.[0];if(!file)return;
        if(file.size>5000000){setStatus("Photo must be under 5 MB.");return;}
        const reader=new FileReader();reader.onload=()=>{const img=new Image();img.onload=()=>{const c=document.createElement("canvas");const scale=Math.min(1,600/Math.max(img.width,img.height));c.width=img.width*scale;c.height=img.height*scale;c.getContext("2d")!.drawImage(img,0,0,c.width,c.height);setPhoto(c.toDataURL("image/jpeg",0.7));setEditorCover(undefined);setDraftStock(undefined);};img.src=String(reader.result);};reader.readAsDataURL(file);
      }}/></label>
      {shop.shopMode==='affiliate'&&<AffiliateImageEditor autoMatch={amazonAffiliateProduct({url:draftUrl,image:photo||editing?.image,amazonImageBlocked:draftAmazonBlocked})} title={draftTitle} category={draftCategory} gender={draftGender} override={identityOverride} onOverride={setIdentityOverride} selected={editorCover} stockPhoto={draftStock} onPhoto={value=>{setDraftAiImage(false);setDraftStock(value);setPhoto(value.url);const input=document.querySelector<HTMLInputElement>('#shop-product-form input[name="image"]');if(input)input.value=value.url;}} customImage={photo||editing?.image||''} onSelect={niche=>{setEditorCover(niche);const value=studioCover(niche||extractProductIdentity(identityOverride||draftTitle,draftCategory).visualNiche);setPhoto(value);const field=document.querySelector<HTMLInputElement>('#shop-product-form input[name="image"]');if(field)field.value=value;}}/>}
      {videoSaveFailed&&<p role="alert" className="text-sm text-red-700 sm:col-span-2">{t(shop.shopMode==='affiliate'?'Could not save the product video or landing page. Try again.':'Could not save the product video. Try again.')}</p>}
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button type="submit" disabled={publishing} className={button}>{t('Save Product')}</button>
        <button type="submit" disabled={publishing} name="publishProduct" value="true" className="rounded-lg border px-4 py-2 font-semibold">{t('Save and Publish Catalog')}</button>
      </div>
    </form></ProductEditorShell>}
{workspace==='products'&&<>
    
    {!shared&&<p className="mb-4 text-sm text-slate-600">{t("Sample products are demonstrations. Replace their details and links before sharing.")}</p>}
    <div hidden={shop.storeMode==='niche'} style={shop.storeMode==='niche'?{display:'none'}:undefined} className="mb-6 flex flex-wrap gap-2" role="group" aria-label={t("Category")}>{publicCategoryOptions.map(({name:c,count})=><button type="button" className={activeFilter===c?button:"rounded-lg border px-4 py-2"} key={c} onClick={()=>setFilter(c)} aria-pressed={activeFilter===c}>{label(c)}{count>0||!shopperView?" ("+count+")":""}</button>)}</div>
    <div role="group" aria-label={t("Gender / Audience")} className="mb-6 flex flex-wrap gap-2">
      {(["all","men","women","unisex","kids"] as const).map(value=><button type="button" key={value} aria-pressed={genderFilter===value} onClick={()=>setGenderFilter(value)} className={genderFilter===value?button:"rounded-lg border px-4 py-2"}>{t(value==="all"?"All":value==="men"?"Men":value==="women"?"Women":value==="kids"?"Kids":"Unisex")}</button>)}
    </div>
    {(shared||preview)?<><div id="store-collection" className="store-collection-heading"><h2>{t(shop.shopMode==='affiliate'?'The Curated Edit':'The Signature Collection')}</h2><span className="text-sm text-slate-600">{matches.length} {t('pieces to explore')}</span></div><StorefrontProducts onShare={p=>void share(p)} shop={shop} products={matches.slice(0,visible)} slug={publicSlug} snapshot={snapshot} onAdd={(p,q)=>{changeCart(p.id,q);if(p.variants?.length)setCartOpen(true);}} onPay={(p,q)=>setCheckout(productCheckout(p,q))} onCod={(p,q)=>setCodLines([{product:p,quantity:q}])}/></>: (<>
    {shop.products.length>0&&<div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border bg-white p-4">
      <label className="flex items-center gap-2"><input type="checkbox" disabled={publishing} checked={selectedIds.length===shop.products.length} onChange={event=>setSelectedProducts(event.target.checked?shop.products.map(p=>p.id):[])}/>{t('Select All')}</label>
      <button type="button" className="rounded-lg border px-3 py-2 disabled:opacity-50" disabled={publishing||!selectedIds.length} onClick={()=>confirmRemoval('selected')}>{t('Delete Selected')} ({selectedIds.length})</button>
      <button type="button" className="rounded-lg border px-3 py-2 text-red-700" disabled={publishing} onClick={()=>confirmRemoval('all')}>{t('Remove All Products')}</button>
    </div>}
    <dialog ref={bulkDialog} aria-labelledby="bulk-delete-title" onCancel={event=>{if(publishing)event.preventDefault();}} className="m-auto max-w-sm rounded-2xl border bg-white p-6 text-slate-900 backdrop:bg-black/60">
      <h2 id="bulk-delete-title" className="text-xl font-bold">{t(bulkAction==='all'?'Remove All Products':'Delete Selected')}</h2>
      <p className="my-4">{t(bulkAction==='all'?'Permanently remove every product in this catalog?':'Permanently remove the selected products?')} ({bulkAction==='all'?shop.products.length:selectedIds.length})</p>
      <div className="flex flex-wrap gap-3"><button type="button" disabled={publishing} className="rounded-lg border px-4 py-2" onClick={()=>bulkDialog.current?.close()}>{t('Close')}</button><button type="button" disabled={publishing} className="rounded-lg bg-red-700 px-4 py-2 text-white" onClick={()=>void removeProducts()}>{t(publishing?'Saving…':'Confirm removal')}</button></div>
    </dialog>
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{matches.slice(0,visible).map(p=><article key={p.id} data-clickable={landingEnabled(shop.shopMode,p)?'true':undefined} onClick={e=>{if(landingEnabled(shop.shopMode,p)&&!(e.target as HTMLElement).closest("a,button,input,textarea,select,label,form"))location.href=productDestination(p,shop.shopMode,publicSlug||(shop.shopMode==='affiliate'||p.importSourceUrl!==undefined?publishedSlug:undefined),snapshot);}} className="overflow-hidden rounded-xl border border-slate-200 bg-white p-4">
      <div className={(shop.shopMode==="personal"?"cursor-pointer ":"")+"product-image-frame product-card-image aspect-[3/4] w-full bg-slate-200 flex items-center justify-center overflow-hidden rounded-xl"}>{p.image&&<img src={p.image} alt={p.name} className="h-full w-full object-cover object-top" onError={e=>{e.currentTarget.style.display="none";}}/>}</div>
      <label className="my-2 flex items-center gap-2"><input type="checkbox" disabled={publishing} checked={selectedProducts.includes(p.id)} onChange={event=>setSelectedProducts(ids=>event.target.checked?[...ids,p.id]:ids.filter(id=>id!==p.id))}/>{t('Select Product')}<span className="sr-only"> {p.name}</span></label>
      <p className="mt-3 text-xs text-emerald-800">{p.source}</p><h2 className="text-xl font-bold">{landingEnabled(shop.shopMode,p)?<a href={productDestination(p,shop.shopMode,publicSlug||(shop.shopMode==='affiliate'||p.importSourceUrl!==undefined?publishedSlug:undefined),snapshot)} className="hover:underline">{p.id.startsWith("sample-")?t(p.name as Message):p.name}</a>:p.id.startsWith("sample-")?t(p.name as Message):p.name}</h2><ProductPrice product={p} mode={shop.shopMode}/>{p.badge&&p.badge!=="none"&&<span className="mb-2 inline-block rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold">{t(p.badge==="hot"?"Hot":p.badge==="sale"?"Sale":p.badge==="limited"?"Limited":"New")}</span>}{p.gender!=="unisex"&&<span className="mb-2 inline-block rounded-full bg-slate-50 px-3 py-1 text-xs">{t(p.gender==="men"?"Men":p.gender==="kids"?"Kids":"Women")}</span>}
      {p.description&&<p dir="auto" className="my-3 line-clamp-3 whitespace-pre-line text-sm text-slate-600">{p.description}</p>}
      {shop.shopMode==="affiliate"&&shop.affiliateDisclosure&&<p className="my-2 text-xs text-slate-600">{shop.affiliateDisclosure}</p>}
      {shop.shopMode==='affiliate'&&<form className="my-3 space-y-3 border-y py-3" key={JSON.stringify([p.videoUrl,p.enableLandingPage])} onSubmit={event=>{
        event.preventDefault();
        const form=event.currentTarget,data=new FormData(form),videoUrl=readProductVideo(form,data);
        if(videoUrl===undefined)return;
        void saveProduct({...p,videoUrl,promo_video_url:videoUrl,enableLandingPage:data.has('enableLandingPage')},false,p);
      }}>
        <ProductMediaFields product={p} affiliate/>
        <button type="submit" disabled={publishing} className="rounded-lg border px-3 py-2 text-sm font-semibold">{t('Save Video & Landing Page')}</button>
      </form>}
      <div className="flex flex-wrap gap-2 text-sm">{!shared&&<button type="button" className="rounded-lg border px-3 py-2" onClick={()=>editInStudio(p)}>{t('Edit in Creator Studio')}</button>}
        {landingEnabled(shop.shopMode,p)&&<a className="rounded-lg border px-3 py-2" href={productDestination(p,shop.shopMode,publicSlug||(shop.shopMode==='affiliate'||p.importSourceUrl!==undefined?publishedSlug:undefined),snapshot)}>{t("View Product")}</a>}
        <button type="button" className="rounded-lg border px-3 py-2" onClick={()=>void share(p)}>{t('Share Product')}</button>
        {landingEnabled(shop.shopMode,p)&&<button type="button" disabled={publishing} className={shop.shopMode==='affiliate'?button:'rounded-lg border px-3 py-2'} onClick={()=>void copyFunnelLink(p)}>{t('Copy Funnel Link')}</button>}
        {shop.shopMode==="personal"&&<button type="button" className={button} onClick={()=>{changeCart(p.id,1);if(p.variants?.length)setCartOpen(true);}}>{t("Add to Cart")}</button>}
        {shop.shopMode==="personal"&&shop.escrowEnabled!==false&&<button type="button" className={button} onClick={()=>setCheckout({product:p,details:""})}>{t("Pay with USDC / USDT")}</button>}
        {shop.shopMode==="affiliate"&&p.url&&<a className={button} href={safeUrl(p.url)} target="_blank" rel="noopener noreferrer sponsored">{t("View Deal / Buy Now")}</a>}
        {shop.shopMode==="personal"&&shop.codEnabled!==false&&<button type="button" className="rounded-lg border px-3 py-2" onClick={()=>setCodLines([{product:p,quantity:1}])}>{t("Cash on Delivery (COD)")}</button>}
        {shop.shopMode==="personal"&&shop.phone.replace(/\D/g,"")&&<a className="rounded-lg border px-3 py-2" href={"https://wa.me/"+shop.phone.replace(/\D/g,"")+"?text="+encodeURIComponent(t("I would like to order")+" "+p.name+" "+p.price)} target="_blank" rel="noopener noreferrer">{t("Order via WhatsApp")}</a>}
        {!shared&&<button className="rounded-lg border px-3 py-2" onClick={()=>createPost(p)}>{t("Create Social Post")}</button>}
        {!shared&&!preview&&<button className="rounded-lg border px-3 py-2" onClick={()=>{setVideoSaveFailed(false);setEditing(p);setPhoto("");setImageNotice(isAmazonCdnImage(p.image)||p.images?.some(isAmazonCdnImage)||false);setAdding(true);}}>{t("Edit Product")}</button>}
        {!shared&&!preview&&<button type="button" disabled={publishing} className="rounded-lg border px-3 py-2" onClick={()=>{setSelectedProducts([p.id]);confirmRemoval('selected');}}>{t("Remove")}</button>}
      </div>
    </article>)}</div>
</>)}
    {matches.length===0&&loaded&&<p>{t("No products found.")}</p>}
    {matches.length>visible&&<button type="button" className={button+" mt-6"} onClick={()=>setVisible(count=>count+24)}>{t("Load More")}</button>}
    {shop.shopMode==="personal"&&<button type="button" onClick={()=>setCartOpen(true)} className="fixed bottom-5 end-5 z-30 rounded-full bg-emerald-700 px-5 py-3 font-bold text-white shadow-lg">{t("Shopping Bag")} ({count}) · {total?(total.currency==="USD"?"$":"")+total.amount+(total.currency!=="USD"?" "+total.currency:""):"—"}</button>}
    {shop.shopMode==="personal"&&cartOpen&&<CartDrawer isSharedBuyerView={shared} lines={lines} shop={shop} onCod={()=>{setCartOpen(false);setCodLines(lines);}} change={changeCart} onVariant={(line,id)=>setCart(previous=>moveCartVariant(previous,line,id))} onClose={()=>setCartOpen(false)} onPay={(product,details,items)=>setCheckout({product,details,items})}/>}
    {shop.shopMode==="personal"&&shop.codEnabled!==false&&codLines&&<CodCheckout storeSlug={publicSlug} shop={shop} lines={codLines} onClose={()=>setCodLines(null)}/>}
    {shareTarget&&<ShareModal {...shareTarget} onClose={()=>setShareTarget(null)}/>}
    {shop.shopMode==="personal"&&checkout&&<CryptoCheckout storeSlug={publicSlug} orderItems={checkout.items||[{id:checkout.product.id,quantity:1}]} product={checkout.product} orderDetails={checkout.details} shop={shop} onClose={()=>setCheckout(null)}/>}
    
{shared&&<BuyerStoreFooter storeSlug={publicSlug} allowDisputes={shop.shopMode==='personal'}/>}
  </>}{!shared&&loaded&&workspace==='products'&&<PublishControls state={syncState} busy={publishing} onDraft={saveDraft} onPublish={()=>void publishLive()}/>}<p role="status" className="my-4 text-emerald-800">{status&&t(status)}</p></main>;
}
