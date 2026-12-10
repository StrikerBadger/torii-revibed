import { AlertTriangle, BookOpen, CheckCircle2, FileCode2, Info, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { MissionsDrawer } from './components/MissionsDrawer';
import { Navbar } from './components/Navbar';
import { ReferencePane, type ReferenceSelection } from './components/ReferencePane';
import { TutorialPane } from './components/TutorialPane';
import { WalkthroughTour } from './components/WalkthroughTour';
import {
  evaluateCurrentDocMissions,
  SEMINAR_MISSIONS,
  type MissionEvents,
} from './engine/missions';
import { getProgramSnapshot } from './engine/selectors';
import {
  addSnippetFromSelection,
  deleteCell,
  editReferenceFile,
  editSnippetText,
  forkSnippet,
  insertOutputCell,
  insertTextCell,
  mergeSnippet,
  moveCell,
  revertSnippetToReference,
  toggleHideCell,
  updateTextCell,
  type ActionNotice,
} from './engine/store';
import type {
  CellId,
  ExecutionResult,
  OutputKind,
  SnippetId,
  TutorialDocument,
} from './engine/types';
import { executeSnapshot } from './runtime/executor';
import { createTutorialById } from './tutorials';

interface HistoryState {
  past: TutorialDocument[];
  present: TutorialDocument;
  future: TutorialDocument[];
}

const TOUR_STORAGE_KEY = 'torii_revibed_tour_v1';
const MISSIONS_STORAGE_KEY = 'torii_revibed_missions_v1';

export default function App() {
  const [history, setHistory] = useState<HistoryState>(() => ({
    past: [],
    present: createTutorialById('oop-python'),
    future: [],
  }));

  const doc = history.present;
  const [activePath, setActivePath] = useState<string>(doc.fileOrder[0] || 'shapes.py');
  const [refSelection, setRefSelection] = useState<ReferenceSelection | null>(null);
  const [selectedCellId, setSelectedCellId] = useState<CellId | null>(null);
  const [hoveredCellId, setHoveredCellId] = useState<CellId | null>(null);
  const [executionResults, setExecutionResults] = useState<Record<CellId, ExecutionResult>>({});
  const [missionsOpen, setMissionsOpen] = useState<boolean>(false);
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [leftPaneWidthPct, setLeftPaneWidthPct] = useState<number>(42);
  const [draggingResizer, setDraggingResizer] = useState<boolean>(false);
  const [mobilePane, setMobilePane] = useState<'reference' | 'tutorial'>('tutorial');

  const [completedMissions, setCompletedMissions] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(MISSIONS_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [missionEvents, setMissionEvents] = useState<MissionEvents>({
    triggeredRevertTrap: false,
    usedRevertToRef: false,
  });

  // Auto-open Quick-Start Spotlight Walkthrough on first visit
  const [tourOpen, setTourOpen] = useState<boolean>(() => {
    try {
      return !localStorage.getItem(TOUR_STORAGE_KEY);
    } catch {
      return true;
    }
  });

  const noticeTimerRef = useRef<number | null>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);

  const showNotice = useCallback((next: ActionNotice) => {
    setNotice(next);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
    }, 8500);
  }, []);

  const commitDoc = useCallback(
    (nextDoc: TutorialDocument, nextNotice?: ActionNotice) => {
      setHistory((h) => {
        if (h.present === nextDoc) return h;
        return {
          past: [...h.past.slice(-49), h.present],
          present: nextDoc,
          future: [],
        };
      });
      if (nextNotice) showNotice(nextNotice);
    },
    [showNotice]
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      return {
        past: h.past.slice(0, -1),
        present: previous,
        future: [h.present, ...h.future],
      };
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      return {
        past: [...h.past, h.present],
        present: next,
        future: h.future.slice(1),
      };
    });
  }, []);

  // Theme attribute on root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Persist completed missions
  useEffect(() => {
    try {
      localStorage.setItem(MISSIONS_STORAGE_KEY, JSON.stringify(completedMissions));
    } catch {
      // ignore storage errors
    }
  }, [completedMissions]);

  const resolvedActivePath = doc.files[activePath] ? activePath : doc.fileOrder[0] || '';

  // Keyboard shortcuts for Undo/Redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.tagName === 'INPUT' ||
          target.closest('.cm-editor'));
      if (isTextInput) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Execute all Output cells whenever document changes and check auto-verified seminar missions
  const runAllOutputs = useCallback(
    async (targetDoc: TutorialDocument, events: MissionEvents) => {
      const outputCellIds = targetDoc.cellOrder.filter(
        (cid) => targetDoc.cells[cid]?.type === 'output'
      );
      const nextResults: Record<CellId, ExecutionResult> = {};

      for (const cid of outputCellIds) {
        const cell = targetDoc.cells[cid];
        const output = targetDoc.outputs[cell.contentId];
        if (!output) continue;
        const snapshot = getProgramSnapshot(targetDoc, cid);
        nextResults[cid] = await executeSnapshot(
          snapshot,
          output.kind,
          output.entryPath || targetDoc.meta.entryPath
        );
      }

      setExecutionResults(nextResults);

      const satisfied = evaluateCurrentDocMissions(targetDoc, nextResults, events);
      if (satisfied.length > 0) {
        setCompletedMissions((prev) => {
          const fresh = satisfied.filter((id) => !prev.includes(id));
          if (fresh.length === 0) return prev;
          const m = SEMINAR_MISSIONS.find((x) => x.id === fresh[0]);
          if (m) {
            showNotice({
              tone: 'success',
              message: `Mission ${m.number} Complete: "${m.title}"! (${prev.length + fresh.length}/${SEMINAR_MISSIONS.length})`,
            });
          }
          return [...prev, ...fresh];
        });
      }
    },
    [showNotice]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runAllOutputs(doc, missionEvents);
    }, 65);
    return () => window.clearTimeout(timer);
  }, [doc, missionEvents, runAllOutputs]);

  // Split pane dragging (desktop)
  useEffect(() => {
    if (!draggingResizer) return;
    const onMove = (e: MouseEvent) => {
      if (!workspaceRef.current) return;
      const bounds = workspaceRef.current.getBoundingClientRect();
      const pct = ((e.clientX - bounds.left) / bounds.width) * 100;
      setLeftPaneWidthPct(Math.max(26, Math.min(60, pct)));
    };
    const onUp = () => setDraggingResizer(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingResizer]);

  const handleSelectTutorial = (id: string) => {
    const fresh = createTutorialById(id);
    setHistory({ past: [], present: fresh, future: [] });
    setActivePath(fresh.fileOrder[0] || '');
    setRefSelection(null);
    setSelectedCellId(null);
    setHoveredCellId(null);
    if (id === 'design-flaws-lab') {
      showNotice({
        tone: 'warning',
        message: 'Loaded Design Flaws Lab! Try interacting with all 5 structural failure modes.',
      });
    } else if (id === 'empty-scratchpad') {
      showNotice({
        tone: 'info',
        message:
          'Blank Tutorial ready! Write code in main.py, then add linked snippets or text between any cells.',
      });
    } else {
      setNotice(null);
    }
  };

  const handleResetTutorial = () => {
    const fresh = createTutorialById(doc.meta.id);
    setHistory({ past: [], present: fresh, future: [] });
    setActivePath(fresh.fileOrder[0] || '');
    setRefSelection(null);
    showNotice({ tone: 'info', message: `Reset "${fresh.meta.title}" to its initial state.` });
  };

  const handleJumpToCell = (cellId: CellId) => {
    setSelectedCellId(cellId);
    setMobilePane('tutorial');
    window.setTimeout(() => {
      const el = document.getElementById(`cell-${cellId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 50);
  };

  const handleFocusReferenceFile = (path: string) => {
    setActivePath(path);
    if (window.innerWidth <= 900) {
      setMobilePane('reference');
    }
  };

  const handleInsertSnippet = (
    path: string,
    startLine: number,
    endLine: number,
    insertAtIndex?: number
  ) => {
    const res = addSnippetFromSelection(
      doc,
      path,
      startLine,
      endLine,
      typeof insertAtIndex === 'number'
        ? { insertAtIndex }
        : { insertAfterCellId: selectedCellId }
    );
    if (res.notice?.message.includes('Revert Trap')) {
      setMissionEvents((ev) => ({ ...ev, triggeredRevertTrap: true }));
    }
    commitDoc(res.doc, res.notice);
    if (res.createdCellId) {
      setSelectedCellId(res.createdCellId);
      setMobilePane('tutorial');
      window.setTimeout(() => {
        document.getElementById(`cell-${res.createdCellId}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 60);
    }
  };

  const handleAddTextCellAt = (insertIndex: number) => {
    const res = insertTextCell(
      doc,
      '### New Section\nDouble-click to edit this explanation...',
      null,
      'prose',
      insertIndex
    );
    commitDoc(res.doc);
    if (res.createdCellId) {
      setSelectedCellId(res.createdCellId);
      window.setTimeout(() => {
        document.getElementById(`cell-${res.createdCellId}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 60);
    }
  };

  const handleRerunSingleOutput = async (cellId: CellId) => {
    const cell = doc.cells[cellId];
    if (!cell || cell.type !== 'output') return;
    const output = doc.outputs[cell.contentId];
    if (!output) return;
    const snapshot = getProgramSnapshot(doc, cellId);
    const res = await executeSnapshot(
      snapshot,
      output.kind,
      output.entryPath || doc.meta.entryPath
    );
    setExecutionResults((prev) => ({ ...prev, [cellId]: res }));
  };

  const handleStartTour = () => {
    if (doc.meta.id !== 'oop-python') {
      const fresh = createTutorialById('oop-python');
      setHistory({ past: [], present: fresh, future: [] });
      setActivePath(fresh.fileOrder[0]);
      setSelectedCellId(null);
    }
    setMissionsOpen(false);
    setTourOpen(true);
  };

  const handleCloseTour = useCallback(() => {
    setTourOpen(false);
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, '1');
    } catch {
      // ignore storage failure
    }
  }, []);

  const highlightedCellId = hoveredCellId || selectedCellId;
  const snippetCount = Object.keys(doc.snippets).length;

  return (
    <div className="app-shell">
      <Navbar
        currentMeta={doc.meta}
        onSelectTutorial={handleSelectTutorial}
        onResetTutorial={handleResetTutorial}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        missionsOpen={missionsOpen}
        completedMissionCount={completedMissions.length}
        totalMissionCount={SEMINAR_MISSIONS.length}
        onToggleMissions={() => setMissionsOpen((o) => !o)}
        onOpenExport={() => setExportOpen(true)}
        onStartTour={handleStartTour}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
      />

      {/* Mobile 2-tab switcher between Reference Implementation and Tutorial Editor */}
      <nav className="mobile-pane-tabs" aria-label="Switch workspace view">
        <button
          type="button"
          className={`mobile-pane-tab ${mobilePane === 'reference' ? 'active' : ''}`}
          onClick={() => setMobilePane('reference')}
        >
          <FileCode2 size={15} />
          <span>Reference Code</span>
          <span className="mobile-tab-badge">{doc.fileOrder.length}</span>
        </button>
        <button
          type="button"
          className={`mobile-pane-tab ${mobilePane === 'tutorial' ? 'active' : ''}`}
          onClick={() => setMobilePane('tutorial')}
        >
          <BookOpen size={15} />
          <span>Tutorial Editor</span>
          <span className="mobile-tab-badge">{snippetCount}</span>
        </button>
      </nav>

      <div className={`workspace-main mobile-show-${mobilePane}`} ref={workspaceRef}>
        <div
          style={{
            width: `${missionsOpen ? Math.min(leftPaneWidthPct, 34) : leftPaneWidthPct}%`,
            display: 'flex',
            minWidth: 280,
            maxWidth: missionsOpen ? '42%' : '62%',
          }}
          className="pane-left-shell"
        >
          <div style={{ flex: 1, display: 'flex', minWidth: 0 }}>
            <ReferencePane
              doc={doc}
              activePath={resolvedActivePath}
              onSelectPath={setActivePath}
              onEditFile={(path, next) => commitDoc(editReferenceFile(doc, path, next))}
              onAddSnippetFromSelection={(path, s, e) => handleInsertSnippet(path, s, e)}
              onSelectionChange={setRefSelection}
              highlightedCellId={highlightedCellId}
              onJumpToCell={handleJumpToCell}
              onHoverCell={setHoveredCellId}
              theme={theme}
            />
          </div>
        </div>

        <div
          className={`pane-resizer ${draggingResizer ? 'dragging' : ''}`}
          onMouseDown={() => setDraggingResizer(true)}
          title="Drag to resize panes"
        />

        <TutorialPane
          doc={doc}
          activeRefPath={resolvedActivePath}
          refSelection={refSelection}
          executionResults={executionResults}
          selectedCellId={selectedCellId}
          highlightedCellId={highlightedCellId}
          theme={theme}
          onSelectCell={setSelectedCellId}
          onHoverCell={setHoveredCellId}
          onFocusFile={handleFocusReferenceFile}
          onAddTextCellAt={handleAddTextCellAt}
          onAddSnippetAt={(idx, path, startLine, endLine) =>
            handleInsertSnippet(path, startLine, endLine, idx)
          }
          onUpdateText={(textId, md) => commitDoc(updateTextCell(doc, textId, md))}
          onEditSnippet={(snippetId: SnippetId, nextText: string) =>
            commitDoc(editSnippetText(doc, snippetId, nextText))
          }
          onForkSnippet={(snippetId: SnippetId) => {
            const res = forkSnippet(doc, snippetId);
            commitDoc(res.doc, res.notice);
          }}
          onMergeSnippet={(snippetId: SnippetId, strategy: 'merge' | 'discard') => {
            const res = mergeSnippet(doc, snippetId, strategy);
            commitDoc(res.doc, res.notice);
          }}
          onRevertToRef={(snippetId: SnippetId) => {
            setMissionEvents((ev) => ({ ...ev, usedRevertToRef: true }));
            const res = revertSnippetToReference(doc, snippetId);
            commitDoc(res.doc, res.notice);
          }}
          onAddOutput={(afterCellId: CellId, kind: OutputKind) => {
            const res = insertOutputCell(doc, afterCellId, kind);
            commitDoc(res.doc);
            if (res.createdCellId) setSelectedCellId(res.createdCellId);
          }}
          onRerunOutput={(cellId) => void handleRerunSingleOutput(cellId)}
          onToggleHide={(cellId) => commitDoc(toggleHideCell(doc, cellId))}
          onDeleteCell={(cellId) => commitDoc(deleteCell(doc, cellId))}
          onMoveCell={(cellId, idx) => commitDoc(moveCell(doc, cellId, idx))}
        />

        {missionsOpen && (
          <MissionsDrawer
            currentTutorialId={doc.meta.id}
            completedIds={completedMissions}
            events={missionEvents}
            onSelectTutorial={handleSelectTutorial}
            onResetProgress={() => {
              setCompletedMissions([]);
              setMissionEvents({ triggeredRevertTrap: false, usedRevertToRef: false });
              showNotice({ tone: 'info', message: 'Reset all 5 seminar missions.' });
            }}
            onClose={() => setMissionsOpen(false)}
          />
        )}
      </div>

      {exportOpen && (
        <ExportModal
          doc={doc}
          executionResults={executionResults}
          onImportJson={(imported) => {
            setHistory({ past: [], present: imported, future: [] });
            setActivePath(imported.fileOrder[0] || '');
            showNotice({ tone: 'success', message: `Imported "${imported.meta.title}"` });
          }}
          onClose={() => setExportOpen(false)}
        />
      )}

      <WalkthroughTour
        open={tourOpen}
        onClose={handleCloseTour}
        onEnsureMobilePane={setMobilePane}
      />

      {notice && (
        <div className={`notice-toast ${notice.tone}`} role="status">
          {notice.tone === 'warning' && (
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          )}
          {notice.tone === 'info' && <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />}
          {notice.tone === 'success' && (
            <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          )}
          <span style={{ flex: 1 }}>{notice.message}</span>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            style={{ padding: 2 }}
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
