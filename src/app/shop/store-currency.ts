export const storeCurrencies=['MAD','USD','EUR','GBP','AED','SAR','CAD'] as const;
export type StoreCurrency=typeof storeCurrencies[number];
export function storeCurrency(value:unknown){
 return storeCurrencies.includes(value as StoreCurrency)?value as StoreCurrency:undefined;
}

export function parseNumericPrice(value:string){
 const normalized=value.trim().replace(/[٠-٩۰-۹]/g,digit=>String(digit.charCodeAt(0)&15)).replaceAll('٫','.').replaceAll('٬',',');
 const match=normalized.match(/^(?:([A-Z]{3,4}|CA\$|C\$|[$€£])\s*)?(\d(?:[\d.,\u00a0\u202f ]*\d)?)\s*([A-Z]{3,4})?$/i);
 if(!match)return null;
 const symbols:Record<string,string>={'$':'USD','€':'EUR','£':'GBP','CA$':'CAD','C$':'CAD'};
 const prefix=match[1]?.toUpperCase(),first=prefix&&(symbols[prefix]||prefix),last=match[3]?.toUpperCase();
 if(first&&last&&first!==last&&prefix!=='$')return null;
 const number=match[2];
 const western=/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,6})?$/;
 const european=/^(?:\d{1,3}(?:[.\u00a0\u202f ]\d{3})+|\d+)(?:,\d{1,6})?$/;
 if(western.test(number))return {amount:number.replaceAll(',',''),currency:last||first};
 if(european.test(number))return {amount:number.replace(/[.\u00a0\u202f ]/g,'').replace(',','.'),currency:last||first};
 return null;
}

export function currencyPrice(value:string,currency?:StoreCurrency){
 if(!currency)return value;
 const price=parseNumericPrice(value);
 return price?price.amount+' '+currency:value;
}
