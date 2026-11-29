type CaptionInput={
 title:string;price?:string;savings?:number;highlights:string[];category:string;
 priceLabel:string;savingsLabel:string;
};
const line=(value:string)=>value.replace(/\s+/g,' ').trim();
const shorten=(text:string,max:number)=>max<=0?'':text.length<=max?text:text.slice(0,max-1).replace(/[\uD800-\uDBFF]$/,'').trimEnd()+'…';

export function compactProductCaption(caption:string,max:number){
 if(caption.length<=max)return caption;
 const sections=caption.split('\n\n'),tags=sections.pop()||'';
 const title=sections.shift()||'';
 const pricing=sections[0]?.startsWith('• ')?'':sections.shift()||'';
 const benefit=sections[0]?.split('\n')[0]||'';
 const parts=[shorten(title,44),shorten(pricing,48),shorten(tags,32)].filter(Boolean);
 const space=max-parts.join('\n\n').length-2;
 if(benefit&&space>6)parts.splice(parts.length-1,0,shorten(benefit,space));
 return shorten(parts.join('\n\n'),max);
}
export function productShareCaption({title,price,savings,highlights,category,priceLabel,savingsLabel}:CaptionInput){
 const tag=line(category).replace(/[^\p{L}\p{N}]/gu,'');
 const pricing=[price&&priceLabel+': '+line(price),price&&savings&&savingsLabel+' '+savings+'%'].filter(Boolean).join(' · ');
 const benefits=highlights.map(line).filter(Boolean).slice(0,3).map(text=>'• '+text).join('\n');
 return [line(title),pricing,benefits,[tag&&'#'+tag,'#SellPostly'].filter(Boolean).join(' ')].filter(Boolean).join('\n\n');
}
