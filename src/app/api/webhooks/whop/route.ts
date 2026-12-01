import {db} from '../../../../lib/db';
import {processWhopEvent, verifyWhopSignature} from '../../../../lib/whop-webhook';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const secret = process.env.WHOP_WEBHOOK_SECRET;
  if (!secret?.trim()) return Response.json({error:'WEBHOOK_UNAVAILABLE'}, {status:503});
  const body = await request.text();
  if (!verifyWhopSignature(body, request.headers, secret)) {
    return Response.json({error:'INVALID_SIGNATURE'}, {status:401});
  }
  let event: unknown;
  try { event = JSON.parse(body); }
  catch { return Response.json({error:'INVALID_PAYLOAD'}, {status:400}); }

  try {
    const status = await processWhopEvent(event, request.headers.get('webhook-timestamp')!,
      async (sql, parameters) => (await db()).query(sql, parameters), undefined, request.headers.get('webhook-id')!);
    return Response.json({status}, {status:status === 'unmatched' ? 503 : 200});
  } catch {
    return Response.json({error:'WEBHOOK_PROCESSING_FAILED'}, {status:503});
  }
}
