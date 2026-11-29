import {revalidatePath} from 'next/cache';
import {saveCatalogProductVideo} from '../../../../lib/catalog-product-video';
import {shopIdentity} from '../../../../lib/shop-auth';
import {shopFailure} from '../../../../lib/shop-mutations';
import {removeCatalogProducts} from '../../../../lib/catalog-removal';

export async function PATCH(request: Request) {
  const headers = {'Cache-Control':'no-store'};
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
    return Response.json({error:'INVALID_ORIGIN'},{status:403,headers});
  }
  try {
    const identity = await shopIdentity(request);
    if (!identity) return Response.json({error:'AUTH_REQUIRED'},{status:401,headers});
    if (Number(request.headers.get('content-length')) > 16000) return Response.json({error:'INVALID_PRODUCT_VIDEO'},{status:413,headers});
    const text = await request.text();
    if (text.length > 16000) return Response.json({error:'INVALID_PRODUCT_VIDEO'},{status:413,headers});
    let value;
    try { value = JSON.parse(text); }
    catch { return Response.json({error:'INVALID_PRODUCT_VIDEO'},{status:400,headers}); }
    const result = await saveCatalogProductVideo(identity.ownerKey,value);
    revalidatePath('/lp/'+encodeURIComponent(result.slug)+'/'+encodeURIComponent(result.productId));
    return Response.json(result,{headers});
  } catch (error) { return shopFailure(error); }
}

export async function DELETE(request: Request) {
  const headers = {'Cache-Control':'no-store'};
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
    return Response.json({error:'INVALID_ORIGIN'},{status:403,headers});
  }
  try {
    const identity = await shopIdentity(request);
    if (!identity) return Response.json({error:'AUTH_REQUIRED'},{status:401,headers});
    const text = await request.text();
    if (text.length > 1500000) return Response.json({error:'INVALID_PRODUCT_SELECTION'},{status:413,headers});
    let value;
    try { value = JSON.parse(text); }
    catch { return Response.json({error:'INVALID_PRODUCT_SELECTION'},{status:400,headers}); }
    return Response.json(await removeCatalogProducts(identity.ownerKey,value),{headers});
  } catch (error) { return shopFailure(error); }
}
