// El manifiesto describe posibilidades estáticas, nunca ejecuciones reales.
export type StateKind = 'transaction' | 'common' | 'consequence' | 'unclassified';
export type Resolution = 'resolved' | 'dynamic';
// Los índices internos son texto, no números decimales.
export type ManifestSignalIndex = number | `${number}.${number}`;
export type PublicationPolicy = 'on-success';
export type ConflictPolicy = 'strict' | 'priority' | 'dynamic';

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

export interface EmissionTargetManifest {
  stateId: string | null;
  name: string | null;
  resolution: Resolution;
}

// El orden del array conserva el orden de los argumentos de emit().
export interface EmissionManifest {
  id: string;
  mode: 'selected' | 'all-pending';
  phase: TransitionManifest['phase'];
  targets: EmissionTargetManifest[];
  resolution: Resolution;
  location: SourceLocation;
}

export interface ParallelManifest {
  id: string;
  indices: (number | null)[];
  signalIds: (string | null)[];
  conflictPolicy: ConflictPolicy;
  resolution: Resolution;
  location: SourceLocation;
}

export interface SignalManifest {
  id: string;
  index: ManifestSignalIndex | null;
  parentIndex: number | null;
  end: boolean | null;
  name: string;
  location: SourceLocation;
  resolution: Resolution;
  transitions: TransitionManifest[];
  emissions: EmissionManifest[];
}

export interface StateManifest {
  id: string;
  name: string;
  binding: string;
  kind: StateKind;
  resolution: Resolution;
  location: SourceLocation;
  signals: SignalManifest[];
  parallel: ParallelManifest[];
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
  version: 2;
  publication: PublicationPolicy;
  governors: GovernorManifest[];
  externalTransitions: TransitionManifest[];
  diagnostics: ScanDiagnostic[];
}
