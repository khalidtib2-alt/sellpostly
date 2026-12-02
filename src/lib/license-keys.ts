import 'server-only';
import {createHash, randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {db} from './db';
import {emailAddress, escapeHtml} from './email';
import {locale, type Locale} from './locale';
import {ApiError, object, uuid} from './order-validation';
import type {Query} from './order-service';
import type {WhopPlan} from './whop-checkout';
import {requireAdmin} from './admin-auth';
import {body, failure, json} from './api-utils';

const run: Query = async (sql, parameters) => (await db()).query(sql, parameters);
export const licenseFormat = /^SP-(?:PRO|B2B)(?:-[0-9A-F]{8}){4}$/;
export type License = {
  id:string; key_code:string; email:string; user_id:string|null; plan:WhopPlan; locale:Locale;
  status:string; sent_at:string|null; resend_count:number;
};

export function generateLicenseKey(plan: WhopPlan) {
  const groups = randomBytes(16).toString('hex').toUpperCase().match(/.{8}/g)!;
  return ['SP', plan.toUpperCase(), ...groups].join('-');
}

export async function activateLicense(key: string, session: string|null, query:Query=run) {
  key=key.trim().toUpperCase();
  if (!/^SP-(?:PRO|B2B)-[A-Z0-9-]+$/.test(key) || key.length>256) return null;
  const owner = createHash('sha256').update('sellpostly-issued-license:' + key).digest('hex');
  const [result] = await query('SELECT activate_license_key($1,$2,$3) AS owner_key', [key, session, owner]);
  return (result?.owner_key ?? null) as string|null;
}

export async function licensedSeller(key:string, query:Query=run):Promise<string|null> {
  const [result] = await query(`SELECT k.user_id FROM license_keys k JOIN subscriptions a ON a.owner_key=k.user_id
    WHERE k.key_code=$1 AND k.status='active' AND a.status='active'
      AND (k.whop_membership_id IS NULL OR EXISTS (
        SELECT 1 FROM whop_memberships w WHERE w.membership_id=k.whop_membership_id AND w.owner_key=k.user_id AND w.active
      ))`, [key]);
  return result?.user_id ?? null;
}

const copy = {
 en:['Your SellPostly Secret Key','Hello,','Open your dashboard and enter this Secret Key under Activate Pro License. Your illustrated guide is attached.','Open dashboard'],
 fr:['Votre clé secrète SellPostly','Bonjour,','Ouvrez le tableau de bord et saisissez cette clé dans Activer la licence Pro. Votre guide illustré est en pièce jointe.','Ouvrir le tableau de bord'],
 es:['Tu clave secreta de SellPostly','Hola,','Abre el panel e introduce esta clave en Activar licencia Pro. Adjuntamos tu guía ilustrada.','Abrir el panel'],
 ar:['مفتاح SellPostly السري','مرحبًا،','افتح لوحة التحكم وأدخل المفتاح في قسم تفعيل ترخيص Pro. ستجد الدليل المصوّر في المرفقات.','فتح لوحة التحكم'],
} as const;

function licenseGuide(language:Locale) {
  switch (language) {
    case 'fr':
      return {path:join(process.cwd(),'public','guides','sellpostly-guide-fr.pdf'),filename:'SellPostly-User-Guide-FR.pdf'};
    case 'es':
      return {path:join(process.cwd(),'public','guides','sellpostly-guide-es.pdf'),filename:'SellPostly-User-Guide-ES.pdf'};
    case 'ar':
      return {path:join(process.cwd(),'public','guides','sellpostly-guide-ar.pdf'),filename:'SellPostly-User-Guide-AR.pdf'};
    default:
      return {path:join(process.cwd(),'public','guides','sellpostly-guide-en.pdf'),filename:'SellPostly-User-Guide-EN.pdf'};
  }
}

export async function licenseEmail(license: License) {
  const language = locale(license.locale);
  const [subject, greeting, instructions, button] = copy[language];
  const {path,filename} = licenseGuide(language);
  const guide = await readFile(path);
  const plan = license.plan === 'b2b' ? 'B2B Brands & Agencies' : 'Creator Pro';
  const dashboard = 'https://sellpostly.com/dashboard';
  return {
    from:process.env.RESEND_FROM_EMAIL?.trim() || 'SellPostly <support@sellpostly.com>',
    to:[license.email], subject,
    text:[greeting,plan,instructions,license.key_code,dashboard].join('\n\n'),
    html:`<!doctype html><html lang="${language}" dir="${language==='ar'?'rtl':'ltr'}"><body style="margin:0;background:#f0fdf4;color:#102923;font:16px Arial,sans-serif"><main style="max-width:560px;margin:32px auto;padding:28px;background:white;border:1px solid #b6dbcc;border-radius:16px"><strong style="color:#047857">SellPostly</strong><h1>${subject}</h1><p>${greeting}</p><p>${escapeHtml(plan)}</p><p>${instructions}</p><p dir="ltr" style="padding:16px;background:#edf8f3;font:bold 17px monospace;overflow-wrap:anywhere">${escapeHtml(license.key_code)}</p><p><a style="color:#047857;font-weight:bold" href="${dashboard}">${button}</a></p></main></body></html>`,
    attachments:[{filename,content:guide.toString('base64')}],
  };
}

export async function deliverLicense(license:License, resend:boolean, query:Query=run, request:typeof fetch=fetch) {
  if (license.status==='revoked') throw new ApiError('LICENSE_REVOKED',409);
  if (!resend && license.sent_at) return license;
  const apiKey=process.env.RESEND_API_KEY?.trim();
  if (!apiKey) throw new ApiError('LICENSE_EMAIL_UNAVAILABLE',503);
  const version=license.resend_count;
  const response=await request('https://api.resend.com/emails',{
    method:'POST', headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json',
      'Idempotency-Key':`license/${license.id}/${resend?'resend-'+version:'initial'}`},
    body:JSON.stringify(await licenseEmail(license)),signal:AbortSignal.timeout(4500),cache:'no-store',
  });
  if (!response.ok) throw new ApiError('LICENSE_EMAIL_FAILED',502);
  const [sent]=await query(`UPDATE license_keys SET sent_at=now(),resend_count=resend_count+$2
    WHERE id=$1 AND resend_count=$3 AND ($2>0 OR sent_at IS NULL) RETURNING *`,[license.id,resend?1:0,version]);
  if (sent) return sent as License;
  const [current]=await query('SELECT * FROM license_keys WHERE id=$1',[license.id]);
  return current as License;
}

export async function listLicenses(query:Query=run) {
  return query('SELECT id,key_code,email,plan,locale,status,sent_at,resend_count,created_at FROM license_keys ORDER BY created_at DESC LIMIT 100',[]);
}

export async function adminLicense(input:unknown, query:Query=run, request:typeof fetch=fetch) {
  const value=object(input);
  if (value.action==='resend') {
    const [license]=await query('SELECT * FROM license_keys WHERE id=$1',[uuid(value.id)]);
    if (!license) throw new ApiError('LICENSE_NOT_FOUND',404);
    return deliverLicense(license as License,Boolean(license.sent_at),query,request);
  }
  if (value.action!=='generate' || (value.plan!=='pro' && value.plan!=='b2b')) throw new ApiError('INVALID_INPUT');
  const email=emailAddress(typeof value.email==='string'?value.email.trim():null)?.toLowerCase();
  if (!email) throw new ApiError('INVALID_INPUT');
  const [license]=await query('INSERT INTO license_keys(key_code,email,plan,locale) VALUES($1,$2,$3,$4) RETURNING *',
    [generateLicenseKey(value.plan),email,value.plan,locale(value.locale)]);
  return deliverLicense(license as License,false,query,request);
}

export function licenseAdminHandlers(query:Query=run, send:typeof fetch=fetch) {
  return {
    async GET(request:Request) {
      try { requireAdmin(request); return json(await listLicenses(query)); }
      catch (error) { return failure(error); }
    },
    async POST(request:Request) {
      try { requireAdmin(request); return json(await adminLicense(await body(request,2048),query,send)); }
      catch (error) { return failure(error); }
    },
    async DELETE(request:Request) {
      try {
        requireAdmin(request);
        const id=uuid(new URL(request.url).searchParams.get('id'));
        const [deleted]=await query('DELETE FROM license_keys WHERE id=$1 RETURNING id',[id]);
        if (!deleted) throw new ApiError('LICENSE_NOT_FOUND',404);
        return json({id:deleted.id});
      } catch (error) { return failure(error); }
    },
  };
}

export async function issueWhopLicense(membershipId:string, buyerEmail:string, query:Query=run, request:typeof fetch=fetch) {
  const [member]=await query(`SELECT w.owner_key,w.plan,coalesce(nullif(a.email,''),
    (SELECT nullif(trim(s.seller_email),'') FROM shops s WHERE s.owner_key=a.owner_key AND s.deleted_at IS NULL
      AND trim(s.seller_email)<>'' ORDER BY s.updated_at DESC LIMIT 1)) AS email,a.language
    FROM whop_memberships w LEFT JOIN subscriptions a ON a.owner_key=w.owner_key
    WHERE w.membership_id=$1 AND w.active AND (w.owner_key IS NULL OR a.status='active') AND w.plan IS NOT NULL`,[membershipId]);
  if (!member) return;
  const email=emailAddress(member.email)||emailAddress(buyerEmail);
  if (!email) return;
  const [inserted]=await query(`INSERT INTO license_keys(key_code,email,user_id,plan,locale,whop_membership_id)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(whop_membership_id,plan) DO NOTHING RETURNING *`,
    [generateLicenseKey(member.plan),email,member.owner_key,member.plan,locale(member.language),membershipId]);
  const license=inserted || (await query('SELECT * FROM license_keys WHERE whop_membership_id=$1 AND plan=$2',[membershipId,member.plan]))[0];
  return deliverLicense(license as License,false,query,request);
}
