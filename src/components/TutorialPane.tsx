import { BookOpen, Eye, EyeOff, Plus, Type } from 'lucide-react';
import { useMemo, useState } from 'react';
import { getProgramSnapshot, getSnippetDisplay, getSnippetNumberMap } from '../engine/selectors';
import type {
  CellId,
  ExecutionResult,
  OutputKind,
  SnippetId,
  TutorialDocument,
} from '../engine/types';
import { OutputCell } from './OutputCell';
import { SnippetCell } from './SnippetCell';
import { TextCell } from './TextCell';

export interface TutorialPaneProps {
  doc: TutorialDocument;
  executionResults: Record<CellId, ExecutionResult>;
  selectedCellId: CellId | null;
  highlightedCellId: CellId | null;
  theme: 'light' | 'dark';
  onSelectCell: (cellId: CellId) => void;
  onHoverCell: (cellId: CellId | null) => void;
  onFocusFile: (path: string) => void;
  onAddTextCell: () => void;
  onUpdateText: (textId: string, markdown: string) => void;
  onEditSnippet: (snippetId: SnippetId, nextText: string) => void;
  onForkSnippet: (snippetId: SnippetId) => void;
  onMergeSnippet: (snippetId: SnippetId, strategy: 'merge' | 'discard') => void;
  onRevertToRef: (snippetId: SnippetId) => void;
  onAddOutput: (afterCellId: CellId, kind: OutputKind) => void;
  onRerunOutput: (cellId: CellId) => void;
  onToggleHide: (cellId: CellId) => void;
  onDeleteCell: (cellId: CellId) => void;
  onMoveCell: (cellId: CellId, targetIndex: number) => void;
}

export function TutorialPane({
  doc,
  executionResults,
  selectedCellId,
  highlightedCellId,
  theme,
  onSelectCell,
  onHoverCell,
  onFocusFile,
  onAddTextCell,
  onUpdateText,
  onEditSnippet,
  onForkSnippet,
  onMergeSnippet,
  onRevertToRef,
  onAddOutput,
  onRerunOutput,
  onToggleHide,
  onDeleteCell,
  onMoveCell,
}: TutorialPaneProps) {
  const [dragCellId, setDragCellId] = useState<CellId | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const snippetNumberMap = useMemo(() => getSnippetNumberMap(doc), [doc]);

  // Identify tour anchor cells deterministically
  const tourTargets = useMemo(() => {
    let firstHidden: CellId | null = null;
    let firstVisibleSnippet: CellId | null = null;
    let firstForkedSnippet: CellId | null = null;
    let firstOutput: CellId | null = null;

    for (const cid of doc.cellOrder) {
      const c = doc.cells[cid];
      if (!c) continue;
      if (c.hidden && !firstHidden) firstHidden = cid;
      if (c.type === 'snippet' && !c.hidden) {
        if (!firstVisibleSnippet) firstVisibleSnippet = cid;
        const disp = getSnippetDisplay(doc, c.contentId);
        if (disp.isForked && !firstForkedSnippet) firstForkedSnippet = cid;
      }
      if (c.type === 'output' && !c.hidden && !firstOutput) firstOutput = cid;
    }
    return { firstHidden, firstVisibleSnippet, firstForkedSnippet, firstOutput };
  }, [doc]);

  const snippetCount = Object.keys(doc.snippets).length;
  const outputCount = Object.keys(doc.outputs).length;

  return (
    <main className="pane-right" data-tour="tutorial-pane" aria-label="Tutorial Editor">
      <div className="tutorial-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="pane-header-title">
            <BookOpen size={14} color="var(--torii-600)" />
            <span>WYSIWYG Tutorial Editor</span>
          </span>
          <span className="badge badge-default">
            {snippetCount} snippets · {outputCount} live outputs
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            id="add-text-cell-btn"
            type="button"
            className="btn btn-sm"
            onClick={onAddTextCell}
          >
            <Type size={13} />
            Add Text
          </button>
        </div>
      </div>

      <div className="tutorial-scroll">
        <div className="tutorial-doc-container">
          <div className="tutorial-hero">
            <div className="tutorial-hero-meta">
              <span className={`badge badge-${doc.meta.badgeTone}`}>{doc.meta.badge}</span>
              <span className="badge badge-default">{doc.meta.languageLabel}</span>
            </div>
            <h1>{doc.meta.title}</h1>
            <p className="tutorial-hero-sub">{doc.meta.subtitle}</p>
            {doc.meta.paperReference && (
              <div className="tutorial-hero-citation">
                <span>Paper context:</span>
                <strong>{doc.meta.paperReference}</strong>
              </div>
            )}
          </div>

          {doc.cellOrder.length === 0 && (
            <div className="empty-tutorial-card">
              <h3>Blank Tutorial Workspace</h3>
              <p>
                Write your Reference Implementation in <code>{doc.meta.entryPath}</code> on the
                left, highlight any lines, and click <strong>+ Add Snippet</strong> — or add prose
                below to start composing your tutorial.
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={onAddTextCell}>
                  <Plus size={13} />
                  Add First Text Block
                </button>
              </div>
            </div>
          )}

          {doc.cellOrder.map((cellId, idx) => {
            const cell = doc.cells[cellId];
            if (!cell) return null;

            const isSelected = selectedCellId === cellId;
            const isHighlighted = highlightedCellId === cellId;
            const isDragOver = dragOverIndex === idx && dragCellId !== cellId;

            if (cell.hidden) {
              const snippetNum = snippetNumberMap[cellId];
              const hiddenSnippet = cell.type === 'snippet' ? doc.snippets[cell.contentId] : null;
              return (
                <div
                  key={cellId}
                  id={`cell-${cellId}`}
                  className={`cell-wrapper ${isHighlighted ? 'highlighted' : ''}`}
                  data-tour={tourTargets.firstHidden === cellId ? 'hidden-cell' : undefined}
                  onMouseEnter={() => onHoverCell(cellId)}
                  onMouseLeave={() => onHoverCell(null)}
                >
                  <div
                    className="hidden-cell-bar"
                    onClick={() => onToggleHide(cellId)}
                    title="Click to reveal hidden cell"
                  >
                    <div className="hidden-cell-left">
                      <EyeOff size={14} />
                      <span>
                        <strong>
                          Hidden {cell.type === 'snippet' ? `Snippet S${snippetNum}` : cell.type}
                        </strong>
                        {hiddenSnippet?.title ? ` — ${hiddenSnippet.title}` : ''}
                        {cell.type === 'snippet'
                          ? ' (excluded from reader view, still executed in snapshots)'
                          : ''}
                      </span>
                    </div>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600 }}>
                      <Eye size={13} />
                      Reveal
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={cellId}
                id={`cell-${cellId}`}
                draggable
                onDragStart={() => setDragCellId(cellId)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverIndex(idx);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragCellId && dragCellId !== cellId) {
                    onMoveCell(dragCellId, idx);
                  }
                  setDragCellId(null);
                  setDragOverIndex(null);
                }}
                onDragEnd={() => {
                  setDragCellId(null);
                  setDragOverIndex(null);
                }}
                className={`cell-wrapper ${isSelected ? 'selected' : ''} ${
                  isHighlighted ? 'highlighted' : ''
                } ${isDragOver ? 'drag-over' : ''}`}
                onClick={() => onSelectCell(cellId)}
                onMouseEnter={() => onHoverCell(cellId)}
                onMouseLeave={() => onHoverCell(null)}
              >
                {cell.type === 'text' && doc.texts[cell.contentId] && (
                  <TextCell
                    cell={cell}
                    block={doc.texts[cell.contentId]}
                    index={idx}
                    totalCells={doc.cellOrder.length}
                    onUpdate={onUpdateText}
                    onHide={onToggleHide}
                    onDelete={onDeleteCell}
                    onMove={onMoveCell}
                  />
                )}

                {cell.type === 'snippet' && doc.snippets[cell.contentId] && (
                  <SnippetCell
                    doc={doc}
                    cell={cell}
                    snippetNumber={snippetNumberMap[cellId] || 1}
                    index={idx}
                    totalCells={doc.cellOrder.length}
                    isFirstVisibleSnippet={tourTargets.firstVisibleSnippet === cellId}
                    isFirstForkedSnippet={tourTargets.firstForkedSnippet === cellId}
                    theme={theme}
                    onEditSnippet={onEditSnippet}
                    onForkSnippet={onForkSnippet}
                    onMergeSnippet={onMergeSnippet}
                    onRevertToRef={onRevertToRef}
                    onAddOutput={onAddOutput}
                    onHide={onToggleHide}
                    onDelete={onDeleteCell}
                    onMove={onMoveCell}
                    onFocusFile={onFocusFile}
                  />
                )}

                {cell.type === 'output' && doc.outputs[cell.contentId] && (
                  <OutputCell
                    cell={cell}
                    output={doc.outputs[cell.contentId]}
                    snapshot={getProgramSnapshot(doc, cellId)}
                    result={executionResults[cellId]}
                    index={idx}
                    totalCells={doc.cellOrder.length}
                    isFirstOutput={tourTargets.firstOutput === cellId}
                    onRerun={onRerunOutput}
                    onHide={onToggleHide}
                    onDelete={onDeleteCell}
                    onMove={onMoveCell}
                  />
                )}
              </div>
            );
          })}

          <div style={{ display: 'flex', justifyContent: 'center', gap: 10, paddingTop: 12 }}>
            <button type="button" className="btn" onClick={onAddTextCell}>
              <Plus size={14} />
              Add Text Block
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
