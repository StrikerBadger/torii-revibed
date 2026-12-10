import { getProgramSnapshot } from './selectors';
import type { CellId, ExecutionResult, TutorialDocument } from './types';

export interface MissionDef {
  id: string;
  number: number;
  title: string;
  duration: string;
  tutorialId: string;
  tutorialLabel: string;
  summary: string;
  hint: string;
}

export interface MissionEvents {
  triggeredRevertTrap: boolean;
  usedRevertToRef: boolean;
}

export const SEMINAR_MISSIONS: MissionDef[] = [
  {
    id: 'linked-domino',
    number: 1,
    title: 'The Linked-Edit Domino',
    duration: '~1 min',
    tutorialId: 'oop-python',
    tutorialLabel: 'Python OOP: Shapes',
    summary:
      'Change the initial width 100 in Shape(100, 45) inside S2 (or shapes.py) to another number (e.g. 90) and watch shapes.py and every Console Output update automatically.',
    hint: 'Click inside Snippet S2 ("Usage shown before declaration"), replace 100 with 90, and watch Checkpoint 1 change from 4500 to 4050.',
  },
  {
    id: 'author-out-of-order',
    number: 2,
    title: 'Author Out-of-Order from Scratch',
    duration: '~2 min',
    tutorialId: 'empty-scratchpad',
    tutorialLabel: 'Blank Tutorial',
    summary:
      'In the Blank Tutorial (or any tutorial), write/use code in the Reference Implementation and add at least 2 linked snippets presented OUT of reference line order (a later line shown before an earlier line), plus a working Console Output below them.',
    hint: 'In main.py, define a small function on lines 1–2 and call print(...) on line 4. First select line 4 → "+ Add Snippet", then select lines 1–2 → "+ Add Snippet", then click "+ Console Output"!',
  },
  {
    id: 'localized-fork',
    number: 3,
    title: 'Localized Fork Without Breaking Past Outputs',
    duration: '~2 min',
    tutorialId: 'maintenance-study',
    tutorialLabel: 'CHI Study Task',
    summary:
      'In Functions & Default Arguments, turn "Sync edits" OFF on Snippet S3 (the repeated profile_info) and change followers=1 to another value (e.g. 100) so Output 1 stays "Followers: 1" while the fork diverges.',
    hint: 'Find Snippet S3 ("Repeated profile_info()"), flip the "Sync edits" switch OFF, then edit followers=1 → followers=100. Check Output 1 vs profiles.py!',
  },
  {
    id: 'heal-indentation',
    number: 4,
    title: 'Heal the IndentationError',
    duration: '~1 min',
    tutorialId: 'design-flaws-lab',
    tutorialLabel: 'Design Flaws Lab',
    summary:
      'Open Design Flaws Lab where Output 3 crashes with IndentationError (Flaw #3). Reorder the "class Counter:" snippet above Output 3 so all outputs execute with zero errors.',
    hint: 'Scroll to Flaw #3, find Snippet S7 ("class Counter: header") right below Output 3, and click its ↑ Move Up arrow until it sits above Output 3.',
  },
  {
    id: 'revert-trap',
    number: 5,
    title: 'Trigger & Escape the CHI Revert Trap',
    duration: '~2 min',
    tutorialId: 'design-flaws-lab',
    tutorialLabel: 'Design Flaws Lab',
    summary:
      'Experience why 70% of CHI 2020 participants failed Subtask C! In Design Flaws Lab, select lines 24–25 (def greet) in flaws_lab.py and click "+ Add Snippet" to trigger the Revert Trap — then click "Revert to Ref" on that snippet to escape it.',
    hint: 'Highlight lines 24–25 in flaws_lab.py on the left, click "+ Add Snippet" (watch the amber warning!), then click "Revert to Ref" on the new snippet.',
  },
];

/**
 * Checks which seminar missions are satisfied by the current tutorial state + session events.
 * Once a mission is completed, App merges it into a persistent completed set so switching
 * tutorials never loses progress.
 */
export function evaluateCurrentDocMissions(
  doc: TutorialDocument,
  executionResults: Record<CellId, ExecutionResult>,
  events: MissionEvents
): string[] {
  const newlyCompleted: string[] = [];

  // Mission 1: Linked-Edit Domino on oop-python
  if (doc.meta.id === 'oop-python') {
    const shapes = doc.files['shapes.py']?.content || '';
    const changedFrom100 = !shapes.includes('Shape(100, 45)') && /Shape\(\s*\d+/.test(shapes);
    const outCells = doc.cellOrder.filter((id) => doc.cells[id]?.type === 'output');
    const firstOut = outCells[0] ? executionResults[outCells[0]] : undefined;
    if (
      changedFrom100 &&
      firstOut &&
      !firstOut.error &&
      firstOut.stdout.includes('Area:') &&
      !firstOut.stdout.includes('Area: 4500')
    ) {
      newlyCompleted.push('linked-domino');
    }
  }

  // Mission 2: Author Out-of-Order (on empty-scratchpad, or any user-built tutorial with 2+ out-of-order snippets + working output)
  if (doc.meta.id === 'empty-scratchpad') {
    const snippetStarts: Array<{ path: string; startLine: number; cellIdx: number }> = [];
    let hasOutOfOrder = false;
    let hasWorkingOutputAfterTwo = false;

    doc.cellOrder.forEach((cid, idx) => {
      const cell = doc.cells[cid];
      if (!cell || cell.hidden) return;
      if (cell.type === 'snippet') {
        const sn = doc.snippets[cell.contentId];
        const firstRef = sn?.chunkRefs[0];
        const ch = firstRef ? doc.chunks[firstRef.chunkId] : undefined;
        if (sn && ch) {
          for (const prev of snippetStarts) {
            if (prev.path === sn.path && prev.startLine > ch.startLine) {
              hasOutOfOrder = true;
            }
          }
          snippetStarts.push({ path: sn.path, startLine: ch.startLine, cellIdx: idx });
        }
      } else if (cell.type === 'output' && snippetStarts.length >= 2) {
        const res = executionResults[cid];
        const snap = getProgramSnapshot(doc, cid);
        const snapText = Object.values(snap.files)[0]?.text || '';
        if (res && !res.error && res.stdout.trim().length > 0 && snapText.trim().length > 0) {
          hasWorkingOutputAfterTwo = true;
        }
      }
    });

    if (hasOutOfOrder && hasWorkingOutputAfterTwo) {
      newlyCompleted.push('author-out-of-order');
    }
  }

  // Mission 3: Localized Fork on maintenance-study
  if (doc.meta.id === 'maintenance-study') {
    const refText = doc.files['profiles.py']?.content || '';
    const refStillHasDefault1 = refText.includes('followers=1');
    const hasModifiedFork = Object.values(doc.chunks).some((ch) => {
      if (ch.versions.length <= 1) return false;
      const v0 = doc.chunkVersions[ch.versions[0]];
      return ch.versions.slice(1).some((vid) => {
        const v = doc.chunkVersions[vid];
        return v && v0 && v.text !== v0.text;
      });
    });
    const outCells = doc.cellOrder.filter((id) => doc.cells[id]?.type === 'output');
    const out1 = outCells[0] ? executionResults[outCells[0]] : undefined;
    if (
      refStillHasDefault1 &&
      hasModifiedFork &&
      out1 &&
      !out1.error &&
      out1.stdout.includes('Followers: 1')
    ) {
      newlyCompleted.push('localized-fork');
    }
  }

  // Mission 4: Heal IndentationError on design-flaws-lab
  if (doc.meta.id === 'design-flaws-lab') {
    const outCells = doc.cellOrder.filter((id) => doc.cells[id]?.type === 'output' && !doc.cells[id]?.hidden);
    if (
      outCells.length >= 3 &&
      outCells.every((cid) => executionResults[cid] && !executionResults[cid].error)
    ) {
      newlyCompleted.push('heal-indentation');
    }
  }

  // Mission 5: Trigger & Escape the CHI Revert Trap
  if (events.triggeredRevertTrap && events.usedRevertToRef) {
    newlyCompleted.push('revert-trap');
  }

  return newlyCompleted;
}
