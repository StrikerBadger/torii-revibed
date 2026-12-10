export type Language = 'python' | 'javascript' | 'html' | 'css';

export type ChunkId = string;
export type ChunkVersionId = string;
export type SnippetId = string;
export type TextId = string;
export type OutputId = string;
export type CellId = string;

export interface ReferenceFile {
  path: string;
  language: Language;
  content: string;
}

/**
 * A Chunk represents a contiguous block of lines in a ReferenceFile.
 * versions[0] is ALWAYS the reference-synced version (linked to ReferenceFile).
 * versions[1..n] are localized forks created when an author toggles "Sync edits" OFF.
 */
export interface Chunk {
  id: ChunkId;
  path: string;
  /** 1-indexed start line in the ReferenceFile */
  startLine: number;
  versions: ChunkVersionId[];
}

export interface ChunkVersion {
  id: ChunkVersionId;
  chunkId: ChunkId;
  text: string;
  /** 0 = synced with Reference Implementation; >= 1 = localized fork */
  versionIndex: number;
  /** Optional label describing why this fork was created */
  label?: string;
}

/**
 * Reference to a ChunkVersion included in a Snippet cell.
 */
export interface SnippetChunkRef {
  chunkId: ChunkId;
  chunkVersionId: ChunkVersionId;
  /** Whether this snippet originally introduced this chunk version or repeats an earlier one */
  isRepeat?: boolean;
}

export interface Snippet {
  id: SnippetId;
  path: string;
  chunkRefs: SnippetChunkRef[];
  /** Optional short caption shown in the snippet header */
  title?: string;
}

export interface TextBlock {
  id: TextId;
  markdown: string;
  /** Optional visual callout variant for seminar exercises / flaw analyses */
  variant?: 'prose' | 'exercise' | 'flaw';
}

export type OutputKind = 'console' | 'html';

export interface OutputBlock {
  id: OutputId;
  /** The snippet cell ID immediately preceding (or associated with) this output */
  kind: OutputKind;
  /** Optional entry file path to execute (defaults to primary file) */
  entryPath?: string;
  /** Optional label, e.g., "Console Output" or "Live Canvas Preview" */
  label?: string;
}

export type CellType = 'text' | 'snippet' | 'output';

export interface Cell {
  id: CellId;
  type: CellType;
  contentId: string;
  hidden: boolean;
}

export interface TutorialMeta {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  badge: string;
  badgeTone: 'default' | 'study' | 'interactive' | 'warning';
  languageLabel: string;
  paperReference?: string;
  /** Default execution kind for outputs in this tutorial */
  defaultOutputKind: OutputKind;
  /** Entry file path to run when executing snapshots */
  entryPath: string;
}

export interface TutorialDocument {
  meta: TutorialMeta;
  files: Record<string, ReferenceFile>;
  fileOrder: string[];
  chunks: Record<ChunkId, Chunk>;
  chunkVersions: Record<ChunkVersionId, ChunkVersion>;
  snippets: Record<SnippetId, Snippet>;
  texts: Record<TextId, TextBlock>;
  outputs: Record<OutputId, OutputBlock>;
  cells: Record<CellId, Cell>;
  cellOrder: CellId[];
}

export interface ExecutionResult {
  stdout: string;
  stderr: string;
  html?: string;
  error?: string;
  durationMs: number;
  engine: 'mini-python' | 'pyodide' | 'javascript' | 'html-sandbox';
  timestamp: number;
}

export interface SnapshotLineInfo {
  lineNumber: number; // 1-indexed line in the assembled snapshot
  text: string;
  path: string;
  chunkId: ChunkId;
  chunkVersionId: ChunkVersionId;
  versionIndex: number;
  refLine: number; // 1-indexed line in reference file
  originSnippetCellId: CellId;
  originSnippetNumber: number; // 1-indexed snippet count
  isCurrentSnippet: boolean;
  isFromHiddenCell: boolean;
  isForked: boolean;
}

export interface AssembledFileSnapshot {
  path: string;
  language: Language;
  text: string;
  lines: SnapshotLineInfo[];
  chunkOrder: Array<{
    chunkId: ChunkId;
    chunkVersionId: ChunkVersionId;
    startLine: number; // 1-indexed in snapshot
    endLine: number;
    versionIndex: number;
    isCurrentSnippet: boolean;
    isFromHiddenCell: boolean;
    originSnippetNumber: number;
  }>;
}

export interface ProgramSnapshot {
  untilCellId: CellId;
  files: Record<string, AssembledFileSnapshot>;
  /** Lines present in the executable snapshot ONLY because of hidden cells */
  hiddenLineCount: number;
  /** Visible-only assembled code (what a reader typing only visible snippets gets!) */
  visibleOnlyFiles: Record<string, string>;
  hasHiddenDivergence: boolean;
  /** Duplicate lines that appeared in multiple snippets above this point and were deduplicated */
  deduplicatedChunkCount: number;
}

export interface ReferenceLineCoverage {
  lineNumber: number;
  chunkId: ChunkId | null;
  snippetCellIds: CellId[];
  snippetNumbers: number[];
  hasFork: boolean;
  onlyInHiddenCells: boolean;
}

export interface SnippetWarning {
  kind: 'fork-revert-trap' | 'hidden-dependency' | 'duplicate-dedup';
  message: string;
}
