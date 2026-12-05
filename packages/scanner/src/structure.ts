import ts from 'typescript';
import type { ManifestSignalIndex, ConflictPolicy, StateManifest, ParallelManifest, ScanDiagnostic } from '@nanostate/protocol';
import { numberValue, stringValue, inlineFunction, locationOf, idOf } from './source.js';

export const signalIndex = (node: ts.Node | undefined): ManifestSignalIndex | null => {
  const number = numberValue(node);
  if (number !== null) return number;
  const text = stringValue(node);
  if (text && /^(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(text) &&
      text.split('.').every(part => Number.isSafeInteger(Number(part)))) {
    return text as ManifestSignalIndex;
  }
  return null;
};

// No evaluar spreads, getters ni expresiones del usuario.
const properties = (node: ts.Node | undefined): Map<string, ts.Expression> | null => {
  if (!node || !ts.isObjectLiteralExpression(node)) return null;
  const result = new Map<string, ts.Expression>();
  for (const property of node.properties) {
    if (!ts.isPropertyAssignment(property) ||
        (!ts.isIdentifier(property.name) && !ts.isStringLiteral(property.name))) return null;
    if (result.has(property.name.text)) return null;
    result.set(property.name.text, property.initializer);
  }
  return result;
};

export const readEnd = (node: ts.Node | undefined): boolean | null => {
  if (!node) return false;
  const options = properties(node);
  if (!options) return null;
  if (options.size === 0) return false;
  if (options.size === 1 && options.get('end')?.kind === ts.SyntaxKind.TrueKeyword) return true;
  return null;
};

const readPriority = (node: ts.Node | undefined): ConflictPolicy => {
  if (!node) return 'strict';
  const options = properties(node);
  if (!options) return 'dynamic';
  if (!options.size) return 'strict';
  if (options.size === 1 && inlineFunction(options.get('Priority'))) return 'priority';
  return 'dynamic';
};

export const readParallel = (call: ts.CallExpression, file: string): ParallelManifest => {
  const argument = call.arguments[0];
  const indices = argument && ts.isArrayLiteralExpression(argument)
    ? argument.elements.map(numberValue) : [null];
  const conflictPolicy = readPriority(call.arguments[1]);
  const valid = indices.length >= 2 && indices.every((index, offset) =>
    index !== null && (offset === 0 || (indices[offset - 1] !== null &&
      indices[offset - 1] !== undefined && index === indices[offset - 1]! + 1)));
  return {
    id: idOf(call, file, 'parallel'), indices, signalIds: indices.map(() => null),
    conflictPolicy, resolution: valid && conflictPolicy !== 'dynamic' ? 'resolved' : 'dynamic',
    location: locationOf(call, file)
  };
};

// Validar únicamente declaraciones visibles; no afirmar que se ejecutarán.
export const validateStructure = (state: StateManifest, diagnostics: ScanDiagnostic[]) => {
  const warn = (item: {location: ScanDiagnostic['location']}, code: string, message: string) => {
    diagnostics.push({code, message, location: item.location});
  };
  const parents = new Map<number, typeof state.signals[number]>();
  const children = new Map<number, typeof state.signals>();
  for (const signal of state.signals) {
    if (typeof signal.index === 'number') {
      if (parents.has(signal.index) || signal.index !== parents.size || signal.end === true) {
        signal.resolution = 'dynamic';
        warn(signal, 'INVALID_SIGNAL_ORDER', 'Main signals must be consecutive from zero and cannot use end');
      }
      parents.set(signal.index, signal);
    } else if (typeof signal.index === 'string' && signal.parentIndex !== null) {
      const list = children.get(signal.parentIndex) ?? [];
      if (!parents.has(signal.parentIndex) ||
          signal.index !== signal.parentIndex + '.' + list.length ||
          list.at(-1)?.end === true) {
        signal.resolution = 'dynamic';
        warn(signal, 'INVALID_INTERNAL_ORDER', 'Internal signal requires its parent, consecutive index and no preceding end');
      }
      list.push(signal);
      children.set(signal.parentIndex, list);
    }
  }
  for (const list of children.values()) {
    const last = list.at(-1);
    if (last && last.end !== true) {
      last.resolution = 'dynamic';
      warn(last, 'MISSING_END', 'Internal chain has no statically known end');
    }
  }
  const occupied = new Set<number>();
  for (const group of state.parallel) {
    group.signalIds = group.indices.map(index => index === null ? null : parents.get(index)?.id ?? null);
    if (group.signalIds.some(id => id === null) ||
        group.indices.some(index => index !== null && occupied.has(index))) {
      group.resolution = 'dynamic';
      warn(group, 'INVALID_PARALLEL_MEMBERS', 'Parallel members must exist and cannot overlap');
    }
    for (const index of group.indices) {
      if (index !== null) occupied.add(index);
    }
    if (group.resolution === 'dynamic') warn(group, 'DYNAMIC_PARALLEL', 'Parallel declaration is not fully resolved');
  }
};
