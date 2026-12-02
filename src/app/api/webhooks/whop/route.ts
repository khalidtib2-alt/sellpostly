import {db} from '../../../../lib/db';
import {handleWhopWebhook} from '../../../../lib/whop-webhook';
import {issueWhopLicense} from '../../../../lib/license-keys';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  let connection: ReturnType<typeof db> | undefined;
  return handleWhopWebhook(request, async (sql, parameters) => {
    // db() waits for ensureDbReady() before exposing the query client.
    connection ??= db();
    return (await connection).query(sql, parameters);
  }, issueWhopLicense);
}
