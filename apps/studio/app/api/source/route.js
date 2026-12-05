import { localProject, scanLocal, readLocalSource } from '../../../local.mjs';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request) {
  const root = localProject(request);
  if (!root || process.env.NANOSTATE_SOURCE !== '1') return new Response('Source disabled', {status:403});
  try {
    const id = new URL(request.url).searchParams.get('id');
    const result = await readLocalSource(root, await scanLocal(root), id);
    return result ? Response.json(result, {headers:{'Cache-Control':'no-store'}}) : new Response('Not found', {status:404});
  } catch { return new Response('Not found', {status:404}); }
}
