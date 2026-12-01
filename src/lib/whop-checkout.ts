import 'server-only';

export type WhopPlan = 'pro' | 'b2b';

const defaults = {
  pro: 'https://whop.com/sellpostly/sellpostly-creator-pro',
  b2b: 'https://whop.com/sellpostly/sellpostly-b2b-brands-agencies',
};

export function whopCheckoutUrl(plan: WhopPlan, email?: string, env: Record<string, string | undefined> = process.env) {
  const configured = plan === 'b2b' ? env.WHOP_B2B_CHECKOUT_URL : env.WHOP_PRO_CHECKOUT_URL;
  const url = new URL(configured?.trim() || defaults[plan]);
  if (url.protocol !== 'https:' || !['whop.com', 'www.whop.com'].includes(url.hostname) || url.username || url.password) {
    throw new Error('INVALID_WHOP_CHECKOUT_URL');
  }
  if (email?.trim()) url.searchParams.set('email', email.trim());
  return url.toString();
}
