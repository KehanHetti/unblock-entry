import { handle } from '@/server/http';
import { getStore } from '@/server/instance';
import { localEvidence } from '@/server/saved-run';

export const dynamic = 'force-dynamic';
export const GET = (request: Request) => handle(request, async () => {
  const workspace = new URL(request.url).searchParams.get('fault');
  return workspace ? { fault: await (await getStore()).faultTest(workspace) } : { results: await (await getStore()).evaluationRun(), local: localEvidence() };
});
