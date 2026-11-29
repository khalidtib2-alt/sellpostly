import {studioImageProxy} from '../../lib/studio-image';

const extensions:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif'};
export async function productImageFile(url:string){
 const proxy=studioImageProxy(url);
 let response:Response|undefined;
 try{response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'});}catch{}
 if((!response?.ok||!extensions[response.headers.get('content-type')?.split(';')[0]||''])&&proxy)response=await fetch(proxy);
 if(!response?.ok)throw Error('IMAGE_UNAVAILABLE');
 const blob=await response.blob(),type=blob.type.split(';')[0],extension=extensions[type];
 if(!extension||!blob.size||blob.size>12_000_000)throw Error('IMAGE_UNAVAILABLE');
 return new File([blob],'product-image.'+extension,{type});
}

export function downloadProductImage(file:File){
 const url=URL.createObjectURL(file),anchor=document.createElement('a');
 anchor.href=url;anchor.download=file.name;
 document.body.append(anchor);anchor.click();anchor.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
