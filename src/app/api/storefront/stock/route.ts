import {publicFunnel} from '../../../../lib/public-product';

export async function GET(request:Request){
  const {searchParams}=new URL(request.url);
  const slug=searchParams.get('slug')||'',id=searchParams.get('id')||'';
  const headers={'Cache-Control':'no-store'};
  if(!/^[a-z0-9][a-z0-9-]{2,63}$/.test(slug)||!id||id.length>120)return Response.json(null,{status:404,headers});
  const data=await publicFunnel(slug,id);
  if(!data)return Response.json(null,{status:404,headers});
  return Response.json({stock:data.product.stock,variants:data.product.variants, codEnabled:data.shop.codEnabled,videoUrl:data.product.videoUrl||''},{headers});
}
