import { BookOpen, Code2, Eye, EyeOff, Plus, Type, X } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import {
  getProgramSnapshot,
  getSnippetDisplay,
  getSnippetNumberMap,
  splitLines,
} from '../engine/selectors';
import type {
  CellId,
  ExecutionResult,
  OutputKind,
  SnippetId,
  TutorialDocument,
} from '../engine/types';
import { OutputCell } from './OutputCell';
import type { ReferenceSelection } from './ReferencePane';
import { SnippetCell } from './SnippetCell';
import { TextCell } from './TextCell';

export interface TutorialPaneProps {
  doc: TutorialDocument;
  activeRefPath: string;
  refSelection: ReferenceSelection | null;
  executionResults: Record<CellId, ExecutionResult>;
  selectedCellId: CellId | null;
  highlightedCellId: CellId | null;
  theme: 'light' | 'dark';
  onSelectCell: (cellId: CellId) => void;
  onHoverCell: (cellId: CellId | null) => void;
  onFocusFile: (path: string) => void;
  onAddTextCellAt: (insertIndex: number) => void;
  onAddSnippetAt: (insertIndex: number, path: string, startLine: number, endLine: number) => void;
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

interface InsertBetweenSlotProps {
  insertIndex: number;
  doc: TutorialDocument;
  activeRefPath: string;
  refSelection: ReferenceSelection | null;
  isOpen: boolean;
  onOpenPicker: () => void;
  onClosePicker: () => void;
  onAddText: () => void;
  onAddSnippet: (path: string, startLine: number, endLine: number) => void;
  alwaysVisible?: boolean;
}

function InsertBetweenSlot({
  insertIndex,
  doc,
  activeRefPath,
  refSelection,
  isOpen,
  onOpenPicker,
  onClosePicker,
  onAddText,
  onAddSnippet,
  alwaysVisible = false,
}: InsertBetweenSlotProps) {
  const defaultPath =
    (refSelection?.nonEmpty && doc.files[refSelection.path] ? refSelection.path : activeRefPath) ||
    doc.fileOrder[0] ||
    '';
  const [pickedPath, setPickedPath] = useState<string>(defaultPath);
  const [startLine, setStartLine] = useState<number>(
    refSelection?.nonEmpty ? refSelection.start : 1
  );
  const [endLine, setEndLine] = useState<number>(refSelection?.nonEmpty ? refSelection.end : 3);

  const effectivePath = doc.files[pickedPath] ? pickedPath : doc.fileOrder[0] || '';
  const file = doc.files[effectivePath];
  const lines = useMemo(() => (file ? splitLines(file.content) : []), [file]);
  const maxLine = Math.max(1, lines.length);

  const clampedStart = Math.max(1, Math.min(startLine, maxLine));
  const clampedEnd = Math.max(clampedStart, Math.min(endLine, maxLine));
  const previewLines = lines.slice(clampedStart - 1, clampedEnd);

  const handleOpenSnippetPicker = () => {
    const nextPath =
      (refSelection?.nonEmpty && doc.files[refSelection.path]
        ? refSelection.path
        : activeRefPath) ||
      doc.fileOrder[0] ||
      '';
    const f = doc.files[nextPath];
    const total = f ? Math.max(1, splitLines(f.content).length) : 1;
    setPickedPath(nextPath);
    if (refSelection?.nonEmpty && refSelection.path === nextPath) {
      setStartLine(Math.max(1, Math.min(refSelection.start, total)));
      setEndLine(Math.max(1, Math.min(refSelection.end, total)));
    } else {
      setStartLine(1);
      setEndLine(Math.min(4, total));
    }
    onOpenPicker();
  };

  return (
    <div
      className={`insert-slot ${alwaysVisible ? 'always-visible' : ''} ${isOpen ? 'picker-open' : ''}`}
      data-insert-index={insertIndex}
    >
      {!isOpen ? (
        <div className="insert-slot-bar">
          <span className="insert-slot-line" />
          <div className="insert-slot-actions">
            <button
              type="button"
              className="insert-slot-btn"
              onClick={onAddText}
              title="Insert a Markdown text block here"
            >
              <Type size={12} />
              <span>+ Text</span>
            </button>
            <button
              type="button"
              className="insert-slot-btn snippet-btn"
              onClick={handleOpenSnippetPicker}
              title={
                refSelection?.nonEmpty
                  ? `Insert linked snippet from ${refSelection.path} L${refSelection.start}–${refSelection.end}`
                  : 'Insert a linked program snippet from the Reference Implementation'
              }
            >
              <Code2 size={12} />
              <span>
                + Snippet
                {refSelection?.nonEmpty
                  ? ` (L${refSelection.start}${refSelection.end > refSelection.start ? `–${refSelection.end}` : ''})`
                  : ''}
              </span>
            </button>
          </div>
          <span className="insert-slot-line" />
        </div>
      ) : (
        <div className="inline-snippet-picker" onClick={(e) => e.stopPropagation()}>
          <div className="inline-snippet-picker-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
              <Code2 size={14} color="var(--sync-accent)" />
              <span>Insert Linked Program Snippet</span>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={onClosePicker}
              aria-label="Cancel snippet insertion"
            >
              <X size={14} />
            </button>
          </div>

          <div className="inline-snippet-controls">
            <label className="inline-field">
              <span>File</span>
              <select
                value={effectivePath}
                onChange={(e) => {
                  const next = e.target.value;
                  setPickedPath(next);
                  const nextTotal = doc.files[next]
                    ? Math.max(1, splitLines(doc.files[next].content).length)
                    : 1;
                  setStartLine(1);
                  setEndLine(Math.min(4, nextTotal));
                }}
              >
                {doc.fileOrder.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-field narrow">
              <span>From L</span>
              <input
                type="number"
                min={1}
                max={maxLine}
                value={startLine}
                onChange={(e) => {
                  const v = Math.max(1, Math.min(Number(e.target.value) || 1, maxLine));
                  setStartLine(v);
                  if (v > endLine) setEndLine(v);
                }}
              />
            </label>

            <label className="inline-field narrow">
              <span>To L</span>
              <input
                type="number"
                min={clampedStart}
                max={maxLine}
                value={endLine}
                onChange={(e) => {
                  const v = Math.max(clampedStart, Math.min(Number(e.target.value) || clampedStart, maxLine));
                  setEndLine(v);
                }}
              />
            </label>

            <button
              type="button"
              className="btn btn-sync btn-sm"
              style={{ marginLeft: 'auto' }}
              onClick={() => {
                onAddSnippet(effectivePath, clampedStart, clampedEnd);
                onClosePicker();
              }}
            >
              <Plus size={13} />
              Insert L{clampedStart}
              {clampedEnd > clampedStart ? `–${clampedEnd}` : ''}
            </button>
          </div>

          <pre className="inline-snippet-preview">
            {previewLines.map((ln, i) => (
              <div key={i} className="inline-preview-row">
                <span className="inline-preview-ln">{clampedStart + i}</span>
                <span>{ln || ' '}</span>
              </div>
            ))}
          </pre>
        </div>
      )}
    </div>
  );
}

export function TutorialPane({
  doc,
  activeRefPath,
  refSelection,
  executionResults,
  selectedCellId,
  highlightedCellId,
  theme,
  onSelectCell,
  onHoverCell,
  onFocusFile,
  onAddTextCellAt,
  onAddSnippetAt,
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
  const [openPickerIndex, setOpenPickerIndex] = useState<number | null>(null);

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
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span className="pane-header-title">
            <BookOpen size={14} color="var(--torii-600)" />
            <span>Tutorial Editor</span>
          </span>
          <span className="badge badge-default hide-xs">
            {snippetCount} snippets · {outputCount} outputs
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            id="add-text-cell-btn"
            type="button"
            className="btn btn-sm"
            onClick={() => onAddTextCellAt(doc.cellOrder.length)}
          >
            <Type size={13} />
            Add Text
          </button>
          <button
            id="add-snippet-toolbar-btn"
            type="button"
            className="btn btn-sm btn-sync"
            onClick={() => setOpenPickerIndex(doc.cellOrder.length)}
          >
            <Code2 size={13} />
            Add Snippet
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

          {doc.cellOrder.length === 0 ? (
            <>
              <div className="empty-tutorial-card">
                <h3>Blank Tutorial Workspace</h3>
                <p>
                  Write your Reference Implementation in <code>{doc.meta.entryPath}</code>, then
                  insert prose or linked code snippets right below.
                </p>
              </div>
              <InsertBetweenSlot
                insertIndex={0}
                doc={doc}
                activeRefPath={activeRefPath}
                refSelection={refSelection}
                isOpen={openPickerIndex === 0}
                onOpenPicker={() => setOpenPickerIndex(0)}
                onClosePicker={() => setOpenPickerIndex(null)}
                onAddText={() => onAddTextCellAt(0)}
                onAddSnippet={(p, s, e) => onAddSnippetAt(0, p, s, e)}
                alwaysVisible
              />
            </>
          ) : (
            <>
              {/* Slot before first cell */}
              <InsertBetweenSlot
                insertIndex={0}
                doc={doc}
                activeRefPath={activeRefPath}
                refSelection={refSelection}
                isOpen={openPickerIndex === 0}
                onOpenPicker={() => setOpenPickerIndex(0)}
                onClosePicker={() => setOpenPickerIndex(null)}
                onAddText={() => onAddTextCellAt(0)}
                onAddSnippet={(p, s, e) => onAddSnippetAt(0, p, s, e)}
              />

              {doc.cellOrder.map((cellId, idx) => {
                const cell = doc.cells[cellId];
                if (!cell) return null;

                const isSelected = selectedCellId === cellId;
                const isHighlighted = highlightedCellId === cellId;
                const isDragOver = dragOverIndex === idx && dragCellId !== cellId;
                const slotAfterIndex = idx + 1;

                return (
                  <Fragment key={cellId}>
                    {cell.hidden ? (
                      <div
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
                                Hidden{' '}
                                {cell.type === 'snippet'
                                  ? `Snippet S${snippetNumberMap[cellId]}`
                                  : cell.type}
                              </strong>
                              {cell.type === 'snippet' && doc.snippets[cell.contentId]?.title
                                ? ` — ${doc.snippets[cell.contentId].title}`
                                : ''}
                              {cell.type === 'snippet'
                                ? ' (excluded from reader view, still executed in snapshots)'
                                : ''}
                            </span>
                          </div>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontWeight: 600,
                            }}
                          >
                            <Eye size={13} />
                            Reveal
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div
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
                    )}

                    {/* Hover-reveal insert slot between EVERY cell (and always visible after last cell) */}
                    <InsertBetweenSlot
                      insertIndex={slotAfterIndex}
                      doc={doc}
                      activeRefPath={activeRefPath}
                      refSelection={refSelection}
                      isOpen={openPickerIndex === slotAfterIndex}
                      onOpenPicker={() => setOpenPickerIndex(slotAfterIndex)}
                      onClosePicker={() => setOpenPickerIndex(null)}
                      onAddText={() => onAddTextCellAt(slotAfterIndex)}
                      onAddSnippet={(p, s, e) => onAddSnippetAt(slotAfterIndex, p, s, e)}
                      alwaysVisible={idx === doc.cellOrder.length - 1}
                    />
                  </Fragment>
                );
              })}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
