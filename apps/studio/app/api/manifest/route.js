import { localProject, scanLocal } from '../../../local.mjs';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request) {
  const root = localProject(request);
  if (!root) return new Response('Local access disabled', {status:403});
  try { return Response.json(await scanLocal(root), {headers:{'Cache-Control':'no-store'}}); }
  catch { return new Response('Unable to scan project', {status:500}); }
}
