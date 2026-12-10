import { AlertTriangle, EyeOff, GitBranch, GitFork, Link2, X } from 'lucide-react';
import { useMemo } from 'react';
import { getProgramSnapshot, getSnippetNumberMap, splitLines } from '../engine/selectors';
import type { CellId, TutorialDocument } from '../engine/types';

export interface InspectorDrawerProps {
  doc: TutorialDocument;
  onClose: () => void;
  onJumpToCell: (cellId: CellId) => void;
}

export function InspectorDrawer({ doc, onClose, onJumpToCell }: InspectorDrawerProps) {
  const snippetNumberMap = useMemo(() => getSnippetNumberMap(doc), [doc]);

  const chunkEntries = useMemo(() => {
    const versionSnippets: Record<string, Array<{ cellId: CellId; num: number; hidden: boolean }>> =
      {};

    for (const cellId of doc.cellOrder) {
      const cell = doc.cells[cellId];
      if (!cell || cell.type !== 'snippet') continue;
      const snippet = doc.snippets[cell.contentId];
      if (!snippet) continue;
      for (const ref of snippet.chunkRefs) {
        if (!versionSnippets[ref.chunkVersionId]) versionSnippets[ref.chunkVersionId] = [];
        versionSnippets[ref.chunkVersionId].push({
          cellId,
          num: snippetNumberMap[cellId] || 1,
          hidden: cell.hidden,
        });
      }
    }

    return Object.values(doc.chunks)
      .sort((a, b) =>
        a.path === b.path ? a.startLine - b.startLine : a.path.localeCompare(b.path)
      )
      .map((chunk) => {
        const v0 = doc.chunkVersions[chunk.versions[0]];
        const lineCount = v0 ? splitLines(v0.text).length : 0;
        const versions = chunk.versions
          .map((vid) => doc.chunkVersions[vid])
          .filter(Boolean)
          .map((v) => ({
            ...v,
            usages: versionSnippets[v.id] || [],
          }));
        return {
          chunk,
          endLine: chunk.startLine + Math.max(0, lineCount - 1),
          versions,
          hasFork: versions.length > 1,
        };
      });
  }, [doc, snippetNumberMap]);

  const lastCellId = doc.cellOrder[doc.cellOrder.length - 1];
  const finalSnapshot = useMemo(
    () => (lastCellId ? getProgramSnapshot(doc, lastCellId) : null),
    [doc, lastCellId]
  );

  const forkCount = chunkEntries.filter((e) => e.hasFork).length;
  const hiddenCellCount = doc.cellOrder.filter((id) => doc.cells[id]?.hidden).length;

  return (
    <aside className="inspector-drawer" aria-label="Torii Chunk Inspector">
      <div className="pane-header">
        <div className="pane-header-title">
          <GitBranch size={14} color="var(--torii-600)" />
          <span>Chunk &amp; Sync Inspector</span>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={onClose}
          title="Close inspector"
        >
          <X size={15} />
        </button>
      </div>

      <div className="inspector-body">
        <div className="chunk-card">
          <div className="inspector-section-title" style={{ marginBottom: 4 }}>
            Under the Hood (Torii Data Model)
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            Torii maps snippets to <strong>line-anchored Chunks</strong> in the Reference
            Implementation. <code>v1</code> stays synced; localized forks create <code>v2+</code>.
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            <span className="badge badge-default">{chunkEntries.length} chunks</span>
            <span className="badge badge-warning">{forkCount} forked</span>
            <span className="badge badge-default">{hiddenCellCount} hidden cells</span>
            {finalSnapshot && finalSnapshot.deduplicatedChunkCount > 0 && (
              <span className="badge badge-study">
                {finalSnapshot.deduplicatedChunkCount} deduped repeats
              </span>
            )}
          </div>
        </div>

        {finalSnapshot && finalSnapshot.hasHiddenDivergence && (
          <div className="chunk-card forked">
            <div className="chunk-card-head" style={{ color: 'var(--fork-text)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <AlertTriangle size={13} />
                Reader vs. Snapshot Divergence
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--fork-text)', lineHeight: 1.45 }}>
              <strong>{finalSnapshot.hiddenLineCount} lines</strong> execute in Torii’s Program
              Snapshot solely because of hidden cells. Readers typing only visible snippets will
              miss those definitions.
            </div>
          </div>
        )}

        <div>
          <h4 className="inspector-section-title">Active Chunks ({chunkEntries.length})</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {chunkEntries.map(({ chunk, endLine, versions, hasFork }) => (
              <div key={chunk.id} className={`chunk-card ${hasFork ? 'forked' : ''}`}>
                <div className="chunk-card-head">
                  <span>
                    {chunk.path} · L{chunk.startLine}
                    {endLine > chunk.startLine ? `–${endLine}` : ''}
                  </span>
                  <span className={`badge ${hasFork ? 'badge-warning' : 'badge-study'}`}>
                    {hasFork ? (
                      <>
                        <GitFork size={10} /> {versions.length} versions
                      </>
                    ) : (
                      <>
                        <Link2 size={10} /> Synced
                      </>
                    )}
                  </span>
                </div>

                {versions.map((ver) => (
                  <div key={ver.id} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: 11,
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span>
                        <strong>v{ver.versionIndex + 1}</strong>{' '}
                        {ver.versionIndex === 0 ? '(Reference)' : ver.label || '(Fork)'}
                      </span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {ver.usages.map((u) => (
                          <button
                            key={`${ver.id}-${u.cellId}`}
                            type="button"
                            className={`coverage-chip ${ver.versionIndex > 0 ? 'forked' : ''} ${
                              u.hidden ? 'hidden-only' : ''
                            }`}
                            onClick={() => onJumpToCell(u.cellId)}
                            title={`Jump to Snippet S${u.num}`}
                          >
                            {u.hidden && <EyeOff size={8} style={{ marginRight: 2 }} />}S{u.num}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="chunk-version-row" title={ver.text}>
                      {ver.text.split('\n')[0] || '(empty)'}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
