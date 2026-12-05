import ts from 'typescript';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { Manifest, GovernorManifest, StateManifest, SignalManifest, StateKind, TransitionManifest } from '@nanostate/protocol';
import { walk, locationOf, idOf, stringValue, inlineFunction } from './source.js';
import { readPropagation } from './propagation.js';
import { signalIndex, readEnd, readParallel, validateStructure } from './structure.js';

export interface SourceInput {
  file: string;
  text: string;
}

const classify = (node: ts.Node): StateKind => {
  for (const tag of ts.getJSDocTags(node)) {
    if (tag.tagName.text !== 'nanoState') {
      continue;
    }
    const kind = tag.comment;
    if (kind === 'transaction' || kind === 'common' || kind === 'consequence') return kind;
  }
  return 'unclassified';
};

export const scanSources = (inputs: readonly SourceInput[]): Manifest => {
  const manifest: Manifest = { version: 2, publication: 'on-success', governors: [], externalTransitions: [], diagnostics: [] };

  for (const input of inputs) {
    const file = input.file.replaceAll('\\', '/');
    const source = ts.createSourceFile(file, input.text, ts.ScriptTarget.Latest, true);
    const governNames = new Set<string>();
    const governorCalls = new Set<ts.Node>();
    const stateBindings = new Map<ts.Node, StateManifest>();
    const signalCalls = new Set<ts.Node>();
    const effectCalls = new Set<ts.Node>();
    const contextSymbols = new Set<ts.Symbol>();

    const warn = (node: ts.Node, code: string, message: string) => {
      manifest.diagnostics.push({ code, message, location: locationOf(node, file) });
    };

    // Solo reconocer importaciones explícitas del paquete.
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement) || stringValue(statement.moduleSpecifier) !== '@nanostate/core') continue;
      const bindings = statement.importClause?.namedBindings;
      if (!bindings || !ts.isNamedImports(bindings)) continue;
      for (const item of bindings.elements) {
        if ((item.propertyName ?? item.name).text === 'govern') governNames.add(item.name.text);
      }
    }

    // Resolver identificadores mediante el compilador, no por coincidencia de texto.
    const compilerOptions: ts.CompilerOptions = { noLib: true, noResolve: true, allowJs: true, target: ts.ScriptTarget.Latest };
    const host = ts.createCompilerHost(compilerOptions);
    host.getSourceFile = name => name === file ? source : undefined;
    host.fileExists = name => name === file;
    host.readFile = name => name === file ? input.text : undefined;
    const program = ts.createProgram([file], compilerOptions, host);
    const checker = program.getTypeChecker();
    const symbolOf = (node: ts.Node) => checker.getSymbolAtLocation(node);
    const lookupState = (node: ts.Node): StateManifest | undefined => {
      const symbol = symbolOf(node);
      for (const declaration of symbol?.declarations ?? []) {
        const state = stateBindings.get(declaration);
        if (state) return state;
      }
      return undefined;
    };

    const scanTransitions = (root: ts.Node, state: StateManifest | null, signal: SignalManifest | null, phase: TransitionManifest['phase']) => {
      walk(root, node => {
        if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return;
        if (effectCalls.has(node)) return;
        const method = node.expression.name.text;
        if (method !== 'set' && method !== 'emit') return;
        const receiver = node.expression.expression;
        let target: ts.Expression = receiver;
        let options: ts.Expression | undefined = node.arguments[1];
        const receiverSymbol = symbolOf(receiver);
        const isContext = !!receiverSymbol && contextSymbols.has(receiverSymbol);
        if (method === 'emit') {
          if (!isContext || !signal) return;
          const targets = node.arguments.map(argument => {
            const target = lookupState(argument);
            return {
              stateId: target?.id ?? null, name: target?.name ?? null,
              resolution: target ? 'resolved' as const : 'dynamic' as const
            };
          });
          const resolution = targets.every(target => target.resolution === 'resolved') ? 'resolved' : 'dynamic';
          signal.emissions.push({
            id: idOf(node, file, 'emit'), mode: targets.length ? 'selected' : 'all-pending',
            phase, targets, resolution, location: locationOf(node, file)
          });
          if (resolution === 'dynamic') warn(node, 'DYNAMIC_EMISSION', 'Emission targets cannot be fully resolved');
          effectCalls.add(node);
          return;
        }
        const directState = lookupState(receiver);
        // No confundir Map.set u otras APIs con una transición de nanoState.
        if (isContext) {
          const argument = node.arguments[0];
          if (!argument) return;
          target = argument;
          options = node.arguments[2];
        } else if (!directState) {
          return;
        }
        const resolved = lookupState(target);
        const transition: TransitionManifest = {
          id: idOf(node, file, 'transition'),
          sourceStateId: state?.id ?? null,
          sourceSignalId: signal?.id ?? null,
          targetStateId: resolved?.id ?? null,
          target: resolved?.name ?? '<dynamic>',
          phase,
          propagation: readPropagation(options),
          location: locationOf(node, file)
        };
        if (!resolved) warn(node, 'DYNAMIC_TARGET', 'Target cannot be resolved statically');
        if (transition.propagation.resolution === 'dynamic') warn(node, 'DYNAMIC_PROPAGATION', 'Propagation options cannot be resolved statically');
        if (signal) signal.transitions.push(transition);
        else manifest.externalTransitions.push(transition);
        effectCalls.add(node);

        if (options && ts.isObjectLiteralExpression(options)) {
          for (const property of options.properties) {
            if (ts.isPropertyAssignment(property) && property.name.getText(source) === 'onComplete' && inlineFunction(property.initializer)) {
              scanTransitions(property.initializer.body, state, signal, 'continuation');
            }
          }
        }
      });
    };

    walk(source, node => {
      if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || !governNames.has(node.expression.text)) return;
      const symbol = symbolOf(node.expression);
      if (!symbol?.declarations?.some(declaration => ts.isImportSpecifier(declaration))) return;
      if (governorCalls.has(node)) return;
      governorCalls.add(node);
      const name = stringValue(node.arguments[0]);
      const definition = node.arguments[1];
      const governor: GovernorManifest = {
        id: idOf(node, file, 'governor'), name: name ?? '<dynamic>',
        resolution: name && inlineFunction(definition) ? 'resolved' : 'dynamic',
        location: locationOf(node, file), states: []
      };
      manifest.governors.push(governor);
      if (!inlineFunction(definition)) {
        warn(node, 'DYNAMIC_GOVERNOR', 'Governor definition is not inline');
        return;
      }
      const parameter = definition.parameters[0];
      const factories = new Set<ts.Symbol>();
      if (parameter && ts.isObjectBindingPattern(parameter.name)) {
        for (const element of parameter.name.elements) {
          if ((element.propertyName ?? element.name).getText(source) === 'state') {
            const factory = symbolOf(element.name);
            if (factory) factories.add(factory);
          }
        }
      }
      if (factories.size === 0) warn(definition, 'DYNAMIC_FACTORY', 'State factory binding cannot be resolved');

      walk(definition.body, declaration => {
        if (!ts.isVariableDeclaration(declaration) || !ts.isIdentifier(declaration.name)) return;
        const call = declaration.initializer;
        if (!call || !ts.isCallExpression(call)) return;
        const factory = symbolOf(call.expression);
        if (!factory || !factories.has(factory)) return;
        const stateName = stringValue(call.arguments[0]);
        const state: StateManifest = {
          id: idOf(declaration, file, 'state'), name: stateName ?? '<dynamic>',
          binding: declaration.name.text, kind: classify(declaration),
          resolution: stateName === null ? 'dynamic' : 'resolved',
          location: locationOf(declaration, file), signals: [], parallel: []
        };
        stateBindings.set(declaration, state);
        governor.states.push(state);
        if (stateName === null) warn(declaration, 'DYNAMIC_STATE', 'State name is not literal');
      });

      walk(definition.body, call => {
        if (!ts.isCallExpression(call) || !ts.isPropertyAccessExpression(call.expression) || call.expression.name.text !== 'signal') return;
        if (signalCalls.has(call)) return;
        const state = lookupState(call.expression.expression);
        if (!state || !governor.states.includes(state)) return;
        signalCalls.add(call);
        const index = signalIndex(call.arguments[0]);
        const end = readEnd(call.arguments[3]);
        const parentIndex = typeof index === 'string' ? Number(index.split('.')[0]) : null;
        const signalName = stringValue(call.arguments[1]);
        const effect = call.arguments[2];
        const signal: SignalManifest = {
          id: idOf(call, file, 'signal'), index, name: signalName ?? '<dynamic>',
          location: locationOf(call, file), transitions: [], emissions: [], parentIndex, end,
          resolution: index !== null && end !== null && signalName !== null && inlineFunction(effect) ? 'resolved' : 'dynamic'
        };
        state.signals.push(signal);
        if (inlineFunction(effect)) {
          const parameter = effect.parameters[0];
          if (parameter) {
            const symbol = symbolOf(parameter.name);
            if (symbol) contextSymbols.add(symbol);
          }
          scanTransitions(effect.body, state, signal, 'effect');
        } else {
          warn(call, 'DYNAMIC_EFFECT', 'Effect is not inline');
        }
        if (index === null) warn(call, 'DYNAMIC_INDEX', 'Signal index is not a supported literal');
        if (end === null) warn(call, 'DYNAMIC_END', 'Signal end cannot be resolved');
      });

      walk(definition.body, call => {
        if (!ts.isCallExpression(call) || !ts.isPropertyAccessExpression(call.expression) ||
            call.expression.name.text !== 'parallel') return;
        const state = lookupState(call.expression.expression);
        if (!state || !governor.states.includes(state)) return;
        state.parallel.push(readParallel(call, file));
      });
      for (const state of governor.states) validateStructure(state, manifest.diagnostics);
    });

    scanTransitions(source, null, null, 'external');
  }
  return manifest;
};

const ignored = new Set(['node_modules', '.git', '.next', 'dist', 'build', 'coverage', '.nanostate']);

export const scanProject = (directory: string): Manifest => {
  const root = resolve(directory);
  const inputs: SourceInput[] = [];
  const visit = (folder: string) => {
    const entries = readdirSync(folder, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const path = join(folder, entry.name);
      if (entry.isSymbolicLink() || ignored.has(entry.name) || entry.name.startsWith('.')) continue;
      if (entry.isDirectory()) {
        visit(path);
      } else if (entry.isFile() && /\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/.test(entry.name) && !/\.d\.[cm]?ts$/.test(entry.name)) {
        inputs.push({ file: relative(root, path), text: readFileSync(path, 'utf8') });
      }
    }
  };
  visit(root);
  return scanSources(inputs);
};
