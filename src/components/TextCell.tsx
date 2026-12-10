import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpenCheck,
  Check,
  EyeOff,
  GripVertical,
  Pencil,
  Trash2,
} from 'lucide-react';
import { marked } from 'marked';
import { useMemo, useState } from 'react';
import type { Cell, TextBlock } from '../engine/types';

export interface TextCellProps {
  cell: Cell;
  block: TextBlock;
  index: number;
  totalCells: number;
  onUpdate: (textId: string, markdown: string) => void;
  onHide: (cellId: string) => void;
  onDelete: (cellId: string) => void;
  onMove: (cellId: string, targetIndex: number) => void;
}

export function TextCell({
  cell,
  block,
  index,
  totalCells,
  onUpdate,
  onHide,
  onDelete,
  onMove,
}: TextCellProps) {
  const [editing, setEditing] = useState(false);

  const renderedHtml = useMemo(() => {
    return marked.parse(block.markdown || '*Click to write explanation...*', {
      async: false,
      breaks: true,
    }) as string;
  }, [block.markdown]);

  const variantClass =
    block.variant === 'exercise'
      ? 'variant-exercise'
      : block.variant === 'flaw'
        ? 'variant-flaw'
        : '';

  return (
    <div className={`cell-card text-cell ${variantClass}`}>
      <div className="text-cell-header">
        <div className="text-cell-tag">
          <span className="drag-handle" title="Drag to reorder cell">
            <GripVertical size={13} />
          </span>
          {block.variant === 'exercise' && (
            <>
              <BookOpenCheck size={13} color="var(--sync-accent)" />
              <span style={{ color: 'var(--sync-text)' }}>Seminar Study Task</span>
            </>
          )}
          {block.variant === 'flaw' && (
            <>
              <AlertTriangle size={13} color="var(--fork-accent)" />
              <span style={{ color: 'var(--fork-text)' }}>Design Flaw Analysis</span>
            </>
          )}
          {(!block.variant || block.variant === 'prose') && <span>Prose</span>}
        </div>

        <div className="cell-controls-bar">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={(e) => {
              e.stopPropagation();
              setEditing((ed) => !ed);
            }}
            title={editing ? 'Done editing prose' : 'Edit Markdown prose'}
          >
            {editing ? <Check size={13} /> : <Pencil size={13} />}
            {editing ? 'Done' : 'Edit'}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            disabled={index === 0}
            onClick={(e) => {
              e.stopPropagation();
              onMove(cell.id, index - 1);
            }}
            title="Move cell up"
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
            title="Move cell down"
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
            title="Hide cell"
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
            title="Delete cell"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {editing ? (
        <textarea
          className="text-editor-textarea"
          value={block.markdown}
          onChange={(e) => onUpdate(block.id, e.target.value)}
          onBlur={() => setEditing(false)}
          autoFocus
        />
      ) : (
        <div
          className="markdown-body"
          onDoubleClick={() => setEditing(true)}
          title="Double-click to edit prose"
          dangerouslySetInnerHTML={{ __html: renderedHtml }}
        />
      )}
    </div>
  );
}
