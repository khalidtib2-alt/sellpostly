import type { NextConfig } from 'next';
const config:NextConfig={async headers(){
 return [{source:'/lp/:slug/:productId',headers:[
  {key:'CDN-Cache-Control',value:'public, max-age=60, stale-while-revalidate=30'},
 ]}];
},outputFileTracingIncludes:{'/**/*':['./src/db/schema.sql'],'/api/admin/license-keys':['./public/guides/*.pdf'],'/api/webhooks/whop':['./public/guides/*.pdf']}};
export default config;
