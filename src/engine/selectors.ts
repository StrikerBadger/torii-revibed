import type {
  AssembledFileSnapshot,
  CellId,
  ChunkId,
  ChunkVersionId,
  ProgramSnapshot,
  ReferenceLineCoverage,
  SnapshotLineInfo,
  SnippetId,
  TutorialDocument,
} from './types';

export function splitLines(text: string): string[] {
  if (text === '') return [''];
  return text.replace(/\r\n/g, '\n').split('\n');
}

export function joinLines(lines: string[]): string {
  return lines.join('\n');
}

/**
 * Returns the 1-indexed display number of a snippet cell among all snippet cells in cellOrder.
 */
export function getSnippetNumberMap(doc: TutorialDocument): Record<CellId, number> {
  const map: Record<CellId, number> = {};
  let count = 0;
  for (const cellId of doc.cellOrder) {
    const cell = doc.cells[cellId];
    if (cell && cell.type === 'snippet') {
      count += 1;
      map[cellId] = count;
    }
  }
  return map;
}

export interface SnippetDisplayLine {
  lineNumber: number; // 1-indexed inside this snippet
  text: string;
  chunkId: ChunkId;
  chunkVersionId: ChunkVersionId;
  versionIndex: number;
  refLine: number;
}

export interface SnippetDisplay {
  snippetId: SnippetId;
  path: string;
  text: string;
  lines: SnippetDisplayLine[];
  isForked: boolean;
  /** True if any chunk in this snippet also appears in another snippet */
  isSharedWithOtherSnippets: boolean;
  /** True if any chunk in this snippet appeared earlier in the tutorial */
  hasRepeatedChunks: boolean;
  /** Reference line span summary, e.g. "L4–L11" */
  lineSpanLabel: string;
  /** True if this snippet has localized edits differing from the reference v0 */
  differsFromReference: boolean;
}

export function getSnippetDisplay(doc: TutorialDocument, snippetId: SnippetId): SnippetDisplay {
  const snippet = doc.snippets[snippetId];
  if (!snippet) {
    return {
      snippetId,
      path: doc.meta.entryPath,
      text: '',
      lines: [],
      isForked: false,
      isSharedWithOtherSnippets: false,
      hasRepeatedChunks: false,
      lineSpanLabel: '',
      differsFromReference: false,
    };
  }

  const lines: SnippetDisplayLine[] = [];
  let lineNum = 1;
  let minRef = Number.POSITIVE_INFINITY;
  let maxRef = 0;
  let isForked = false;
  let differsFromReference = false;

  // Determine chunk usage across all snippets in order
  const seenBeforeThis = new Set<ChunkId>();
  const chunkSnippetCounts: Record<ChunkId, number> = {};
  let reachedThis = false;

  for (const cellId of doc.cellOrder) {
    const cell = doc.cells[cellId];
    if (!cell || cell.type !== 'snippet') continue;
    const s = doc.snippets[cell.contentId];
    if (!s) continue;
    const uniqueChunksInCell = new Set(s.chunkRefs.map((r) => r.chunkId));
    for (const cid of uniqueChunksInCell) {
      chunkSnippetCounts[cid] = (chunkSnippetCounts[cid] || 0) + 1;
      if (!reachedThis && s.id !== snippetId) {
        seenBeforeThis.add(cid);
      }
    }
    if (s.id === snippetId) {
      reachedThis = true;
    }
  }

  let isSharedWithOtherSnippets = false;
  let hasRepeatedChunks = false;

  for (const ref of snippet.chunkRefs) {
    const chunk = doc.chunks[ref.chunkId];
    const version = doc.chunkVersions[ref.chunkVersionId];
    if (!chunk || !version) continue;

    if (version.versionIndex > 0) {
      isForked = true;
      const v0 = doc.chunkVersions[chunk.versions[0]];
      if (v0 && v0.text !== version.text) {
        differsFromReference = true;
      }
    }
    if ((chunkSnippetCounts[chunk.id] || 0) > 1) {
      isSharedWithOtherSnippets = true;
    }
    if (seenBeforeThis.has(chunk.id)) {
      hasRepeatedChunks = true;
    }

    const vLines = splitLines(version.text);
    for (let i = 0; i < vLines.length; i++) {
      const refLine = chunk.startLine + i;
      if (refLine < minRef) minRef = refLine;
      if (refLine > maxRef) maxRef = refLine;
      lines.push({
        lineNumber: lineNum++,
        text: vLines[i],
        chunkId: chunk.id,
        chunkVersionId: version.id,
        versionIndex: version.versionIndex,
        refLine,
      });
    }
  }

  const lineSpanLabel =
    minRef <= maxRef ? (minRef === maxRef ? `L${minRef}` : `L${minRef}–${maxRef}`) : 'Empty';

  return {
    snippetId,
    path: snippet.path,
    text: joinLines(lines.map((l) => l.text)),
    lines,
    isForked,
    isSharedWithOtherSnippets,
    hasRepeatedChunks,
    lineSpanLabel,
    differsFromReference,
  };
}

/**
 * Assembles the executable Program Snapshot up to and including `untilCellId`.
 * Faithful to Head et al. (CHI 2020) & torii-store/src/selectors/code/common.ts:
 *  - Walks all cells from index 0 through `untilCellId` (INCLUDING hidden cells!)
 *  - For each chunkId encountered, keeps the LATEST chunkVersionId seen so far
 *  - Orders chunks per file by `chunk.startLine` (Reference Implementation order)
 *  - Deduplicates repeated chunks (each chunkId executes at most once!)
 * Also computes a visible-only assembly to detect "Hidden-Cell Ghost Dependencies".
 */
export function getProgramSnapshot(doc: TutorialDocument, untilCellId: CellId): ProgramSnapshot {
  const snippetNumberMap = getSnippetNumberMap(doc);

  interface ActiveChunkEntry {
    chunkId: ChunkId;
    chunkVersionId: ChunkVersionId;
    originSnippetCellId: CellId;
    originSnippetNumber: number;
    isFromHiddenCell: boolean;
    seenCount: number;
  }

  const activeByPath: Record<string, Record<ChunkId, ActiveChunkEntry>> = {};
  const visibleOnlyByPath: Record<string, Record<ChunkId, ChunkVersionId>> = {};
  let deduplicatedChunkCount = 0;

  // Identify the target snippet cell (if untilCellId is an output, the current snippet is the last snippet before it)
  let targetSnippetCellId: CellId | null = null;
  for (const cellId of doc.cellOrder) {
    const cell = doc.cells[cellId];
    if (!cell) continue;

    if (cell.type === 'snippet') {
      targetSnippetCellId = cellId;
      const snippet = doc.snippets[cell.contentId];
      if (snippet) {
        for (const ref of snippet.chunkRefs) {
          const chunk = doc.chunks[ref.chunkId];
          const version = doc.chunkVersions[ref.chunkVersionId];
          if (!chunk || !version) continue;

          if (!activeByPath[chunk.path]) activeByPath[chunk.path] = {};
          const prev = activeByPath[chunk.path][chunk.id];
          if (prev) {
            deduplicatedChunkCount += 1;
          }

          // If a previously hidden chunk is now shown visibly, it's no longer hidden-only
          const isHiddenOnly = prev ? prev.isFromHiddenCell && cell.hidden : cell.hidden;

          activeByPath[chunk.path][chunk.id] = {
            chunkId: chunk.id,
            chunkVersionId: version.id,
            originSnippetCellId: cellId,
            originSnippetNumber: snippetNumberMap[cellId] || 1,
            isFromHiddenCell: isHiddenOnly,
            seenCount: prev ? prev.seenCount + 1 : 1,
          };

          if (!cell.hidden) {
            if (!visibleOnlyByPath[chunk.path]) visibleOnlyByPath[chunk.path] = {};
            visibleOnlyByPath[chunk.path][chunk.id] = version.id;
          }
        }
      }
    }

    if (cellId === untilCellId) {
      break;
    }
  }

  const files: Record<string, AssembledFileSnapshot> = {};
  const visibleOnlyFiles: Record<string, string> = {};
  let hiddenLineCount = 0;

  const allPaths = doc.fileOrder.filter((p) => activeByPath[p] || visibleOnlyByPath[p]);

  for (const path of allPaths) {
    const refFile = doc.files[path];
    if (!refFile) continue;

    const entries = Object.values(activeByPath[path] || {});
    entries.sort((a, b) => {
      const ca = doc.chunks[a.chunkId];
      const cb = doc.chunks[b.chunkId];
      return (ca?.startLine ?? 0) - (cb?.startLine ?? 0);
    });

    const lines: SnapshotLineInfo[] = [];
    const chunkOrder: AssembledFileSnapshot['chunkOrder'] = [];
    let lineNumber = 1;

    for (const entry of entries) {
      const chunk = doc.chunks[entry.chunkId];
      const version = doc.chunkVersions[entry.chunkVersionId];
      if (!chunk || !version) continue;

      const vLines = splitLines(version.text);
      const chunkStartInSnapshot = lineNumber;
      const isCurrentSnippet = entry.originSnippetCellId === targetSnippetCellId;

      for (let i = 0; i < vLines.length; i++) {
        if (entry.isFromHiddenCell) {
          hiddenLineCount += 1;
        }
        lines.push({
          lineNumber,
          text: vLines[i],
          path,
          chunkId: chunk.id,
          chunkVersionId: version.id,
          versionIndex: version.versionIndex,
          refLine: chunk.startLine + i,
          originSnippetCellId: entry.originSnippetCellId,
          originSnippetNumber: entry.originSnippetNumber,
          isCurrentSnippet,
          isFromHiddenCell: entry.isFromHiddenCell,
          isForked: version.versionIndex > 0,
        });
        lineNumber += 1;
      }

      chunkOrder.push({
        chunkId: chunk.id,
        chunkVersionId: version.id,
        startLine: chunkStartInSnapshot,
        endLine: lineNumber - 1,
        versionIndex: version.versionIndex,
        isCurrentSnippet,
        isFromHiddenCell: entry.isFromHiddenCell,
        originSnippetNumber: entry.originSnippetNumber,
      });
    }

    files[path] = {
      path,
      language: refFile.language,
      text: joinLines(lines.map((l) => l.text)),
      lines,
      chunkOrder,
    };

    // Visible-only code assembly
    const visEntries = Object.entries(visibleOnlyByPath[path] || {});
    visEntries.sort(([aId], [bId]) => {
      const ca = doc.chunks[aId];
      const cb = doc.chunks[bId];
      return (ca?.startLine ?? 0) - (cb?.startLine ?? 0);
    });
    const visLines: string[] = [];
    for (const [, versionId] of visEntries) {
      const v = doc.chunkVersions[versionId];
      if (v) visLines.push(...splitLines(v.text));
    }
    visibleOnlyFiles[path] = joinLines(visLines);
  }

  const hasHiddenDivergence = hiddenLineCount > 0;

  return {
    untilCellId,
    files,
    hiddenLineCount,
    visibleOnlyFiles,
    hasHiddenDivergence,
    deduplicatedChunkCount,
  };
}

/**
 * Computes per-line coverage metadata for a ReferenceFile so the Left Pane
 * can display gutter indicators, linked snippet badges, and hover highlights.
 */
export function getReferenceCoverage(
  doc: TutorialDocument,
  path: string
): ReferenceLineCoverage[] {
  const file = doc.files[path];
  if (!file) return [];
  const fileLines = splitLines(file.content);
  const snippetNumberMap = getSnippetNumberMap(doc);

  // Map chunkId -> which snippet cells reference it
  const chunkUsage: Record<
    ChunkId,
    { cellIds: CellId[]; snippetNumbers: number[]; hasFork: boolean; allHidden: boolean }
  > = {};

  for (const cellId of doc.cellOrder) {
    const cell = doc.cells[cellId];
    if (!cell || cell.type !== 'snippet') continue;
    const snippet = doc.snippets[cell.contentId];
    if (!snippet || snippet.path !== path) continue;

    for (const ref of snippet.chunkRefs) {
      const version = doc.chunkVersions[ref.chunkVersionId];
      if (!chunkUsage[ref.chunkId]) {
        chunkUsage[ref.chunkId] = {
          cellIds: [],
          snippetNumbers: [],
          hasFork: false,
          allHidden: true,
        };
      }
      const usage = chunkUsage[ref.chunkId];
      if (!usage.cellIds.includes(cellId)) {
        usage.cellIds.push(cellId);
        usage.snippetNumbers.push(snippetNumberMap[cellId] || 1);
      }
      if (version && version.versionIndex > 0) {
        usage.hasFork = true;
      }
      if (!cell.hidden) {
        usage.allHidden = false;
      }
    }
  }

  // Build line -> chunk lookup from v0 ranges
  const lineToChunk: Record<number, ChunkId> = {};
  for (const chunk of Object.values(doc.chunks)) {
    if (chunk.path !== path) continue;
    const v0 = doc.chunkVersions[chunk.versions[0]];
    if (!v0) continue;
    const count = splitLines(v0.text).length;
    for (let i = 0; i < count; i++) {
      lineToChunk[chunk.startLine + i] = chunk.id;
    }
  }

  return fileLines.map((_, idx) => {
    const lineNumber = idx + 1;
    const chunkId = lineToChunk[lineNumber] || null;
    const usage = chunkId ? chunkUsage[chunkId] : undefined;
    return {
      lineNumber,
      chunkId,
      snippetCellIds: usage?.cellIds || [],
      snippetNumbers: usage?.snippetNumbers || [],
      hasFork: usage?.hasFork || false,
      onlyInHiddenCells: usage ? usage.allHidden : false,
    };
  });
}

/**
 * Exports the tutorial as Torii Augmented Markdown (faithful to CHI 2020 Section
 * "Distributing augmented tutorials" & torii-store/src/selectors/state.ts):
 * Each snippet is followed by a collapsible <details> block containing the full
 * Program Snapshot up to that point so readers can verify their code.
 */
export function exportAugmentedMarkdown(
  doc: TutorialDocument,
  executionResults: Record<CellId, { stdout: string; stderr: string; error?: string }>
): string {
  const parts: string[] = [];

  parts.push(`# ${doc.meta.title}\n\n> ${doc.meta.subtitle}`);

  for (const cellId of doc.cellOrder) {
    const cell = doc.cells[cellId];
    if (!cell) continue;

    let block = '';

    if (cell.type === 'text') {
      const t = doc.texts[cell.contentId];
      if (t) block = t.markdown.trim();
    } else if (cell.type === 'snippet') {
      const snippet = doc.snippets[cell.contentId];
      if (snippet) {
        const display = getSnippetDisplay(doc, snippet.id);
        const lang = doc.files[snippet.path]?.language || '';
        const snap = getProgramSnapshot(doc, cellId);
        const snapFile = snap.files[snippet.path];

        const snippetFence = `\`\`\`${lang}\n${display.text}\n\`\`\``;
        const snapshotDetails = snapFile
          ? `\n<details>\n<summary><i>View all code to this point (${snippet.path})</i></summary>\n\n\`\`\`${lang}\n${snapFile.text}\n\`\`\`\n\n</details>`
          : '';
        block = `${snippetFence}${snapshotDetails}`;
      }
    } else if (cell.type === 'output') {
      const output = doc.outputs[cell.contentId];
      const res = executionResults[cellId];
      if (output?.kind === 'console') {
        const content = res?.error
          ? `${res.stdout ? res.stdout + '\n' : ''}${res.error}`
          : res?.stdout || '(no output)';
        block = `**Output:**\n\`\`\`text\n${content.trimEnd()}\n\`\`\``;
      } else if (output?.kind === 'html') {
        block = `> *[Interactive HTML Preview rendered live in Torii]*`;
      }
    }

    if (!block) continue;

    if (cell.hidden) {
      parts.push(`<details>\n<summary>View hidden boilerplate cell</summary>\n\n${block}\n\n</details>`);
    } else {
      parts.push(block);
    }
  }

  return parts.join('\n\n') + '\n';
}
