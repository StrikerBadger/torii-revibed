import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  EyeOff,
  Globe,
  GripVertical,
  RefreshCw,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Cell, ExecutionResult, OutputBlock, ProgramSnapshot } from '../engine/types';

export interface OutputCellProps {
  cell: Cell;
  output: OutputBlock;
  snapshot: ProgramSnapshot;
  result?: ExecutionResult;
  index: number;
  totalCells: number;
  isFirstOutput: boolean;
  onRerun: (cellId: string) => void;
  onHide: (cellId: string) => void;
  onDelete: (cellId: string) => void;
  onMove: (cellId: string, targetIndex: number) => void;
}

export function OutputCell({
  cell,
  output,
  snapshot,
  result,
  index,
  totalCells,
  isFirstOutput,
  onRerun,
  onHide,
  onDelete,
  onMove,
}: OutputCellProps) {
  const [flashing, setFlashing] = useState(false);
  const lastSigRef = useRef<string>('');

  const sig = `${result?.stdout || ''}|${result?.error || ''}|${result?.html || ''}`;

  useEffect(() => {
    if (lastSigRef.current && lastSigRef.current !== sig) {
      setFlashing(true);
      const t = setTimeout(() => setFlashing(false), 680);
      lastSigRef.current = sig;
      return () => clearTimeout(t);
    }
    lastSigRef.current = sig;
  }, [sig]);

  const hasError = Boolean(result?.error);
  const engineLabel =
    result?.engine === 'pyodide'
      ? 'Pyodide 3.12'
      : result?.engine === 'mini-python'
        ? 'Instant Python'
        : result?.engine === 'javascript'
          ? 'JS Sandbox'
          : 'HTML Sandbox';

  return (
    <div
      className={`cell-card output-card ${hasError ? 'has-error' : ''} ${flashing ? 'flash' : ''}`}
      data-tour={isFirstOutput ? 'live-output' : undefined}
    >
      <div className="output-header">
        <div className="output-title">
          <span className="drag-handle" title="Drag to reorder cell">
            <GripVertical size={13} />
          </span>
          {output.kind === 'html' ? <Globe size={14} /> : <Terminal size={14} />}
          <span>{output.label || (output.kind === 'html' ? 'Live HTML Preview' : 'Console Output')}</span>
          <span className={`badge ${hasError ? 'badge-danger' : 'badge-interactive'}`}>
            {hasError ? 'Runtime Error' : `Live · ${engineLabel}`}
            {result && !hasError ? ` (${result.durationMs}ms)` : ''}
          </span>
          {snapshot.deduplicatedChunkCount > 0 && (
            <span
              className="badge badge-default"
              title="Repeated chunks above this output were deduplicated before execution"
            >
              {snapshot.deduplicatedChunkCount} deduped
            </span>
          )}
        </div>

        <div className="cell-controls-bar">
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={(e) => {
              e.stopPropagation();
              onRerun(cell.id);
            }}
            title="Re-execute Program Snapshot"
          >
            <RefreshCw size={13} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            disabled={index === 0}
            onClick={(e) => {
              e.stopPropagation();
              onMove(cell.id, index - 1);
            }}
            title="Move output up"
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
            title="Move output down"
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
            title="Hide output cell"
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
            title="Delete output cell"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {output.kind === 'html' ? (
        <iframe
          className="output-html-frame"
          title={output.label || 'Live HTML Preview'}
          sandbox="allow-scripts"
          srcDoc={result?.html || ''}
        />
      ) : (
        <>
          {result?.stdout ? (
            <pre className="output-console-body">{result.stdout}</pre>
          ) : !hasError ? (
            <pre className="output-console-body" style={{ color: '#8e887d', fontStyle: 'italic' }}>
              (Program ran with no console output)
            </pre>
          ) : null}
          {hasError && <pre className="output-error-pre">{result?.error}</pre>}
        </>
      )}

      {snapshot.hasHiddenDivergence && (
        <div className="output-divergence-bar">
          <AlertTriangle size={14} style={{ flexShrink: 0 }} />
          <span>
            <strong>Hidden-Cell Dependency:</strong> This output executes{' '}
            <strong>{snapshot.hiddenLineCount} hidden line{snapshot.hiddenLineCount === 1 ? '' : 's'}</strong>{' '}
            that readers don’t see unless they expand the hidden cell or exported snapshot.
          </span>
        </div>
      )}
    </div>
  );
}
