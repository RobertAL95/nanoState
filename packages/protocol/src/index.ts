// El manifiesto describe posibilidades estáticas, nunca ejecuciones reales.
export type StateKind = 'transaction' | 'common' | 'consequence' | 'unclassified';
export type Resolution = 'resolved' | 'dynamic';
export type PropagationMode = 'silent' | 'all' | 'until' | 'dynamic';

export interface SourceLocation {
  file: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
}

export interface PropagationManifest {
  mode: PropagationMode;
  until: number | null;
  repeat: number | null;
  blocking: boolean | null;
  yieldEvery: number | null;
  hasContinuation: boolean | null;
  resolution: Resolution;
}

export interface TransitionManifest {
  id: string;
  sourceStateId: string | null;
  sourceSignalId: string | null;
  targetStateId: string | null;
  target: string;
  phase: 'effect' | 'continuation' | 'external';
  propagation: PropagationManifest;
  location: SourceLocation;
}

export interface SignalManifest {
  id: string;
  index: number | null;
  name: string;
  location: SourceLocation;
  resolution: Resolution;
  transitions: TransitionManifest[];
}

export interface StateManifest {
  id: string;
  name: string;
  binding: string;
  kind: StateKind;
  resolution: Resolution;
  location: SourceLocation;
  signals: SignalManifest[];
}

export interface GovernorManifest {
  id: string;
  name: string;
  resolution: Resolution;
  location: SourceLocation;
  states: StateManifest[];
}

export interface ScanDiagnostic {
  code: string;
  message: string;
  location: SourceLocation;
}

export interface Manifest {
  version: 1;
  governors: GovernorManifest[];
  externalTransitions: TransitionManifest[];
  diagnostics: ScanDiagnostic[];
}
