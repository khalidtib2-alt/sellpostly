import {productShareUrl} from './shop/product-links';
import type { Metadata } from "next";

export const siteUrl = new URL(productShareUrl('/')).origin;

export function pageMetadata(path: string, title: string, description: string): Metadata {
  const url=productShareUrl(path), image=productShareUrl('/opengraph-image');
  return { title, description, alternates:{canonical:url},
    openGraph:{type:'website',siteName:'SellPostly',url,title,description,images:[{url:image,width:1200,height:630,alt:'SellPostly'}]},
    twitter:{card:'summary_large_image',title,description,images:[image]} };
}
