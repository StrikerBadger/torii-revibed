import { joinLines, splitLines } from './selectors';
import type {
  CellId,
  Chunk,
  ChunkId,
  ChunkVersion,
  ChunkVersionId,
  OutputKind,
  ReferenceFile,
  Snippet,
  SnippetChunkRef,
  SnippetId,
  TextBlock,
  TutorialDocument,
  TutorialMeta,
} from './types';

let idCounter = 1;
export function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${idCounter}_${Math.random().toString(36).slice(2, 6)}`;
}

export interface ActionNotice {
  tone: 'info' | 'warning' | 'success';
  message: string;
}

export interface MutationResult {
  doc: TutorialDocument;
  createdCellId?: CellId;
  notice?: ActionNotice;
}

function cloneDoc(doc: TutorialDocument): TutorialDocument {
  return structuredClone(doc);
}

/**
 * Splits an unforked chunk (versions.length === 1) at 1-indexed file line numbers `splitPoints`.
 * Each splitPoint `L` starts a new sub-chunk at line `L`.
 * Returns the ordered array of chunkIds replacing `chunkId`.
 */
function splitUnforkedChunk(
  doc: TutorialDocument,
  chunkId: ChunkId,
  splitPoints: number[]
): ChunkId[] {
  const chunk = doc.chunks[chunkId];
  if (!chunk || chunk.versions.length > 1) return [chunkId];

  const v0 = doc.chunkVersions[chunk.versions[0]];
  if (!v0) return [chunkId];

  const lines = splitLines(v0.text);
  const start = chunk.startLine;
  const end = start + lines.length - 1;

  const validSplits = Array.from(
    new Set(splitPoints.filter((p) => p > start && p <= end))
  ).sort((a, b) => a - b);

  if (validSplits.length === 0) return [chunkId];

  const boundaries = [start, ...validSplits, end + 1];
  const newChunkIds: ChunkId[] = [];
  const newRefs: SnippetChunkRef[] = [];

  for (let i = 0; i < boundaries.length - 1; i++) {
    const segStart = boundaries[i];
    const segEnd = boundaries[i + 1] - 1;
    const segText = joinLines(lines.slice(segStart - start, segEnd - start + 1));

    const cid = i === 0 ? chunkId : nextId('chunk');
    const vid = i === 0 ? v0.id : nextId('ver');

    doc.chunks[cid] = {
      id: cid,
      path: chunk.path,
      startLine: segStart,
      versions: [vid],
    };
    doc.chunkVersions[vid] = {
      id: vid,
      chunkId: cid,
      text: segText,
      versionIndex: 0,
    };

    newChunkIds.push(cid);
    newRefs.push({ chunkId: cid, chunkVersionId: vid });
  }

  // Update all snippets that referenced the original chunkId
  for (const snippet of Object.values(doc.snippets)) {
    const updatedRefs: SnippetChunkRef[] = [];
    for (const ref of snippet.chunkRefs) {
      if (ref.chunkId === chunkId) {
        updatedRefs.push(...newRefs.map((r) => ({ ...r, isRepeat: ref.isRepeat })));
      } else {
        updatedRefs.push(ref);
      }
    }
    snippet.chunkRefs = updatedRefs;
  }

  return newChunkIds;
}

/**
 * Finds the active ChunkVersionId for `chunkId` as of `insertIndex` in `doc.cellOrder`.
 */
function findActiveChunkVersionBefore(
  doc: TutorialDocument,
  chunkId: ChunkId,
  beforeIndex: number
): ChunkVersionId | null {
  let latest: ChunkVersionId | null = null;
  for (let i = 0; i < Math.min(beforeIndex, doc.cellOrder.length); i++) {
    const cell = doc.cells[doc.cellOrder[i]];
    if (!cell || cell.type !== 'snippet') continue;
    const snippet = doc.snippets[cell.contentId];
    if (!snippet) continue;
    for (const ref of snippet.chunkRefs) {
      if (ref.chunkId === chunkId) {
        latest = ref.chunkVersionId;
      }
    }
  }
  return latest;
}

/**
 * Adds a new linked Snippet cell from a 1-indexed inclusive line selection `[startLine, endLine]`
 * in `path` of the Reference Implementation.
 */
export function addSnippetFromSelection(
  originalDoc: TutorialDocument,
  path: string,
  rawStartLine: number,
  rawEndLine: number,
  options?: {
    insertAfterCellId?: CellId | null;
    insertAtIndex?: number;
    title?: string;
    hidden?: boolean;
  }
): MutationResult {
  const doc = cloneDoc(originalDoc);
  const file = doc.files[path];
  if (!file) return { doc };

  const fileLines = splitLines(file.content);
  const startLine = Math.max(1, Math.min(rawStartLine, fileLines.length));
  const endLine = Math.max(startLine, Math.min(rawEndLine, fileLines.length));

  const insertIndex =
    typeof options?.insertAtIndex === 'number'
      ? Math.max(0, Math.min(options.insertAtIndex, doc.cellOrder.length))
      : options?.insertAfterCellId && doc.cellOrder.includes(options.insertAfterCellId)
        ? doc.cellOrder.indexOf(options.insertAfterCellId) + 1
        : doc.cellOrder.length;

  // Step 1: Split any overlapping unforked chunks at selection boundaries so we have crisp reuse
  const existingChunks = Object.values(doc.chunks)
    .filter((c) => c.path === path)
    .sort((a, b) => a.startLine - b.startLine);

  for (const chunk of existingChunks) {
    const v0 = doc.chunkVersions[chunk.versions[0]];
    if (!v0) continue;
    const cStart = chunk.startLine;
    const cEnd = cStart + splitLines(v0.text).length - 1;
    if (cEnd < startLine || cStart > endLine) continue;

    if (chunk.versions.length === 1) {
      const splits: number[] = [];
      if (startLine > cStart && startLine <= cEnd) splits.push(startLine);
      if (endLine >= cStart && endLine < cEnd) splits.push(endLine + 1);
      if (splits.length > 0) {
        splitUnforkedChunk(doc, chunk.id, splits);
      }
    }
  }

  // Step 2: Walk [startLine..endLine] and assemble chunkRefs (reusing existing chunks or creating new ones)
  const sortedChunks = Object.values(doc.chunks)
    .filter((c) => c.path === path)
    .sort((a, b) => a.startLine - b.startLine);

  const chunkRefs: SnippetChunkRef[] = [];
  let cursor = startLine;
  let triggeredForkRevertTrap = false;
  const addedChunkIds = new Set<ChunkId>();

  while (cursor <= endLine) {
    // Find a chunk covering `cursor`
    const covering = sortedChunks.find((c) => {
      const v0 = doc.chunkVersions[c.versions[0]];
      if (!v0) return false;
      const cEnd = c.startLine + splitLines(v0.text).length - 1;
      return cursor >= c.startLine && cursor <= cEnd;
    });

    if (covering) {
      const v0 = doc.chunkVersions[covering.versions[0]];
      const cEnd = covering.startLine + splitLines(v0.text).length - 1;

      if (!addedChunkIds.has(covering.id)) {
        addedChunkIds.add(covering.id);
        const activeBefore = findActiveChunkVersionBefore(doc, covering.id, insertIndex);
        if (activeBefore) {
          const activeVer = doc.chunkVersions[activeBefore];
          if (activeVer && activeVer.versionIndex > 0) {
            // Faithful to CHI 2020 Study Subtask C:
            // Copying original code from Reference Implementation after a fork still attaches
            // to the active forked version (cannot silently overwrite a forked chunk!).
            triggeredForkRevertTrap = true;
            chunkRefs.push({
              chunkId: covering.id,
              chunkVersionId: activeBefore,
              isRepeat: true,
            });
          } else {
            chunkRefs.push({
              chunkId: covering.id,
              chunkVersionId: covering.versions[0],
              isRepeat: true,
            });
          }
        } else {
          chunkRefs.push({
            chunkId: covering.id,
            chunkVersionId: covering.versions[0],
            isRepeat: false,
          });
        }
      }
      cursor = cEnd + 1;
    } else {
      // Find next chunk starting after cursor within [cursor..endLine]
      const nextChunk = sortedChunks.find((c) => c.startLine > cursor && c.startLine <= endLine);
      const segEnd = nextChunk ? nextChunk.startLine - 1 : endLine;
      const segText = joinLines(fileLines.slice(cursor - 1, segEnd));

      const cid = nextId('chunk');
      const vid = nextId('ver');
      const newChunk: Chunk = {
        id: cid,
        path,
        startLine: cursor,
        versions: [vid],
      };
      const newVersion: ChunkVersion = {
        id: vid,
        chunkId: cid,
        text: segText,
        versionIndex: 0,
      };
      doc.chunks[cid] = newChunk;
      doc.chunkVersions[vid] = newVersion;
      chunkRefs.push({ chunkId: cid, chunkVersionId: vid, isRepeat: false });
      addedChunkIds.add(cid);
      cursor = segEnd + 1;
    }
  }

  const snippetId = nextId('snip');
  const cellId = nextId('cell');
  const snippet: Snippet = {
    id: snippetId,
    path,
    chunkRefs,
    title: options?.title,
  };
  doc.snippets[snippetId] = snippet;
  doc.cells[cellId] = {
    id: cellId,
    type: 'snippet',
    contentId: snippetId,
    hidden: Boolean(options?.hidden),
  };
  doc.cellOrder.splice(insertIndex, 0, cellId);

  const notice: ActionNotice | undefined = triggeredForkRevertTrap
    ? {
        tone: 'warning',
        message:
          'Torii Revert Trap (CHI 2020 Subtask C): These lines were forked earlier in the tutorial, so re-adding from the Reference file kept the forked version! Toggle "Sync edits" or click "Revert to Ref" to explicitly create a reverted version.',
      }
    : undefined;

  return { doc, createdCellId: cellId, notice };
}

/**
 * Propagates an update of a v0 ChunkVersion back into its ReferenceFile and shifts
 * downstream chunks in the same file by the line-count delta.
 */
function syncVersionZeroToReference(
  doc: TutorialDocument,
  chunk: Chunk,
  oldLineCount: number,
  newText: string
): void {
  const file = doc.files[chunk.path];
  if (!file) return;

  const fileLines = splitLines(file.content);
  const newChunkLines = splitLines(newText);
  const startIdx = Math.max(0, chunk.startLine - 1);

  const updatedLines = [
    ...fileLines.slice(0, startIdx),
    ...newChunkLines,
    ...fileLines.slice(startIdx + oldLineCount),
  ];
  file.content = joinLines(updatedLines);

  const delta = newChunkLines.length - oldLineCount;
  if (delta !== 0) {
    for (const other of Object.values(doc.chunks)) {
      if (other.path === chunk.path && other.id !== chunk.id && other.startLine > chunk.startLine) {
        other.startLine += delta;
      }
    }
  }
}

/**
 * Edits a single ChunkVersion directly (used by Program Snapshot editor and single-chunk snippets).
 */
export function editChunkVersion(
  originalDoc: TutorialDocument,
  chunkVersionId: ChunkVersionId,
  newText: string
): TutorialDocument {
  const doc = cloneDoc(originalDoc);
  const version = doc.chunkVersions[chunkVersionId];
  if (!version || version.text === newText) return originalDoc;

  const chunk = doc.chunks[version.chunkId];
  if (!chunk) return originalDoc;

  const oldLineCount = splitLines(version.text).length;
  version.text = newText;

  if (version.versionIndex === 0) {
    syncVersionZeroToReference(doc, chunk, oldLineCount, newText);
  }

  return doc;
}

/**
 * Edits the combined text of a Snippet cell and maps the change cleanly back to
 * its constituent ChunkVersion(s), propagating v0 edits to the Reference Implementation
 * and all synced snippets.
 */
export function editSnippetText(
  originalDoc: TutorialDocument,
  snippetId: SnippetId,
  newText: string
): TutorialDocument {
  const snippet = originalDoc.snippets[snippetId];
  if (!snippet || snippet.chunkRefs.length === 0) return originalDoc;

  if (snippet.chunkRefs.length === 1) {
    return editChunkVersion(originalDoc, snippet.chunkRefs[0].chunkVersionId, newText);
  }

  const doc = cloneDoc(originalDoc);
  const s = doc.snippets[snippetId];

  // Collect old line boundaries per chunkRef
  const refBlocks = s.chunkRefs.map((ref) => {
    const version = doc.chunkVersions[ref.chunkVersionId];
    const lines = splitLines(version ? version.text : '');
    return { ref, version, lines };
  });

  const oldLines = refBlocks.flatMap((b) => b.lines);
  const newLines = splitLines(newText);

  // Common prefix & suffix on lines
  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix++;
  }

  const editStart = prefix;
  const editEndOldExclusive = oldLines.length - suffix;
  const replacementLines = newLines.slice(prefix, newLines.length - suffix);

  // Determine which refBlock(s) intersect [editStart, editEndOldExclusive)
  let offset = 0;
  let assignedReplacement = false;

  for (const block of refBlocks) {
    const bStart = offset;
    const bEnd = offset + block.lines.length;
    offset = bEnd;

    const touchesBlock =
      (editStart >= bStart && editStart < bEnd) ||
      (editEndOldExclusive > bStart && editEndOldExclusive <= bEnd) ||
      (editStart <= bStart && editEndOldExclusive >= bEnd) ||
      (editStart === editEndOldExclusive && editStart === bEnd && block === refBlocks[refBlocks.length - 1]);

    if (!touchesBlock) continue;

    const localStart = Math.max(0, editStart - bStart);
    const localEnd = Math.min(block.lines.length, Math.max(localStart, editEndOldExclusive - bStart));

    const updatedBlockLines = [
      ...block.lines.slice(0, localStart),
      ...(!assignedReplacement ? replacementLines : []),
      ...block.lines.slice(localEnd),
    ];
    assignedReplacement = true;

    const updatedText = joinLines(updatedBlockLines);
    const chunk = doc.chunks[block.ref.chunkId];
    if (block.version && chunk && block.version.text !== updatedText) {
      const oldCount = block.lines.length;
      block.version.text = updatedText;
      if (block.version.versionIndex === 0) {
        syncVersionZeroToReference(doc, chunk, oldCount, updatedText);
      }
    }
  }

  return doc;
}

/**
 * Edits a ReferenceFile directly in the Left Pane and propagates changes live
 * to all v0 ChunkVersions overlapping the edit while adjusting downstream chunk offsets.
 */
export function editReferenceFile(
  originalDoc: TutorialDocument,
  path: string,
  newContent: string
): TutorialDocument {
  const origFile = originalDoc.files[path];
  if (!origFile || origFile.content === newContent) return originalDoc;

  const doc = cloneDoc(originalDoc);
  const oldLines = splitLines(origFile.content);
  const newLines = splitLines(newContent);

  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix++;
  }

  const editStart0 = prefix; // 0-indexed first changed line
  const editEndOld0 = oldLines.length - suffix; // 0-indexed exclusive end in oldLines
  const editEndNew0 = newLines.length - suffix; // 0-indexed exclusive end in newLines
  const delta = editEndNew0 - editEndOld0;

  doc.files[path].content = newContent;

  const chunksInFile = Object.values(doc.chunks)
    .filter((c) => c.path === path)
    .sort((a, b) => a.startLine - b.startLine);

  for (const chunk of chunksInFile) {
    const v0 = doc.chunkVersions[chunk.versions[0]];
    if (!v0) continue;
    const cStart0 = chunk.startLine - 1;
    const cOldLen = splitLines(v0.text).length;
    const cEnd0 = cStart0 + cOldLen; // exclusive

    if (cEnd0 <= editStart0 && !(cEnd0 === editStart0 && editStart0 === editEndOld0 && cStart0 === cEnd0)) {
      // Completely above edit
      continue;
    }

    if (cStart0 >= editEndOld0 && !(cStart0 === editStart0 && editStart0 === editEndOld0)) {
      // Completely below edit: shift line offset
      chunk.startLine = Math.max(1, chunk.startLine + delta);
      continue;
    }

    // Overlaps or contains edit
    const newCStart0 = cStart0 < editStart0 ? cStart0 : Math.min(editStart0, cStart0 + delta);
    const newCEnd0 = cEnd0 >= editEndOld0 ? cEnd0 + delta : editEndNew0;
    const clampedStart = Math.max(0, Math.min(newCStart0, newLines.length));
    const clampedEnd = Math.max(clampedStart, Math.min(newCEnd0, newLines.length));

    chunk.startLine = clampedStart + 1;
    const slice = newLines.slice(clampedStart, clampedEnd);
    v0.text = slice.length > 0 ? joinLines(slice) : '';
  }

  return doc;
}

/**
 * Toggles "Sync edits" OFF for a snippet (or a specific chunk inside a snippet):
 * Creates a localized fork (new ChunkVersion with versionIndex >= 1) so edits
 * affect ONLY this snippet and downstream snapshots/outputs.
 */
export function forkSnippet(
  originalDoc: TutorialDocument,
  snippetId: SnippetId,
  options?: { chunkId?: ChunkId; label?: string; initialText?: string }
): MutationResult {
  const doc = cloneDoc(originalDoc);
  const snippet = doc.snippets[snippetId];
  if (!snippet) return { doc };

  let forkedAny = false;

  snippet.chunkRefs = snippet.chunkRefs.map((ref) => {
    if (options?.chunkId && ref.chunkId !== options.chunkId) return ref;
    const chunk = doc.chunks[ref.chunkId];
    const currentVersion = doc.chunkVersions[ref.chunkVersionId];
    if (!chunk || !currentVersion) return ref;

    // Create a brand new ChunkVersion forked from currentVersion
    const newVid = nextId('ver');
    const nextVersionIndex = chunk.versions.length;
    const forkedVersion: ChunkVersion = {
      id: newVid,
      chunkId: chunk.id,
      text: options?.initialText !== undefined ? options.initialText : currentVersion.text,
      versionIndex: nextVersionIndex,
      label: options?.label || `Localized edit v${nextVersionIndex + 1}`,
    };

    chunk.versions.push(newVid);
    doc.chunkVersions[newVid] = forkedVersion;
    forkedAny = true;

    return {
      ...ref,
      chunkVersionId: newVid,
    };
  });

  return {
    doc,
    notice: forkedAny
      ? {
          tone: 'info',
          message:
            'Sync edits turned OFF: this snippet is now a localized fork. Edits here apply from this step onward without changing earlier outputs or the Reference Implementation.',
        }
      : undefined,
  };
}

/**
 * Toggles "Sync edits" back ON for a forked snippet:
 * - strategy === 'merge': writes the fork's code back into the previous version (or Reference v0) and re-links
 * - strategy === 'discard': discards the localized changes and re-links to the previous version (or Reference v0)
 */
export function mergeSnippet(
  originalDoc: TutorialDocument,
  snippetId: SnippetId,
  strategy: 'merge' | 'discard',
  chunkIdFilter?: ChunkId
): MutationResult {
  const doc = cloneDoc(originalDoc);
  const snippet = doc.snippets[snippetId];
  if (!snippet) return { doc };

  const snippetCellIndex = doc.cellOrder.findIndex(
    (cid) => doc.cells[cid]?.type === 'snippet' && doc.cells[cid]?.contentId === snippetId
  );

  snippet.chunkRefs = snippet.chunkRefs.map((ref) => {
    if (chunkIdFilter && ref.chunkId !== chunkIdFilter) return ref;
    const chunk = doc.chunks[ref.chunkId];
    const currentVersion = doc.chunkVersions[ref.chunkVersionId];
    if (!chunk || !currentVersion || currentVersion.versionIndex === 0) return ref;

    const prevVid =
      findActiveChunkVersionBefore(doc, chunk.id, snippetCellIndex) || chunk.versions[0];
    const targetVersion = doc.chunkVersions[prevVid];
    if (!targetVersion) return ref;

    if (strategy === 'merge') {
      const oldLineCount = splitLines(targetVersion.text).length;
      targetVersion.text = currentVersion.text;
      if (targetVersion.versionIndex === 0) {
        syncVersionZeroToReference(doc, chunk, oldLineCount, currentVersion.text);
      }
    }

    return {
      ...ref,
      chunkVersionId: prevVid,
    };
  });

  return {
    doc,
    notice: {
      tone: 'success',
      message:
        strategy === 'merge'
          ? 'Merged localized changes back into synced code and re-linked this snippet.'
          : 'Discarded localized changes and re-synced this snippet with earlier code.',
    },
  };
}

/**
 * Explicit "Revert to Reference" action (creates a new version initialized from Reference v0)
 * so students can compare how reverting SHOULD work vs Torii's Subtask C trap.
 */
export function revertSnippetToReference(
  originalDoc: TutorialDocument,
  snippetId: SnippetId
): MutationResult {
  const doc = cloneDoc(originalDoc);
  const snippet = doc.snippets[snippetId];
  if (!snippet) return { doc };

  snippet.chunkRefs = snippet.chunkRefs.map((ref) => {
    const chunk = doc.chunks[ref.chunkId];
    if (!chunk) return ref;
    const v0 = doc.chunkVersions[chunk.versions[0]];
    if (!v0) return ref;

    const newVid = nextId('ver');
    const nextIdx = chunk.versions.length;
    doc.chunkVersions[newVid] = {
      id: newVid,
      chunkId: chunk.id,
      text: v0.text,
      versionIndex: nextIdx,
      label: 'Reverted to reference',
    };
    chunk.versions.push(newVid);
    return {
      ...ref,
      chunkVersionId: newVid,
    };
  });

  return {
    doc,
    notice: {
      tone: 'success',
      message:
        'Created a new version matching the original Reference Implementation from this step onward (leaving earlier forked outputs intact).',
    },
  };
}

export function insertTextCell(
  originalDoc: TutorialDocument,
  markdown: string,
  insertAfterCellId?: CellId | null,
  variant: TextBlock['variant'] = 'prose',
  insertAtIndex?: number
): MutationResult {
  const doc = cloneDoc(originalDoc);
  const textId = nextId('txt');
  const cellId = nextId('cell');

  doc.texts[textId] = { id: textId, markdown, variant };
  doc.cells[cellId] = { id: cellId, type: 'text', contentId: textId, hidden: false };

  const idx =
    typeof insertAtIndex === 'number'
      ? Math.max(0, Math.min(insertAtIndex, doc.cellOrder.length))
      : insertAfterCellId && doc.cellOrder.includes(insertAfterCellId)
        ? doc.cellOrder.indexOf(insertAfterCellId) + 1
        : doc.cellOrder.length;
  doc.cellOrder.splice(idx, 0, cellId);

  return { doc, createdCellId: cellId };
}

export function updateTextCell(
  originalDoc: TutorialDocument,
  textId: string,
  markdown: string
): TutorialDocument {
  const doc = cloneDoc(originalDoc);
  if (doc.texts[textId]) {
    doc.texts[textId].markdown = markdown;
  }
  return doc;
}

export function insertOutputCell(
  originalDoc: TutorialDocument,
  insertAfterCellId: CellId,
  kind?: OutputKind,
  label?: string
): MutationResult {
  const doc = cloneDoc(originalDoc);
  const outputId = nextId('out');
  const cellId = nextId('cell');
  const resolvedKind = kind || doc.meta.defaultOutputKind;

  doc.outputs[outputId] = {
    id: outputId,
    kind: resolvedKind,
    entryPath: doc.meta.entryPath,
    label: label || (resolvedKind === 'html' ? 'Live HTML Preview' : 'Console Output'),
  };
  doc.cells[cellId] = { id: cellId, type: 'output', contentId: outputId, hidden: false };

  const idx = doc.cellOrder.includes(insertAfterCellId)
    ? doc.cellOrder.indexOf(insertAfterCellId) + 1
    : doc.cellOrder.length;
  doc.cellOrder.splice(idx, 0, cellId);

  return { doc, createdCellId: cellId };
}

export function toggleHideCell(originalDoc: TutorialDocument, cellId: CellId): TutorialDocument {
  const doc = cloneDoc(originalDoc);
  if (doc.cells[cellId]) {
    doc.cells[cellId].hidden = !doc.cells[cellId].hidden;
  }
  return doc;
}

export function deleteCell(originalDoc: TutorialDocument, cellId: CellId): TutorialDocument {
  const doc = cloneDoc(originalDoc);
  const cell = doc.cells[cellId];
  if (!cell) return originalDoc;

  doc.cellOrder = doc.cellOrder.filter((id) => id !== cellId);
  delete doc.cells[cellId];
  if (cell.type === 'text') delete doc.texts[cell.contentId];
  if (cell.type === 'output') delete doc.outputs[cell.contentId];
  if (cell.type === 'snippet') delete doc.snippets[cell.contentId];
  return doc;
}

export function moveCell(
  originalDoc: TutorialDocument,
  cellId: CellId,
  targetIndex: number
): TutorialDocument {
  const doc = cloneDoc(originalDoc);
  const fromIndex = doc.cellOrder.indexOf(cellId);
  if (fromIndex === -1) return originalDoc;
  const clamped = Math.max(0, Math.min(targetIndex, doc.cellOrder.length - 1));
  if (fromIndex === clamped) return originalDoc;

  const [removed] = doc.cellOrder.splice(fromIndex, 1);
  doc.cellOrder.splice(clamped, 0, removed);
  return doc;
}

export function addReferenceFile(
  originalDoc: TutorialDocument,
  file: ReferenceFile
): TutorialDocument {
  const doc = cloneDoc(originalDoc);
  if (!doc.files[file.path]) {
    doc.fileOrder.push(file.path);
  }
  doc.files[file.path] = file;
  return doc;
}

/**
 * Declarative Tutorial Builder used to construct our curated test tutorials cleanly
 * through the exact same Torii chunk-linking reducers used interactively!
 */
export type TutorialStepSpec =
  | { type: 'text'; markdown: string; variant?: TextBlock['variant']; hidden?: boolean }
  | {
      type: 'snippet';
      path: string;
      startLine: number;
      endLine: number;
      title?: string;
      hidden?: boolean;
      /** If provided, immediately forks this snippet and applies localized text! */
      fork?: { label: string; newText: string };
    }
  | { type: 'output'; kind?: OutputKind; label?: string };

export function buildTutorialFromSpec(
  meta: TutorialMeta,
  files: ReferenceFile[],
  steps: TutorialStepSpec[]
): TutorialDocument {
  let doc: TutorialDocument = {
    meta,
    files: Object.fromEntries(files.map((f) => [f.path, { ...f }])),
    fileOrder: files.map((f) => f.path),
    chunks: {},
    chunkVersions: {},
    snippets: {},
    texts: {},
    outputs: {},
    cells: {},
    cellOrder: [],
  };

  for (const step of steps) {
    if (step.type === 'text') {
      const res = insertTextCell(doc, step.markdown, null, step.variant || 'prose');
      doc = res.doc;
      if (step.hidden && res.createdCellId) {
        doc = toggleHideCell(doc, res.createdCellId);
      }
    } else if (step.type === 'snippet') {
      const res = addSnippetFromSelection(doc, step.path, step.startLine, step.endLine, {
        title: step.title,
        hidden: step.hidden,
      });
      doc = res.doc;
      if (step.fork && res.createdCellId) {
        const snippetId = doc.cells[res.createdCellId].contentId;
        const forkRes = forkSnippet(doc, snippetId, {
          label: step.fork.label,
          initialText: step.fork.newText,
        });
        doc = forkRes.doc;
      }
    } else if (step.type === 'output') {
      const lastCellId = doc.cellOrder[doc.cellOrder.length - 1] || '';
      const res = insertOutputCell(doc, lastCellId, step.kind, step.label);
      doc = res.doc;
    }
  }

  return doc;
}
