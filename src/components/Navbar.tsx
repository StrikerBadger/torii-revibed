import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  Compass,
  Download,
  GitBranch,
  Moon,
  Redo2,
  RotateCcw,
  Sun,
  Target,
  Undo2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { TutorialMeta } from '../engine/types';
import { TUTORIAL_PRESETS } from '../tutorials';

export interface NavbarProps {
  currentMeta: TutorialMeta;
  onSelectTutorial: (id: string) => void;
  onResetTutorial: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  missionsOpen: boolean;
  completedMissionCount: number;
  totalMissionCount: number;
  onToggleMissions: () => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onOpenExport: () => void;
  onStartTour: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  pyodideStatus: 'idle' | 'loading' | 'ready' | 'unavailable';
  onLoadPyodide: () => void;
}

export function Navbar({
  currentMeta,
  onSelectTutorial,
  onResetTutorial,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  missionsOpen,
  completedMissionCount,
  totalMissionCount,
  onToggleMissions,
  inspectorOpen,
  onToggleInspector,
  onOpenExport,
  onStartTour,
  theme,
  onToggleTheme,
  pyodideStatus,
  onLoadPyodide,
}: NavbarProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  return (
    <header className="navbar">
      <div className="navbar-left">
        <div className="brand-lockup" data-tour="brand">
          <svg
            className="brand-logo"
            viewBox="0 0 64 64"
            fill="none"
            aria-label="Torii Gate Emblem"
          >
            <path
              d="M6 16C19 11 45 11 58 16L55.5 22C43.5 18 20.5 18 8.5 22L6 16Z"
              fill="var(--torii-600)"
            />
            <rect x="12" y="27" width="40" height="5" rx="1.5" fill="var(--torii-600)" />
            <rect x="17" y="20" width="6" height="36" rx="1.5" fill="var(--torii-600)" />
            <rect x="41" y="20" width="6" height="36" rx="1.5" fill="var(--torii-600)" />
            <rect x="29" y="20" width="6" height="10" rx="1" fill="var(--torii-700)" />
          </svg>
          <div className="brand-text">
            <span className="brand-name">Torii</span>
            <span className="brand-sub">Revibed</span>
          </div>
        </div>

        <div className="tutorial-picker-wrap" ref={pickerRef} data-tour="tutorial-picker">
          <button
            id="tutorial-picker-btn"
            type="button"
            className="tutorial-picker-btn"
            onClick={() => setPickerOpen((o) => !o)}
          >
            {currentMeta.badgeTone === 'warning' ? (
              <AlertTriangle size={14} color="var(--fork-accent)" />
            ) : (
              <BookOpen size={14} color="var(--torii-600)" />
            )}
            <span className="tutorial-picker-title">{currentMeta.title}</span>
            <span className={`badge badge-${currentMeta.badgeTone} hide-mobile`}>
              {currentMeta.badge}
            </span>
            <ChevronDown size={14} color="var(--text-muted)" />
          </button>

          {pickerOpen && (
            <div className="tutorial-dropdown" role="menu">
              <div className="tutorial-dropdown-header">
                <span>Seminar Test Tutorials</span>
                <span>{TUTORIAL_PRESETS.length} presets</span>
              </div>
              {TUTORIAL_PRESETS.map((preset) => {
                const isActive = preset.id === currentMeta.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`tutorial-option ${isActive ? 'active' : ''}`}
                    onClick={() => {
                      onSelectTutorial(preset.id);
                      setPickerOpen(false);
                    }}
                  >
                    <div className="tutorial-option-top">
                      <span className="tutorial-option-title">{preset.meta.title}</span>
                      <span className={`badge badge-${preset.meta.badgeTone}`}>
                        {preset.meta.badgeTone === 'warning' && <AlertTriangle size={11} />}
                        {preset.meta.badge}
                      </span>
                    </div>
                    <span className="tutorial-option-desc">{preset.meta.description}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="navbar-center hide-mobile">
        <div className="btn-group" style={{ display: 'flex', gap: 4 }}>
          <button
            id="undo-btn"
            type="button"
            className="btn btn-icon"
            title="Undo (Ctrl+Z)"
            disabled={!canUndo}
            onClick={onUndo}
          >
            <Undo2 size={15} />
          </button>
          <button
            id="redo-btn"
            type="button"
            className="btn btn-icon"
            title="Redo (Ctrl+Y)"
            disabled={!canRedo}
            onClick={onRedo}
          >
            <Redo2 size={15} />
          </button>
          <button
            id="reset-tutorial-btn"
            type="button"
            className="btn btn-sm"
            title="Reset current tutorial to its initial state"
            onClick={onResetTutorial}
          >
            <RotateCcw size={13} />
            Reset
          </button>
        </div>

        {currentMeta.languageLabel.includes('Python') && (
          <button
            type="button"
            className="runtime-pill"
            title={
              pyodideStatus === 'ready'
                ? 'Running genuine CPython 3.12 via Pyodide WebAssembly'
                : 'Using Instant MiniPython engine. Click to load full CPython 3.12 (Pyodide WASM).'
            }
            onClick={pyodideStatus === 'idle' ? onLoadPyodide : undefined}
            style={{ cursor: pyodideStatus === 'idle' ? 'pointer' : 'default' }}
          >
            <span className={`runtime-dot ${pyodideStatus === 'loading' ? 'loading' : ''}`} />
            {pyodideStatus === 'ready'
              ? 'Pyodide 3.12 WASM'
              : pyodideStatus === 'loading'
                ? 'Loading Pyodide...'
                : 'Instant Python'}
          </button>
        )}
      </div>

      <div className="navbar-right">
        <button
          id="missions-toggle-btn"
          type="button"
          className={`btn btn-sm ${missionsOpen ? 'btn-active' : ''}`}
          onClick={onToggleMissions}
          title="Open 5–10 minute auto-verified seminar missions"
        >
          <Target size={14} color={completedMissionCount === totalMissionCount ? 'var(--output-accent)' : 'var(--torii-600)'} />
          <span>Missions</span>
          <span
            className={`badge ${
              completedMissionCount === totalMissionCount ? 'badge-interactive' : 'badge-default'
            }`}
            style={{ padding: '1px 5px', fontSize: 10.5 }}
          >
            {completedMissionCount}/{totalMissionCount}
          </span>
        </button>

        <button
          id="inspector-toggle-btn"
          type="button"
          className={`btn btn-sm ${inspectorOpen ? 'btn-active' : ''}`}
          onClick={onToggleInspector}
          data-tour="inspector-btn"
          title="Inspect Torii's internal Chunk → Version → Snapshot graph"
        >
          <GitBranch size={14} />
          <span className="hide-mobile">Inspector</span>
        </button>

        <button
          id="export-btn"
          type="button"
          className="btn btn-sm"
          onClick={onOpenExport}
          data-tour="export-btn"
          title="Preview reader view or export Augmented Markdown / JSON"
        >
          <Download size={14} />
          <span className="hide-mobile">Export</span>
        </button>

        <button
          id="walkthrough-btn"
          type="button"
          className="btn btn-primary btn-sm"
          onClick={onStartTour}
          title="Start interactive spotlight walkthrough"
        >
          <Compass size={14} />
          <span>Tour</span>
        </button>

        <button
          id="theme-toggle-btn"
          type="button"
          className="btn btn-icon btn-ghost"
          onClick={onToggleTheme}
          title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          aria-label="Toggle color theme"
        >
          {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
        </button>
      </div>
    </header>
  );
}
