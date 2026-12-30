import { z } from 'zod';
import { handle } from '@/server/http';
import { getStore } from '@/server/instance';
import { Preview } from '@/server/store';

const Body = z.object({ workspace: z.string(), input: Preview });
export const POST = (request: Request) => handle(request, async () => {
  const { workspace, input } = Body.parse(await request.json());
  return { rows: await (await getStore()).preview(workspace, input) };
});
