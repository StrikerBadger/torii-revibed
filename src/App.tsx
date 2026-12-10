import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { InspectorDrawer } from './components/InspectorDrawer';
import { MissionsDrawer } from './components/MissionsDrawer';
import { Navbar } from './components/Navbar';
import { ReferencePane } from './components/ReferencePane';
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
import {
  executeSnapshot,
  getPyodideStatus,
  loadPyodideEngine,
  subscribePyodideStatus,
} from './runtime/executor';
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
  const [selectedCellId, setSelectedCellId] = useState<CellId | null>(null);
  const [hoveredCellId, setHoveredCellId] = useState<CellId | null>(null);
  const [executionResults, setExecutionResults] = useState<Record<CellId, ExecutionResult>>({});
  const [rightDrawer, setRightDrawer] = useState<'none' | 'inspector' | 'missions'>('none');
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [pyodideStatus, setPyodideStatus] = useState(getPyodideStatus);
  const [leftPaneWidthPct, setLeftPaneWidthPct] = useState<number>(42);
  const [draggingResizer, setDraggingResizer] = useState<boolean>(false);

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

  // Subscribe to Pyodide status changes
  useEffect(() => {
    return subscribePyodideStatus(() => {
      setPyodideStatus(getPyodideStatus());
    });
  }, []);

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

  // Execute all Output cells whenever document or Pyodide readiness changes,
  // and check auto-verified seminar missions right after outputs finish!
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
  }, [doc, pyodideStatus, missionEvents, runAllOutputs]);

  // Split pane dragging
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
    setSelectedCellId(null);
    setHoveredCellId(null);
    if (id === 'design-flaws-lab' && rightDrawer === 'none') {
      setRightDrawer('inspector');
      showNotice({
        tone: 'warning',
        message:
          'Loaded Design Flaws Lab & opened the Chunk Inspector! Try interacting with all 5 failure modes.',
      });
    } else if (id === 'empty-scratchpad') {
      showNotice({
        tone: 'info',
        message:
          'Blank Tutorial ready! Write code in main.py on the left, select lines, and click "+ Add Snippet".',
      });
    } else {
      setNotice(null);
    }
  };

  const handleResetTutorial = () => {
    const fresh = createTutorialById(doc.meta.id);
    setHistory({ past: [], present: fresh, future: [] });
    setActivePath(fresh.fileOrder[0] || '');
    showNotice({ tone: 'info', message: `Reset "${fresh.meta.title}" to its initial state.` });
  };

  const handleJumpToCell = (cellId: CellId) => {
    setSelectedCellId(cellId);
    const el = document.getElementById(`cell-${cellId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleAddSnippetFromSelection = (path: string, startLine: number, endLine: number) => {
    const res = addSnippetFromSelection(doc, path, startLine, endLine, {
      insertAfterCellId: selectedCellId,
    });
    if (res.notice?.message.includes('Revert Trap')) {
      setMissionEvents((ev) => ({ ...ev, triggeredRevertTrap: true }));
    }
    commitDoc(res.doc, res.notice);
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
    setTourOpen(true);
  };

  const handleCloseTour = () => {
    setTourOpen(false);
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, '1');
    } catch {
      // ignore storage failure
    }
  };

  const highlightedCellId = hoveredCellId || selectedCellId;
  const drawerOpen = rightDrawer !== 'none';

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
        missionsOpen={rightDrawer === 'missions'}
        completedMissionCount={completedMissions.length}
        totalMissionCount={SEMINAR_MISSIONS.length}
        onToggleMissions={() =>
          setRightDrawer((d) => (d === 'missions' ? 'none' : 'missions'))
        }
        inspectorOpen={rightDrawer === 'inspector'}
        onToggleInspector={() =>
          setRightDrawer((d) => (d === 'inspector' ? 'none' : 'inspector'))
        }
        onOpenExport={() => setExportOpen(true)}
        onStartTour={handleStartTour}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        pyodideStatus={pyodideStatus}
        onLoadPyodide={() => {
          void loadPyodideEngine().then((ok) => {
            showNotice(
              ok
                ? {
                    tone: 'success',
                    message: 'Upgraded Python runtime to full CPython 3.12 (Pyodide WASM)!',
                  }
                : {
                    tone: 'info',
                    message:
                      'Pyodide CDN unavailable; continuing seamlessly with Instant Python engine.',
                  }
            );
          });
        }}
      />

      <div className="workspace-main" ref={workspaceRef}>
        <div
          style={{
            width: `${drawerOpen ? Math.min(leftPaneWidthPct, 33) : leftPaneWidthPct}%`,
            display: 'flex',
            minWidth: 280,
            maxWidth: drawerOpen ? '42%' : '62%',
          }}
          className="pane-left-shell"
        >
          <div style={{ flex: 1, display: 'flex', minWidth: 0 }}>
            <ReferencePane
              doc={doc}
              activePath={resolvedActivePath}
              onSelectPath={setActivePath}
              onEditFile={(path, next) => commitDoc(editReferenceFile(doc, path, next))}
              onAddSnippetFromSelection={handleAddSnippetFromSelection}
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
          executionResults={executionResults}
          selectedCellId={selectedCellId}
          highlightedCellId={highlightedCellId}
          theme={theme}
          onSelectCell={setSelectedCellId}
          onHoverCell={setHoveredCellId}
          onFocusFile={setActivePath}
          onAddTextCell={() => {
            const res = insertTextCell(
              doc,
              '### New Section\nDouble-click to edit this explanation...',
              selectedCellId
            );
            commitDoc(res.doc);
            if (res.createdCellId) setSelectedCellId(res.createdCellId);
          }}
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

        {rightDrawer === 'inspector' && (
          <InspectorDrawer
            doc={doc}
            onClose={() => setRightDrawer('none')}
            onJumpToCell={handleJumpToCell}
          />
        )}

        {rightDrawer === 'missions' && (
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
            onClose={() => setRightDrawer('none')}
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

      <WalkthroughTour open={tourOpen} onClose={handleCloseTour} />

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
