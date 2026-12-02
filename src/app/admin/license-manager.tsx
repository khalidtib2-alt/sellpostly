'use client';

import {useEffect, useState, type FormEvent} from 'react';
import {useLanguage} from '../language-context';
import type {License} from '../../lib/license-keys';

export default function LicenseManager({token}: {token:string}) {
  const {t,language}=useLanguage();
  const [keys,setKeys]=useState<License[]>([]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState<'sent'|'deleted'|'failed'>();
  const url='/api/admin/license-keys';
  async function request(value?:object) {
    const response=await fetch(url,{cache:'no-store',method:value?'POST':'GET',
      headers:{'x-admin-key':token,'Content-Type':'application/json'},
      body:value?JSON.stringify(value):undefined});
    if(!response.ok) throw new Error('LICENSE_REQUEST_FAILED');
    return response.json();
  }
  useEffect(()=>{
    let current=true;
    request().then(rows=>{if(current)setKeys(rows);}).catch(()=>{if(current)setMessage('failed');});
    return ()=>{current=false;};
  },[token]);

  async function send(value:object) {
    setBusy(true);
    setMessage(undefined);
    try { await request(value); setMessage('sent'); }
    catch { setMessage('failed'); }
    try { setKeys(await request()); }
    catch { setMessage('failed'); }
    finally { setBusy(false); }
  }
  function generate(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send({...Object.fromEntries(new FormData(event.currentTarget)),action:'generate'});
  }
  async function remove(id:string) {
    if (busy || !window.confirm(t('Delete this Secret Key? It can no longer be used to activate access.'))) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const response=await fetch(url+'?'+new URLSearchParams({id}),{
        method:'DELETE',headers:{'x-admin-key':token},cache:'no-store',
      });
      if (!response.ok) throw new Error('LICENSE_REQUEST_FAILED');
      setKeys(rows=>rows.filter(key=>key.id!==id));
      setMessage('deleted');
    } catch { setMessage('failed'); }
    finally { setBusy(false); }
  }
  const field='mt-1 block w-full rounded-lg border px-3 py-2';
  const button='rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white disabled:opacity-50';
  return <section className="my-6 rounded-2xl border bg-white p-5">
    <h2 className="text-xl font-bold">{t('License Keys & Onboarding Emails')}</h2>
    <form onSubmit={generate} className="my-4 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label>{t('Buyer Email')}<input className={field} name="email" type="email" dir="ltr" required maxLength={254}/></label>
      <label>{t('Seller Plan')}<select className={field} name="plan"><option value="pro">{t('Creator Pro')}</option><option value="b2b">{t('B2B Brands & Agencies')}</option></select></label>
      <label>{t('Language')}<select className={field} name="locale" defaultValue={language}>
        <option value="en">English</option><option value="fr">Français</option><option value="es">Español</option><option value="ar">العربية</option>
      </select></label>
      <button disabled={busy} className={button}>{t('Generate & Send Key')}</button>
    </form>
    {message&&<p role="status" className="my-3">{t(message==='sent'?'Onboarding email sent.':message==='deleted'?'Secret Key deleted.':'Could not complete the license request. Check the key list and try again.')}</p>}
    {keys.length>0&&<div className="overflow-x-auto"><table className="w-full text-start text-sm">
      <thead><tr>{(['Secret Key','Buyer Email','Seller Plan','Language','Sent at'] as const).map(label=>
        <th key={label} scope="col" className="p-2 text-start">{t(label)}</th>)}<th scope="col" className="p-2 text-start">{t('Actions')}</th></tr></thead>
      <tbody>{keys.map(key=><tr key={key.id} className="border-t">
        <td className="p-2"><bdi className="font-mono">{key.key_code}</bdi></td>
        <td className="p-2"><bdi>{key.email}</bdi></td>
        <td className="p-2">{t(key.plan==='pro'?'Creator Pro':'B2B Brands & Agencies')}</td>
        <td className="p-2">{key.locale.toUpperCase()}</td>
        <td className="p-2">{key.sent_at?new Intl.DateTimeFormat(language,{dateStyle:'medium',timeStyle:'short'}).format(new Date(key.sent_at)):t('Pending delivery')}</td>
        <td className="p-2"><div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={busy||key.status==='revoked'} onClick={()=>void send({action:'resend',id:key.id})}>{t('Resend')}</button>
          <button type="button" className="rounded-lg border border-red-200 px-4 py-2 font-bold text-red-800 disabled:opacity-50" disabled={busy} onClick={()=>void remove(key.id)}>{t('Delete')}</button>
        </div></td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}
