import { Check, Code2, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getReferenceCoverage, splitLines } from '../engine/selectors';
import type { TutorialDocument } from '../engine/types';
import type { ReferenceSelection } from './ReferencePane';

export interface SnippetPickerModalProps {
  doc: TutorialDocument;
  initialPath: string;
  initialSelection: ReferenceSelection | null;
  insertIndex: number;
  onInsert: (path: string, startLine: number, endLine: number) => void;
  onClose: () => void;
}

export function SnippetPickerModal({
  doc,
  initialPath,
  initialSelection,
  insertIndex,
  onInsert,
  onClose,
}: SnippetPickerModalProps) {
  const resolvedInitialPath =
    (initialSelection?.nonEmpty && doc.files[initialSelection.path]
      ? initialSelection.path
      : doc.files[initialPath]
        ? initialPath
        : doc.fileOrder[0]) || '';

  const [activePath, setActivePath] = useState<string>(resolvedInitialPath);

  const hasInitialRange =
    Boolean(initialSelection?.nonEmpty) && initialSelection?.path === resolvedInitialPath;

  const [selStart, setSelStart] = useState<number | null>(
    hasInitialRange && initialSelection ? initialSelection.start : null
  );
  const [selEnd, setSelEnd] = useState<number | null>(
    hasInitialRange && initialSelection ? initialSelection.end : null
  );
  // 'idle' = nothing selected, 'one' = waiting for second tap to extend range, 'range' = full range chosen
  const [phase, setPhase] = useState<'idle' | 'one' | 'range'>(
    hasInitialRange && initialSelection
      ? initialSelection.start === initialSelection.end
        ? 'one'
        : 'range'
      : 'idle'
  );

  const mouseDragRef = useRef<{ active: boolean; anchor: number; moved: boolean }>({
    active: false,
    anchor: 1,
    moved: false,
  });

  const file = doc.files[activePath] || doc.files[doc.fileOrder[0]];
  const lines = useMemo(() => (file ? splitLines(file.content) : []), [file]);
  const coverage = useMemo(
    () => (file ? getReferenceCoverage(doc, file.path) : []),
    [doc, file]
  );

  // Stop mouse dragging if pointer released anywhere on window
  useEffect(() => {
    const onPointerUp = () => {
      if (mouseDragRef.current.active) {
        const wasMoved = mouseDragRef.current.moved;
        mouseDragRef.current.active = false;
        if (wasMoved) {
          setPhase('range');
        }
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  if (!file) return null;

  const handleSwitchFile = (nextPath: string) => {
    setActivePath(nextPath);
    setSelStart(null);
    setSelEnd(null);
    setPhase('idle');
  };

  // Mouse drag-to-select (desktop only; touch uses native scroll + crisp taps!)
  const handleLinePointerDown = (lineNum: number, e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    // Allow Shift+click to extend range cleanly
    if (e.shiftKey && selStart !== null) {
      setSelStart(Math.min(selStart, lineNum));
      setSelEnd(Math.max(selStart, lineNum));
      setPhase('range');
      return;
    }
    mouseDragRef.current = { active: true, anchor: lineNum, moved: false };
  };

  const handleLinePointerEnter = (lineNum: number, e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || !mouseDragRef.current.active) return;
    const anchor = mouseDragRef.current.anchor;
    if (lineNum !== anchor) {
      mouseDragRef.current.moved = true;
    }
    setSelStart(Math.min(anchor, lineNum));
    setSelEnd(Math.max(anchor, lineNum));
  };

  // Universal tap/click handler (mobile & desktop)
  const handleLineClick = (lineNum: number, e: React.MouseEvent) => {
    // If this click was the end of a mouse drag across multiple lines, keep the dragged range
    if (mouseDragRef.current.moved) {
      mouseDragRef.current.moved = false;
      return;
    }
    if (e.shiftKey && selStart !== null) {
      setSelStart(Math.min(selStart, lineNum));
      setSelEnd(Math.max(selStart, lineNum));
      setPhase('range');
      return;
    }

    if (phase === 'idle' || selStart === null || selEnd === null) {
      setSelStart(lineNum);
      setSelEnd(lineNum);
      setPhase('one');
    } else if (phase === 'one') {
      if (lineNum === selStart) {
        // Tapping the same single line again clears selection
        setSelStart(null);
        setSelEnd(null);
        setPhase('idle');
      } else {
        setSelStart(Math.min(selStart, lineNum));
        setSelEnd(Math.max(selStart, lineNum));
        setPhase('range');
      }
    } else {
      // Starting a fresh selection from an existing multi-line range
      setSelStart(lineNum);
      setSelEnd(lineNum);
      setPhase('one');
    }
  };

  const clampedStart = selStart !== null ? Math.max(1, Math.min(selStart, lines.length)) : null;
  const clampedEnd =
    selEnd !== null && clampedStart !== null
      ? Math.max(clampedStart, Math.min(selEnd, lines.length))
      : null;
  const selectedCount =
    clampedStart !== null && clampedEnd !== null ? clampedEnd - clampedStart + 1 : 0;

  const positionLabel =
    insertIndex === 0
      ? 'at top of tutorial'
      : insertIndex >= doc.cellOrder.length
        ? 'at end of tutorial'
        : `at position #${insertIndex + 1}`;

  return (
    <div
      className="modal-backdrop snippet-picker-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Select lines for program snippet"
      onClick={onClose}
    >
      <div className="modal-card snippet-picker-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <Code2 size={17} color="var(--sync-accent)" />
            <div style={{ minWidth: 0 }}>
              <h3 className="modal-title">Select Lines to Insert</h3>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Insert linked snippet {positionLabel}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close line picker"
          >
            <X size={16} />
          </button>
        </div>

        {doc.fileOrder.length > 1 && (
          <div className="file-tabs" role="tablist">
            {doc.fileOrder.map((path) => (
              <button
                key={path}
                type="button"
                role="tab"
                aria-selected={path === file.path}
                className={`file-tab ${path === file.path ? 'active' : ''}`}
                onClick={() => handleSwitchFile(path)}
              >
                <Code2 size={13} />
                {path}
              </button>
            ))}
          </div>
        )}

        <div className={`snippet-picker-banner ${selectedCount > 0 ? 'has-selection' : ''}`}>
          {selectedCount === 0 ? (
            <span>
              <strong>Tap a start line</strong>, then <strong>tap an end line</strong> (or click &amp;
              drag on desktop) to pick code from <code>{file.path}</code>.
            </span>
          ) : phase === 'one' && clampedStart !== null ? (
            <span>
              Selected <strong>Line {clampedStart}</strong> in <code>{file.path}</code> — tap another
              line to extend the range, or insert now.
            </span>
          ) : (
            <span>
              Selected{' '}
              <strong>
                Lines {clampedStart}–{clampedEnd}
              </strong>{' '}
              ({selectedCount} lines) in <code>{file.path}</code> — tap any line to pick a different
              range.
            </span>
          )}
        </div>

        <div className="snippet-picker-code-scroll">
          <div className="snippet-picker-lines" role="listbox" aria-multiselectable="true">
            {lines.map((lineText, idx) => {
              const lineNum = idx + 1;
              const isSelected =
                clampedStart !== null &&
                clampedEnd !== null &&
                lineNum >= clampedStart &&
                lineNum <= clampedEnd;
              const isBoundary = lineNum === clampedStart || lineNum === clampedEnd;
              const cov = coverage[idx];

              return (
                <div
                  key={lineNum}
                  role="option"
                  aria-selected={isSelected}
                  className={`picker-line-row ${isSelected ? 'selected' : ''} ${
                    isBoundary ? 'boundary' : ''
                  }`}
                  onPointerDown={(e) => handleLinePointerDown(lineNum, e)}
                  onPointerEnter={(e) => handleLinePointerEnter(lineNum, e)}
                  onClick={(e) => handleLineClick(lineNum, e)}
                >
                  <span className="picker-line-check" aria-hidden="true">
                    {isSelected ? <Check size={12} /> : null}
                  </span>
                  <span className="picker-line-num">{lineNum}</span>
                  <span className="picker-line-chips">
                    {cov?.snippetNumbers.slice(0, 2).map((num) => (
                      <span
                        key={num}
                        className={`picker-cov-chip ${cov.hasFork ? 'forked' : ''}`}
                      >
                        S{num}
                      </span>
                    ))}
                  </span>
                  <span className="picker-line-code">{lineText || ' '}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="modal-footer snippet-picker-footer">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setSelStart(1);
                setSelEnd(lines.length);
                setPhase('range');
              }}
            >
              Select All
            </button>
            {selectedCount > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setSelStart(null);
                  setSelEnd(null);
                  setPhase('idle');
                }}
              >
                Clear
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button
              id="confirm-insert-snippet-btn"
              type="button"
              className="btn btn-sync btn-sm"
              disabled={clampedStart === null || clampedEnd === null}
              onClick={() => {
                if (clampedStart !== null && clampedEnd !== null) {
                  onInsert(file.path, clampedStart, clampedEnd);
                  onClose();
                }
              }}
            >
              <Plus size={14} />
              {selectedCount > 0
                ? `Insert L${clampedStart}${clampedEnd && clampedEnd > (clampedStart || 0) ? `–${clampedEnd}` : ''}`
                : 'Select lines first'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
