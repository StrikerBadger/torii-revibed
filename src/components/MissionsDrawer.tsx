import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  HelpCircle,
  RotateCcw,
  Target,
  Trophy,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { SEMINAR_MISSIONS, type MissionEvents } from '../engine/missions';

export interface MissionsDrawerProps {
  currentTutorialId: string;
  completedIds: string[];
  events: MissionEvents;
  onSelectTutorial: (id: string) => void;
  onResetProgress: () => void;
  onClose: () => void;
}

export function MissionsDrawer({
  currentTutorialId,
  completedIds,
  events,
  onSelectTutorial,
  onResetProgress,
  onClose,
}: MissionsDrawerProps) {
  const [openHints, setOpenHints] = useState<Record<string, boolean>>({});

  const completedCount = completedIds.length;
  const totalCount = SEMINAR_MISSIONS.length;
  const allDone = completedCount === totalCount;
  const pct = Math.round((completedCount / totalCount) * 100);

  return (
    <aside className="inspector-drawer" aria-label="Seminar Missions">
      <div className="pane-header">
        <div className="pane-header-title">
          <Target size={14} color="var(--torii-600)" />
          <span>Seminar Missions</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {completedCount > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={onResetProgress}
              title="Reset mission progress"
            >
              <RotateCcw size={13} />
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            title="Close missions"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="inspector-body">
        <div className={`chunk-card ${allDone ? 'mission-complete-banner' : ''}`}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 700, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {allDone ? (
                <>
                  <Trophy size={14} color="var(--output-accent)" />
                  All 5 Missions Complete!
                </>
              ) : (
                <>5–10 Min Hands-On Lab</>
              )}
            </span>
            <span className={`badge ${allDone ? 'badge-interactive' : 'badge-default'}`}>
              {completedCount}/{totalCount}
            </span>
          </div>
          <div className="mission-progress-track">
            <div className="mission-progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
            {allDone
              ? 'You explored linked editing, out-of-order authoring, localized forks, and two core CHI 2020 design flaws!'
              : 'Complete these 5 short tasks — each checks off automatically as you interact with Torii.'}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {SEMINAR_MISSIONS.map((m) => {
            const done = completedIds.includes(m.id);
            const isOnRightTut = currentTutorialId === m.tutorialId;
            const hintOpen = Boolean(openHints[m.id]);

            return (
              <div key={m.id} className={`mission-card ${done ? 'done' : ''}`}>
                <div className="mission-card-head">
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7 }}>
                    {done ? (
                      <CheckCircle2
                        size={16}
                        color="var(--output-accent)"
                        style={{ flexShrink: 0, marginTop: 1 }}
                      />
                    ) : (
                      <Circle
                        size={16}
                        color="var(--border-strong)"
                        style={{ flexShrink: 0, marginTop: 1 }}
                      />
                    )}
                    <div>
                      <div className="mission-title">
                        {m.number}. {m.title}
                      </div>
                      <div className="mission-meta">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <Clock size={10} /> {m.duration}
                        </span>
                        <span>·</span>
                        <span>{m.tutorialLabel}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <p className="mission-summary">{m.summary}</p>

                {m.id === 'revert-trap' && !done && (
                  <div className="mission-substeps">
                    <span className={events.triggeredRevertTrap ? 'sub-done' : ''}>
                      {events.triggeredRevertTrap ? '✓' : '○'} Trigger Revert Trap
                    </span>
                    <span className={events.usedRevertToRef ? 'sub-done' : ''}>
                      {events.usedRevertToRef ? '✓' : '○'} Click "Revert to Ref"
                    </span>
                  </div>
                )}

                <div className="mission-actions">
                  {!isOnRightTut && !done ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => onSelectTutorial(m.tutorialId)}
                    >
                      Open {m.tutorialLabel}
                      <ArrowRight size={12} />
                    </button>
                  ) : (
                    <span className="mission-status-tag">
                      {done ? 'Completed ✓' : 'Active here'}
                    </span>
                  )}

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() =>
                      setOpenHints((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                    }
                  >
                    <HelpCircle size={12} />
                    {hintOpen ? 'Hide Hint' : 'Hint'}
                  </button>
                </div>

                {hintOpen && <div className="mission-hint">{m.hint}</div>}
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
