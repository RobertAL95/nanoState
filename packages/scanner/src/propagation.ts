import ts from 'typescript';
import type { PropagationManifest } from '@nanostate/protocol';
import { booleanValue, numberValue } from './source.js';

export const readPropagation = (node: ts.Node | undefined): PropagationManifest => {
  const result: PropagationManifest = {
    mode: 'dynamic', until: null, repeat: null,
    blocking: null, yieldEvery: null, hasContinuation: null,
    resolution: 'dynamic'
  };
  if (!node || !ts.isObjectLiteralExpression(node)) return result;

  const properties = new Map<string, ts.Expression>();
  const allowed = ['all', 'until', 'silent', 'repeat', 'blocking', 'yieldEvery', 'onComplete'];
  for (const property of node.properties) {
    if (!ts.isPropertyAssignment(property)) return result;
    const name = property.name;
    if (!ts.isIdentifier(name) && !ts.isStringLiteral(name)) return result;
    if (!allowed.includes(name.text) || properties.has(name.text)) return result;
    properties.set(name.text, property.initializer);
  }

  const modes = ['all', 'silent', 'until'].filter(name => properties.has(name));
  if (modes.length !== 1) return result;
  if (properties.has('silent')) {
    if (properties.size !== 1 || booleanValue(properties.get('silent')) !== true) return result;
    return { ...result, mode: 'silent', repeat: 1, blocking: false, yieldEvery: 0, hasContinuation: false, resolution: 'resolved' };
  }

  if (properties.has('all')) {
    if (booleanValue(properties.get('all')) !== true) return result;
    result.mode = 'all';
  } else {
    result.mode = 'until';
    result.until = numberValue(properties.get('until'));
  }

  result.repeat = properties.has('repeat') ? numberValue(properties.get('repeat')) : 1;
  result.blocking = properties.has('blocking') ? booleanValue(properties.get('blocking')) : false;
  result.yieldEvery = properties.has('yieldEvery') ? numberValue(properties.get('yieldEvery')) : 0;
  result.hasContinuation = properties.has('onComplete');
  const continuation = properties.get('onComplete');
  const knownContinuation = !continuation || ts.isArrowFunction(continuation) || ts.isFunctionExpression(continuation);

  if ((result.mode !== 'until' || result.until !== null) &&
      result.repeat !== null && result.repeat > 0 &&
      result.blocking !== null && result.yieldEvery !== null && knownContinuation) {
    result.resolution = 'resolved';
  }
  return result;
};
