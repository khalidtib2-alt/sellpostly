'use client';

import {useLanguage} from '../language-context';
import {paymentLabels,type PaymentMethod} from '../shop/payment-config';
import type {Message} from '../translations';
import type {AdminOrder} from './admin-types';

export default function AdminOrderDetails({order}: {order:AdminOrder}) {
  const {t,language}=useLanguage();
  const {buyer,items,payment_reference:reference}=order.details;
  const method=order.payment_method || 'CRYPTO';
  const methodLabel=method==='CRYPTO'?t('USDC Escrow'):
    Object.hasOwn(paymentLabels,method)?t(paymentLabels[method as PaymentMethod] as Message):method;
  const quantity=new Intl.NumberFormat(language);
  const contact=buyer?.contact || '';
  const fields=[
    ['Buyer Name',buyer?.name],
    ['Phone',buyer?.phone || (/^\+?[\d\s().-]+$/.test(contact) ? contact : undefined)],
    ['City',buyer?.city],
    ['Buyer Email',order.buyer_email || (contact.includes('@') ? contact : undefined)],
    ['Payment Method',methodLabel],
    ['Payment Reference',reference || order.tx_id],
  ] as const;

  return <details className="mt-3">
    <summary className="cursor-pointer font-semibold">{t('Order Details')}</summary>
    <div className="mt-2 max-w-72 space-y-3 rounded-lg border bg-slate-50 p-3 text-xs">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        {fields.map(([label,value])=><div key={label} className="contents">
          <dt className="font-semibold text-slate-700">{t(label)}</dt>
          <dd dir="auto" className="wrap-anywhere">{value || '—'}</dd>
        </div>)}
      </dl>
      {items?.length ? <section className="border-t border-slate-200 pt-2">
        <h3 className="font-semibold">{t('Ordered Items')}</h3>
        <ul className="mt-1 space-y-1">
          {items.map((item,index)=><li key={index} className="wrap-anywhere">
            <bdi className="font-medium">{item.name || item.id}</bdi>
            {item.variantLabel || item.variantId ? <> · <bdi>{item.variantLabel || item.variantId}</bdi></> : null}
            <div className="text-slate-600">
              {t('Quantity')} <bdi>{quantity.format(item.quantity)}</bdi>
              {item.unit_price ? <> · {t('Unit price')} <bdi>{item.unit_price} {order.coin}</bdi></> : null}
            </div>
          </li>)}
        </ul>
      </section>:null}
      <details>
        <summary className="cursor-pointer font-medium underline">{t('View Raw JSON')}</summary>
        <pre dir="ltr" className="mt-2 max-h-40 max-w-full overflow-auto rounded bg-white p-2 text-left text-xs">{JSON.stringify(order.details,null,2)}</pre>
      </details>
    </div>
  </details>;
}
