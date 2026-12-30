import { handle } from '@/server/http';
import { aiStatus, getStore } from '@/server/instance';

export const dynamic = 'force-dynamic';
export const GET = (request: Request) => handle(request, async () => ({
  ...(await (await getStore()).snapshot(new URL(request.url).searchParams.get('w') ?? '')), ai: aiStatus(),
}));
