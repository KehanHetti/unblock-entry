import { handle } from '@/server/http';
import { getStore } from '@/server/instance';
import { WorkbookError } from '@/import/workbook';

export const POST = (request: Request) => handle(request, async () => {
  const file = (await request.formData()).get('file');
  if (!(file instanceof File)) throw new WorkbookError('Choose an .xlsx file to import.');
  if (!file.name.toLowerCase().endsWith('.xlsx')) throw new WorkbookError('Only .xlsx workbooks can be imported.');
  if (file.size > 5_000_000) throw new WorkbookError('That file is larger than 5 MB.');
  return { workspace: await (await getStore()).importWorkbook(Buffer.from(await file.arrayBuffer()), file.name) };
});
