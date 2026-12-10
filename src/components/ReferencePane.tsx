import { Code2, FileCode2, Link2, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { getReferenceCoverage } from '../engine/selectors';
import type { CellId, TutorialDocument } from '../engine/types';
import { CodeMirrorBox } from './CodeMirrorBox';

export interface ReferenceSelection {
  path: string;
  start: number;
  end: number;
  nonEmpty: boolean;
}

export interface ReferencePaneProps {
  doc: TutorialDocument;
  activePath: string;
  onSelectPath: (path: string) => void;
  onEditFile: (path: string, nextContent: string) => void;
  onAddSnippetFromSelection: (path: string, startLine: number, endLine: number) => void;
  onSelectionChange?: (sel: ReferenceSelection) => void;
  highlightedCellId: CellId | null;
  onJumpToCell: (cellId: CellId) => void;
  onHoverCell: (cellId: CellId | null) => void;
  theme: 'light' | 'dark';
}

export function ReferencePane({
  doc,
  activePath,
  onSelectPath,
  onEditFile,
  onAddSnippetFromSelection,
  onSelectionChange,
  highlightedCellId,
  onJumpToCell,
  onHoverCell,
  theme,
}: ReferencePaneProps) {
  const [selection, setSelection] = useState<{ start: number; end: number; nonEmpty: boolean }>({
    start: 1,
    end: 1,
    nonEmpty: false,
  });

  const activeFile = doc.files[activePath] || doc.files[doc.fileOrder[0]];
  const coverage = useMemo(
    () => (activeFile ? getReferenceCoverage(doc, activeFile.path) : []),
    [doc, activeFile]
  );

  // Highlight lines in Reference Implementation that belong to linked chunks or the currently hovered/selected snippet
  const lineClasses = useMemo(() => {
    const map: Record<number, string> = {};
    for (const cov of coverage) {
      if (highlightedCellId && cov.snippetCellIds.includes(highlightedCellId)) {
        map[cov.lineNumber] = 'cm-ref-highlighted-line';
      } else if (cov.hasFork) {
        map[cov.lineNumber] = 'cm-ref-forked-line';
      } else if (cov.snippetCellIds.length > 0) {
        map[cov.lineNumber] = 'cm-ref-linked-line';
      }
    }
    return map;
  }, [coverage, highlightedCellId]);

  const coveredCount = coverage.filter((c) => c.snippetCellIds.length > 0).length;
  const totalLines = coverage.length;

  if (!activeFile) return null;

  return (
    <section className="pane-left" data-tour="reference-pane" aria-label="Reference Implementation">
      <div className="pane-header">
        <div className="pane-header-title">
          <FileCode2 size={14} color="var(--torii-600)" />
          <span>Reference Implementation</span>
        </div>
        <span className="badge badge-default">
          {coveredCount}/{totalLines} lines linked
        </span>
      </div>

      <div className="file-tabs" role="tablist">
        {doc.fileOrder.map((path) => (
          <button
            key={path}
            type="button"
            role="tab"
            aria-selected={path === activeFile.path}
            className={`file-tab ${path === activeFile.path ? 'active' : ''}`}
            onClick={() => onSelectPath(path)}
          >
            <Code2 size={13} />
            {path}
          </button>
        ))}
      </div>

      <div
        className={`ref-selection-bar ${selection.nonEmpty ? '' : 'idle'}`}
        data-tour="add-snippet-bar"
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Link2 size={14} />
          {selection.nonEmpty ? (
            <span>
              Selected{' '}
              <strong>
                {selection.start === selection.end
                  ? `Line ${selection.start}`
                  : `Lines ${selection.start}–${selection.end}`}
              </strong>{' '}
              in <code>{activeFile.path}</code>
            </span>
          ) : (
            <span>Highlight lines below to extract a linked snippet — or edit directly to propagate</span>
          )}
        </div>
        <button
          id="add-snippet-from-ref-btn"
          type="button"
          className={`btn btn-sm ${selection.nonEmpty ? 'btn-sync' : ''}`}
          onClick={() => onAddSnippetFromSelection(activeFile.path, selection.start, selection.end)}
          title="Create a new linked snippet in the tutorial from the selected lines"
        >
          <Plus size={13} />
          Add Snippet
        </button>
      </div>

      <div className="ref-editor-scroll">
        <div className="ref-coverage-rail" title="Click a badge to jump to the linked snippet in the tutorial">
          {coverage.map((cov) => (
            <div key={cov.lineNumber} className="ref-coverage-row">
              {cov.snippetNumbers.slice(0, 2).map((num, i) => {
                const cellId = cov.snippetCellIds[i];
                return (
                  <button
                    key={`${cov.lineNumber}-${cellId}`}
                    type="button"
                    className={`coverage-chip ${cov.hasFork ? 'forked' : ''} ${cov.onlyInHiddenCells ? 'hidden-only' : ''}`}
                    title={`Linked to Snippet #${num}${cov.onlyInHiddenCells ? ' (Hidden cell)' : ''}${cov.hasFork ? ' (Has localized fork)' : ''} — click to jump`}
                    onClick={() => onJumpToCell(cellId)}
                    onMouseEnter={() => onHoverCell(cellId)}
                    onMouseLeave={() => onHoverCell(null)}
                  >
                    S{num}
                  </button>
                );
              })}
              {cov.snippetNumbers.length > 2 && (
                <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>+</span>
              )}
            </div>
          ))}
        </div>

        <div className="ref-editor-body">
          <CodeMirrorBox
            key={activeFile.path}
            value={activeFile.content}
            language={activeFile.language}
            theme={theme}
            showLineNumbers={true}
            lineClasses={lineClasses}
            onChange={(next) => onEditFile(activeFile.path, next)}
            onSelectionLinesChange={(start, end, nonEmpty) => {
              setSelection({ start, end, nonEmpty });
              onSelectionChange?.({ path: activeFile.path, start, end, nonEmpty });
            }}
          />
        </div>
      </div>

      <div className="ref-footer">
        <div className="coverage-legend">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--sync-accent)' }} />
            Synced
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--fork-accent)' }} />
            Forked
          </span>
          <span className="legend-item">
            <span
              className="legend-swatch"
              style={{
                background: 'var(--bg-surface-muted)',
                border: '1px dashed var(--border-strong)',
              }}
            />
            Hidden
          </span>
        </div>
        <span>Edits propagate live →</span>
      </div>
    </section>
  );
}
