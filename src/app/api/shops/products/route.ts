import {shopIdentity} from '../../../../lib/shop-auth';
import {shopFailure} from '../../../../lib/shop-mutations';
import {removeCatalogProducts} from '../../../../lib/catalog-removal';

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
