import {runShopQuery, ShopError} from './multi-shop-service';

export async function removeCatalogProducts(owner: string, value: unknown, query = runShopQuery) {
  const body = value as {shopId?: string; mode?: string; all?: boolean; ids?: string[]} | null;
  if (!body || typeof body.shopId !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(body.shopId)
    || !['personal','affiliate'].includes(body.mode || '')
    || (body.all !== true && (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > 10000
      || body.ids.some(id => typeof id !== 'string' || !id || id.length > 120)))) {
    throw new ShopError('INVALID_PRODUCT_SELECTION');
  }
  const column = body.mode === 'personal' ? 'personal_catalog' : 'affiliate_catalog';
  const [row] = await query(`WITH target AS MATERIALIZED (
    SELECT id,catalog,coalesce(${column},
      CASE WHEN coalesce(catalog->>'shopMode','affiliate')=$3 THEN catalog END) AS active
    FROM shops WHERE id=$1::uuid AND owner_key=$2 AND deleted_at IS NULL
      AND (store_mode='general' OR (shop_type=$3 AND seller_effective_plan(owner_key)='pro'))
    FOR NO KEY UPDATE
  ), remaining AS (
    SELECT id,active,coalesce(catalog->>'shopMode','affiliate')=$3 AS is_active,
      coalesce((SELECT jsonb_agg(product ORDER BY position)
        FROM jsonb_array_elements(coalesce(active->'products','[]'::jsonb)) WITH ORDINALITY AS p(product,position)
        WHERE NOT $4::boolean AND NOT (coalesce(product->>'id','')=ANY($5::text[]))), '[]'::jsonb) AS products
    FROM target
  )
  UPDATE shops s SET ${column}=CASE WHEN r.active IS NULL THEN s.${column} ELSE jsonb_set(r.active,'{products}',r.products) END,
    catalog=CASE WHEN r.is_active AND r.active IS NOT NULL THEN jsonb_set(r.active,'{products}',r.products) ELSE s.catalog END,
    updated_at=now()
  FROM remaining r WHERE s.id=r.id RETURNING jsonb_array_length(coalesce(r.active->'products','[]'::jsonb))-jsonb_array_length(r.products) AS removed`,
  [body.shopId,owner,body.mode,body.all===true,body.all===true?[]:body.ids]);
  if (!row) throw new ShopError('SHOP_NOT_FOUND',404);
  return {removed:Number(row.removed)};
}
