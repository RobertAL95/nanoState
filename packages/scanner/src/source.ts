import ts from 'typescript';
import type { SourceLocation } from '@nanostate/protocol';

export const locationOf = (node: ts.Node, file: string): SourceLocation => {
  const source = node.getSourceFile();
  const start = source.getLineAndCharacterOfPosition(node.getStart(source));
  const end = source.getLineAndCharacterOfPosition(node.getEnd());
  return {
    file,
    line: start.line + 1,
    column: start.character + 1,
    endLine: end.line + 1,
    endColumn: end.character + 1
  };
};

export const walk = (node: ts.Node, visit: (node: ts.Node) => void) => {
  visit(node);
  ts.forEachChild(node, child => walk(child, visit));
};

export const stringValue = (node: ts.Node | undefined): string | null => {
  if (node && ts.isStringLiteralLike(node)) {
    return node.text;
  }
  return null;
};

export const numberValue = (node: ts.Node | undefined): number | null => {
  if (node && ts.isNumericLiteral(node)) {
    const value = Number(node.text);
    if (Number.isSafeInteger(value) && value >= 0) {
      return value;
    }
  }
  return null;
};

export const booleanValue = (node: ts.Node | undefined): boolean | null => {
  if (node?.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node?.kind === ts.SyntaxKind.FalseKeyword) return false;
  return null;
};

export const inlineFunction = (node: ts.Node | undefined): node is ts.ArrowFunction | ts.FunctionExpression => {
  return !!node && (ts.isArrowFunction(node) || ts.isFunctionExpression(node));
};

export const idOf = (node: ts.Node, file: string, prefix: string) => {
  return prefix + ':' + file + ':' + node.getStart();
};
