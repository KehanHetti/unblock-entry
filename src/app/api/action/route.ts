import { z } from 'zod';
import { handle } from '@/server/http';
import { getStore } from '@/server/instance';
import { Action } from '@/server/store';

const Body = z.object({ workspace: z.string(), actionId: z.string().min(8).max(100), action: Action });
export const maxDuration = 300;
export const POST = (request: Request) => handle(request, async () => {
  const { workspace, actionId, action } = Body.parse(await request.json());
  return (await getStore()).act(workspace, action, actionId);
});
