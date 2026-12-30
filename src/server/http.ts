import { z } from 'zod';
import { AIUnavailable } from '@/ai/provider';
import { WorkbookError } from '@/import/workbook';
import { ActionError } from './store';

/** Runs a route and turns failures into plain messages. Internal errors are logged, never returned. */
export async function handle(request: Request, run: () => Promise<unknown>) {
  const origin = request.headers.get('origin');
  if (request.method !== 'GET' && origin && new URL(origin).host !== request.headers.get('host'))
    return Response.json({ error: 'Cross-site requests are not allowed.' }, { status: 403 });
  try {
    return Response.json(await run());
  } catch (e) {
    if (e instanceof ActionError) return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof WorkbookError) return Response.json({ error: e.message }, { status: 400 });
    if (e instanceof AIUnavailable) return Response.json({ error: e.message }, { status: 503 });
    if (e instanceof z.ZodError || e instanceof SyntaxError) return Response.json({ error: 'That request was not valid. Check the values and try again.' }, { status: 400 });
    console.error(e instanceof Error ? e.message : e);
    return Response.json({ error: 'Something went wrong on the server. Check that the database is running, then try again.' }, { status: 500 });
  }
}
