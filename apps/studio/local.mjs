// El servidor público jamás recibe rutas de proyectos locales.
export const localProject = request => {
  if (process.env.VERCEL || process.env.NANOSTATE_LOCAL !== '1' || !process.env.NANOSTATE_PROJECT) return null;
  const host = request.headers.get('host');
  if (!['127.0.0.1:4179','localhost:4179'].includes(host)) return null;
  const origin = request.headers.get('origin');
  if (origin && origin !== 'http://'+host) return null;
  if (request.headers.get('sec-fetch-site') === 'cross-site') return null;
  return process.env.NANOSTATE_PROJECT;
};
export const scanLocal = async root => {
  const { scanProject } = await import('@nanostate/scanner');
  return scanProject(root);
};
export const readLocalSource = async (root,manifest,id) => {
  const { readSignalSource } = await import('../../packages/cli/src/source.js');
  return readSignalSource(root,manifest,id);
};
