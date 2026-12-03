import { realpathSync, readFileSync, statSync } from 'node:fs';
import { resolve, relative, isAbsolute, sep } from 'node:path';

// Solo se aceptan IDs de señales presentes en el manifiesto actual.
export const readSignalSource = (directory, manifest, id) => {
  const signal = manifest.governors.flatMap(governor => governor.states)
    .flatMap(state => state.signals).find(item => item.id === id);
  if (!signal) return null;
  const location = signal.location;
  const root = realpathSync(directory);
  const file = realpathSync(resolve(root, location.file));
  const inside = relative(root, file);
  if (!inside || inside === '..' || inside.startsWith('..'+sep) || isAbsolute(inside)) return null;
  if (!/\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/.test(file)) return null;
  if (statSync(file).size > 2_000_000) return null;
  const lines = readFileSync(file, 'utf8').split(/\r\n|\n|\r/);
  if (location.line < 1 || location.endLine > lines.length || location.endLine < location.line) return null;
  const selected = lines.slice(location.line-1, location.endLine);
  if (selected.length === 1) {
    selected[0] = selected[0].slice(location.column-1, location.endColumn-1);
  } else {
    selected[0] = selected[0].slice(location.column-1);
    selected[selected.length-1] = selected.at(-1).slice(0, location.endColumn-1);
  }
  const text = selected.join('\n');
  return { location, text: text.slice(0, 16000), truncated: text.length > 16000 };
};
