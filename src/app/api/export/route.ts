import { handle } from '@/server/http';
import { getStore } from '@/server/instance';

export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  let file: Buffer | null = null;
  const failure = await handle(request, async () => { file = await (await getStore()).exportList(new URL(request.url).searchParams.get('w') ?? ''); return {}; });
  if (!file) return failure;
  return new Response(new Uint8Array(file), { headers: {
    'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'content-disposition': 'attachment; filename="unblock-updated-list.xlsx"',
  } });
}
