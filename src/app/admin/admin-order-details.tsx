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

  return <div className="space-y-4 text-sm">
      <dl className="grid max-w-5xl grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-3">
        {fields.map(([label,value])=><div key={label} className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
          <dt className="font-semibold text-slate-700">{t(label)}</dt>
          <dd dir="auto" className="mt-1 wrap-break-word">{value || '—'}</dd>
        </div>)}
      </dl>
      {items?.length ? <section className="border-t border-slate-200 pt-2">
        <h3 className="font-semibold">{t('Ordered Items')}</h3>
        <ul className="mt-1 space-y-1">
          {items.map((item,index)=><li key={index} className="wrap-break-word">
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
    </div>;
}
