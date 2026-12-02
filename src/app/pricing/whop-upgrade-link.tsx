'use client';

import {useState} from 'react';
import type {MouseEvent, ReactNode} from 'react';
import {useLanguage} from '../language-context';
import {shopHeaders} from '../shop/multi-shop-data';

export default function WhopUpgradeLink({plan, className, children, id}: {
  plan: 'pro' | 'b2b';
  className: string;
  children: ReactNode;
  id?: string;
}) {
  const {t,language} = useLanguage();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const href = '/api/checkout?' + new URLSearchParams({plan,locale:language});

  async function openCheckout(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const credentials = shopHeaders(localStorage);
    if (!credentials['x-shop-key'] && !credentials['x-pro-key']) return;
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch(href, {headers: {...credentials, Accept: 'application/json'}});
      if (!response.ok) throw new Error('CHECKOUT_UNAVAILABLE');
      const {url} = await response.json();
      window.location.assign(url);
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return <>
    <a id={id} href={href} onClick={openCheckout} className={className} aria-busy={pending}>{children}</a>
    {failed && <p role="alert" className="mt-2 text-sm">{t('Could not open checkout. Try again.')}</p>}
  </>;
}
