export type Locale='en'|'fr'|'es'|'ar';
export function locale(value:unknown):Locale{
 const normalized=typeof value==='string'?value.trim().toLowerCase():'';
 return normalized==='fr'||normalized==='es'||normalized==='ar'?normalized:'en';
}

