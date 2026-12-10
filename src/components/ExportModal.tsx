import { Check, Copy, Download, Eye, FileCode, Upload, X } from 'lucide-react';
import { marked } from 'marked';
import { useMemo, useRef, useState } from 'react';
import { exportAugmentedMarkdown } from '../engine/selectors';
import type { CellId, ExecutionResult, TutorialDocument } from '../engine/types';

export interface ExportModalProps {
  doc: TutorialDocument;
  executionResults: Record<CellId, ExecutionResult>;
  onImportJson: (doc: TutorialDocument) => void;
  onClose: () => void;
}

export function ExportModal({
  doc,
  executionResults,
  onImportJson,
  onClose,
}: ExportModalProps) {
  const [tab, setTab] = useState<'preview' | 'markdown'>('preview');
  const [copied, setCopied] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const markdown = useMemo(
    () => exportAugmentedMarkdown(doc, executionResults),
    [doc, executionResults]
  );

  const previewHtml = useMemo(() => {
    return marked.parse(markdown, { async: false }) as string;
  }, [markdown]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const downloadText = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as TutorialDocument;
        if (!parsed.meta || !parsed.cells || !parsed.cellOrder || !parsed.files) {
          throw new Error('Invalid Torii JSON format');
        }
        onImportJson(parsed);
        setImportError(null);
        onClose();
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Failed to parse JSON');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <h3 className="modal-title">Augmented Tutorial Export &amp; Reader Preview</h3>
            <div className="segmented-tabs">
              <button
                type="button"
                className={`segmented-tab ${tab === 'preview' ? 'active' : ''}`}
                onClick={() => setTab('preview')}
              >
                <Eye size={12} />
                Reader Preview
              </button>
              <button
                type="button"
                className={`segmented-tab ${tab === 'markdown' ? 'active' : ''}`}
                onClick={() => setTab('markdown')}
              >
                <FileCode size={12} />
                Augmented Markdown
              </button>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {importError && (
            <div
              className="badge badge-danger"
              style={{ marginBottom: 12, padding: '6px 10px', borderRadius: 6 }}
            >
              {importError}
            </div>
          )}

          {tab === 'preview' ? (
            <div className="markdown-body reader-preview-body">
              <div
                style={{
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                  background: 'var(--bg-surface-subtle)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 8,
                  padding: '9px 12px',
                  marginBottom: 16,
                }}
              >
                <strong>Torii Augmented Markdown (CHI 2020):</strong> Every code snippet is
                exported with an expandable <em>“View all code to this point”</em> Program Snapshot
                so readers can verify their code at any checkpoint.
              </div>
              <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
            </div>
          ) : (
            <pre className="export-pre">{markdown}</pre>
          )}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              style={{ display: 'none' }}
              onChange={handleImportFile}
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={13} />
              Import .json
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                downloadText(
                  `${doc.meta.id}-torii.json`,
                  JSON.stringify(doc, null, 2),
                  'application/json'
                )
              }
            >
              <Download size={13} />
              Save .json
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={handleCopy}>
              {copied ? <Check size={13} color="var(--output-accent)" /> : <Copy size={13} />}
              {copied ? 'Copied!' : 'Copy Markdown'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() =>
                downloadText(`${doc.meta.id}-tutorial.md`, markdown, 'text/markdown;charset=utf-8')
              }
            >
              <Download size={13} />
              Download .md
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
