import {
  ArrowDown,
  ArrowUp,
  Code2,
  EyeOff,
  GitFork,
  GripVertical,
  Layers,
  Link2,
  Play,
  RotateCcw,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { getProgramSnapshot, getSnippetDisplay } from '../engine/selectors';
import type { Cell, CellId, OutputKind, SnippetId, TutorialDocument } from '../engine/types';
import { CodeMirrorBox } from './CodeMirrorBox';

export interface SnippetCellProps {
  doc: TutorialDocument;
  cell: Cell;
  snippetNumber: number;
  index: number;
  totalCells: number;
  isFirstVisibleSnippet: boolean;
  isFirstForkedSnippet: boolean;
  theme: 'light' | 'dark';
  onEditSnippet: (snippetId: SnippetId, nextText: string) => void;
  onForkSnippet: (snippetId: SnippetId) => void;
  onMergeSnippet: (snippetId: SnippetId, strategy: 'merge' | 'discard') => void;
  onRevertToRef: (snippetId: SnippetId) => void;
  onAddOutput: (afterCellId: CellId, kind: OutputKind) => void;
  onHide: (cellId: CellId) => void;
  onDelete: (cellId: CellId) => void;
  onMove: (cellId: CellId, targetIndex: number) => void;
  onFocusFile: (path: string) => void;
}

export function SnippetCell({
  doc,
  cell,
  snippetNumber,
  index,
  totalCells,
  isFirstVisibleSnippet,
  isFirstForkedSnippet,
  theme,
  onEditSnippet,
  onForkSnippet,
  onMergeSnippet,
  onRevertToRef,
  onAddOutput,
  onHide,
  onDelete,
  onMove,
  onFocusFile,
}: SnippetCellProps) {
  const [viewMode, setViewMode] = useState<'snippet' | 'snapshot'>('snippet');
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false);

  const snippet = doc.snippets[cell.contentId];
  const display = useMemo(
    () => getSnippetDisplay(doc, cell.contentId),
    [doc, cell.contentId]
  );
  const snapshot = useMemo(
    () => (viewMode === 'snapshot' ? getProgramSnapshot(doc, cell.id) : null),
    [doc, cell.id, viewMode]
  );

  if (!snippet) return null;
  const refFile = doc.files[snippet.path];
  const language = refFile?.language || 'python';
  const firstRefLine = display.lines[0]?.refLine || 1;
  const snapFile = snapshot?.files[snippet.path];

  const handleToggleSync = () => {
    if (!display.isForked) {
      onForkSnippet(snippet.id);
    } else if (!display.differsFromReference) {
      onMergeSnippet(snippet.id, 'discard');
    } else {
      setMergeDialogOpen(true);
    }
  };

  return (
    <div
      className="cell-card"
      data-tour={
        isFirstVisibleSnippet
          ? 'linked-snippet'
          : isFirstForkedSnippet
            ? 'forked-snippet'
            : undefined
      }
    >
      <div className="snippet-header">
        <div className="snippet-header-left">
          <span className="drag-handle" title="Drag to reorder cell">
            <GripVertical size={13} />
          </span>
          <span className="snippet-index-pill">S{snippetNumber}</span>
          <button
            type="button"
            className="snippet-file-pill"
            onClick={(e) => {
              e.stopPropagation();
              onFocusFile(snippet.path);
            }}
            title="Show this file in Reference Implementation"
            style={{ cursor: 'pointer' }}
          >
            {snippet.path} · {display.lineSpanLabel}
          </button>
          {snippet.title && <span className="snippet-title-text">{snippet.title}</span>}
          {display.hasRepeatedChunks && !display.isForked && (
            <span
              className="badge badge-study"
              title="Repeats lines from an earlier snippet — Torii deduplicates them at execution time"
            >
              Repeated · Deduped
            </span>
          )}
        </div>

        <div className="snippet-header-right">
          <div
            className="segmented-tabs"
            role="tablist"
            aria-label="View snippet or program snapshot"
            data-tour={isFirstVisibleSnippet ? 'snapshot-tabs' : undefined}
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'snippet'}
              className={`segmented-tab ${viewMode === 'snippet' ? 'active' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setViewMode('snippet');
              }}
            >
              <Code2 size={12} />
              Snippet
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'snapshot'}
              className={`segmented-tab ${viewMode === 'snapshot' ? 'active' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setViewMode('snapshot');
              }}
            >
              <Layers size={12} />
              Program Snapshot
            </button>
          </div>
        </div>
      </div>

      {/* Sync / Fork Status Bar */}
      <div
        className={`sync-toggle-bar ${display.isForked ? 'forked' : ''}`}
        data-tour={isFirstForkedSnippet ? 'sync-toggle' : undefined}
      >
        <div className="sync-status-info">
          {display.isForked ? (
            <>
              <GitFork size={13} />
              <span>
                <strong>Localized Fork</strong> — edits apply from S{snippetNumber} onward (decoupled from reference)
              </span>
            </>
          ) : (
            <>
              <Link2 size={13} />
              <span>
                <strong>Synced</strong> — edits propagate live to <code>{snippet.path}</code>
                {display.isSharedWithOtherSnippets ? ' & linked copies' : ''}
              </span>
            </>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {display.isForked && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={(e) => {
                e.stopPropagation();
                onRevertToRef(snippet.id);
              }}
              title="Create a new version matching the Reference Implementation from this step onward"
            >
              <RotateCcw size={12} />
              Revert to Ref
            </button>
          )}
          <label
            className="switch-label"
            onClick={(e) => {
              e.stopPropagation();
              handleToggleSync();
            }}
            title={
              display.isForked
                ? 'Turn ON to merge or discard localized changes and re-sync'
                : 'Turn OFF to fork this snippet for a localized change (only affects code below)'
            }
          >
            <span>Sync edits</span>
            <button
              type="button"
              role="switch"
              aria-checked={!display.isForked}
              className={`switch-track ${!display.isForked ? 'on' : ''}`}
            >
              <span className="switch-thumb" />
            </button>
          </label>
        </div>
      </div>

      {/* Code Body: Snippet vs Program Snapshot */}
      {viewMode === 'snippet' ? (
        <div className="snippet-code-body">
          <CodeMirrorBox
            value={display.text}
            language={language}
            theme={theme}
            showLineNumbers={true}
            firstLineNumber={firstRefLine}
            onChange={(nextText) => onEditSnippet(snippet.id, nextText)}
          />
        </div>
      ) : (
        <div className="snapshot-view">
          <div className="snapshot-banner">
            <span>
              <strong>Simulated Reader Program</strong> assembled up to S{snippetNumber} (ordered by{' '}
              <code>{snippet.path}</code> lines, deduplicated)
            </span>
            <span style={{ display: 'inline-flex', gap: 8, fontSize: 11 }}>
              <span style={{ color: 'var(--sync-text)' }}>■ This snippet</span>
              <span style={{ color: 'var(--text-muted)' }}>■ Earlier snippets</span>
              {snapshot && snapshot.hiddenLineCount > 0 && (
                <span style={{ color: 'var(--fork-text)' }}>
                  ■ Hidden cell ({snapshot.hiddenLineCount}L)
                </span>
              )}
            </span>
          </div>

          {snapFile && snapFile.lines.length > 0 ? (
            snapFile.lines.map((line) => (
              <div
                key={`${line.lineNumber}-${line.chunkVersionId}`}
                className={`snapshot-line ${
                  line.isFromHiddenCell
                    ? 'from-hidden'
                    : line.isCurrentSnippet
                      ? 'current'
                      : 'past'
                }`}
              >
                <span className="snapshot-ln">{line.lineNumber}</span>
                <span className="snapshot-code">{line.text || ' '}</span>
                <span className="snapshot-prov">
                  <span>S{line.originSnippetNumber}</span>
                  <span>· L{line.refLine}</span>
                  {line.isFromHiddenCell && (
                    <span className="badge badge-warning" style={{ padding: '0 5px', fontSize: 9.5 }}>
                      Hidden
                    </span>
                  )}
                  {line.isForked && (
                    <span className="badge badge-warning" style={{ padding: '0 5px', fontSize: 9.5 }}>
                      Fork v{line.versionIndex + 1}
                    </span>
                  )}
                </span>
              </div>
            ))
          ) : (
            <div style={{ padding: '12px 16px', color: 'var(--text-muted)' }}>
              No lines assembled in snapshot yet.
            </div>
          )}
        </div>
      )}

      {/* Footer Action Bar */}
      <div className="snippet-footer">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={(e) => {
              e.stopPropagation();
              onAddOutput(cell.id, 'console');
            }}
            title="Insert a live Console Output below this snippet"
          >
            <Terminal size={12} color="var(--output-accent)" />
            + Console Output
          </button>
          {(language === 'html' || language === 'javascript' || doc.meta.defaultOutputKind === 'html') && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={(e) => {
                e.stopPropagation();
                onAddOutput(cell.id, 'html');
              }}
              title="Insert a live HTML Preview below this snippet"
            >
              <Play size={12} color="var(--output-accent)" />
              + Live Preview
            </button>
          )}
        </div>

        <div className="cell-controls-bar">
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            disabled={index === 0}
            onClick={(e) => {
              e.stopPropagation();
              onMove(cell.id, index - 1);
            }}
            title="Move snippet up"
          >
            <ArrowUp size={13} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            disabled={index === totalCells - 1}
            onClick={(e) => {
              e.stopPropagation();
              onMove(cell.id, index + 1);
            }}
            title="Move snippet down"
          >
            <ArrowDown size={13} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={(e) => {
              e.stopPropagation();
              onHide(cell.id);
            }}
            title="Hide snippet from readers (still executes in snapshots!)"
          >
            <EyeOff size={13} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(cell.id);
            }}
            title="Delete snippet cell"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {/* Merge / Discard Dialog (faithful to LinkToggle.tsx in andrewhead/torii) */}
      {mergeDialogOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            e.stopPropagation();
            setMergeDialogOpen(false);
          }}
        >
          <div className="modal-card compact" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Merge localized changes?</h3>
            </div>
            <div className="modal-body">
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: 'var(--text-secondary)' }}>
                To re-enable <strong>Sync edits</strong> on Snippet <strong>S{snippetNumber}</strong>,
                you must either <strong>merge</strong> your localized changes back into the earlier
                synced code (and Reference Implementation) or <strong>discard</strong> them.
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setMergeDialogOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onMergeSnippet(snippet.id, 'discard');
                  setMergeDialogOpen(false);
                }}
              >
                Discard Changes
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  onMergeSnippet(snippet.id, 'merge');
                  setMergeDialogOpen(false);
                }}
              >
                Merge into Synced Code
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
