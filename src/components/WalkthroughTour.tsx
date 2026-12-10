import { ArrowLeft, ArrowRight, Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface TourStep {
  selector: string;
  title: string;
  description: string;
  tryIt?: string;
  mobilePane?: 'reference' | 'tutorial';
}

const TOUR_STEPS: TourStep[] = [
  {
    selector: '[data-tour="brand"]',
    title: 'Welcome to Torii Revibed',
    description:
      'A modern browser reimagining of Torii (Head et al., CHI 2020). Torii keeps three tutorial artifacts automatically in sync: your Reference Implementation, flexibly-organized Code Snippets, and Live Outputs.',
    tryIt: 'Take this 60-second highlight walkthrough to learn every core feature before experimenting!',
  },
  {
    selector: '[data-tour="reference-pane"]',
    title: 'Reference Implementation & Coverage Rail',
    description:
      'Here lives your working source program. The colored S1, S2... chips in the gutter show which lines are linked into tutorial snippets. Click any chip to jump straight to that snippet.',
    tryIt: 'Highlight any lines in shapes.py and click "Add Snippet" — or hover between cells in the tutorial to insert a snippet anywhere.',
    mobilePane: 'reference',
  },
  {
    selector: '[data-tour="linked-snippet"]',
    title: 'Live Two-Way Linked Editing',
    description:
      'Every synced snippet is a live window into the Reference Implementation. Notice how S2 shows using Shape(100, 45) BEFORE the class is even defined — something standard notebooks cannot do!',
    tryIt: 'After the tour, change 100 to 90 right inside S2 (or shapes.py) and watch the source file and every console output below update simultaneously.',
    mobilePane: 'tutorial',
  },
  {
    selector: '[data-tour="hidden-cell"]',
    title: 'Hidden Boilerplate Cells',
    description:
      'Authors can hide distracting setup code (like imports or CSS) so readers stay focused. Hidden cells collapse into a dashed bar — yet Torii STILL includes them when executing Program Snapshots and Outputs!',
    tryIt: 'Click any hidden bar to reveal it, or click the eye icon on any cell to hide it.',
    mobilePane: 'tutorial',
  },
  {
    selector: '[data-tour="snapshot-tabs"]',
    title: 'Program Snapshot View',
    description:
      'Toggle any snippet between "Snippet" (focused lines) and "Program Snapshot" to inspect the exact assembled, deduplicated program Torii executes at that step — in Reference Implementation line order.',
    tryIt: 'Click "Program Snapshot" on S5 (the isolated area() method) to see how Torii stitches it back inside class Shape.',
    mobilePane: 'tutorial',
  },
  {
    selector: '[data-tour="sync-toggle"]',
    title: 'Localized Edits via "Sync edits" Forking',
    description:
      'Need to evolve a method later in the tutorial without changing earlier steps? Flip "Sync edits" OFF to fork a localized version. Edits apply from that snippet onward while earlier outputs stay untouched.',
    tryIt: 'Toggle "Sync edits" back ON to see Torii’s Merge / Discard dialog, or use "Revert to Ref".',
    mobilePane: 'tutorial',
  },
  {
    selector: '[data-tour="live-output"]',
    title: 'Auto-Updating Console & HTML Outputs',
    description:
      'Output cells assemble all snippets above them (including hidden ones), deduplicate repeated lines, and run right in your browser — supporting Python, JavaScript, and Live HTML Canvas previews.',
    tryIt: 'Click "+ Console Output" below any snippet to insert a new live checkpoint.',
    mobilePane: 'tutorial',
  },
  {
    selector: '[data-tour="tutorial-picker"]',
    title: 'Test Tutorials, Blank Mode & Missions!',
    description:
      'Switch between 5 presets here — including a Blank Tutorial, the CHI 2020 Study Task, an Interactive HTML Canvas tutorial, and the "Design Flaws Lab" with 5 real weaknesses of Torii!',
    tryIt: 'Open Missions in the top bar for 5 quick auto-verified challenges, or Export to preview Augmented Markdown.',
  },
];

export interface WalkthroughTourProps {
  open: boolean;
  onClose: () => void;
  onEnsureMobilePane?: (pane: 'reference' | 'tutorial') => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function WalkthroughTour({ open, onClose, onEnsureMobilePane }: WalkthroughTourProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [popPos, setPopPos] = useState<{ top: number; left: number }>({ top: 16, left: 16 });
  const popoverRef = useRef<HTMLDivElement>(null);

  const step = TOUR_STEPS[stepIdx];

  const handleClose = useCallback(() => {
    setStepIdx(0);
    onClose();
  }, [onClose]);

  const computePopoverPos = useCallback((targetRect: SpotlightRect | null) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const measured = popoverRef.current?.getBoundingClientRect();
    const popW = Math.min(measured?.width || 370, vw - margin * 2);
    const popH = Math.min(measured?.height || 320, vh - margin * 2);

    let top = (vh - popH) / 2;
    let left = (vw - popW) / 2;

    if (targetRect) {
      const spaceBottom = vh - (targetRect.top + targetRect.height) - margin;
      const spaceTop = targetRect.top - margin;
      const spaceRight = vw - (targetRect.left + targetRect.width) - margin;
      const spaceLeft = targetRect.left - margin;

      if (spaceBottom >= popH + 12) {
        top = targetRect.top + targetRect.height + 12;
        left = targetRect.left;
      } else if (spaceTop >= popH + 12) {
        top = targetRect.top - popH - 12;
        left = targetRect.left;
      } else if (spaceRight >= popW + 12) {
        left = targetRect.left + targetRect.width + 12;
        top = targetRect.top;
      } else if (spaceLeft >= popW + 12) {
        left = targetRect.left - popW - 12;
        top = targetRect.top;
      } else {
        // Not enough clear space around target (e.g., tall pane or phone screen):
        // Pin cleanly to bottom center (or top if target is at bottom) inside viewport
        const targetCenterY = targetRect.top + targetRect.height / 2;
        top = targetCenterY > vh / 2 ? margin : vh - popH - margin;
        left = (vw - popW) / 2;
      }
    }

    // Hard-clamp strictly inside visible viewport so Next/Back/Skip are ALWAYS reachable
    const clampedTop = Math.max(margin, Math.min(top, vh - popH - margin));
    const clampedLeft = Math.max(margin, Math.min(left, vw - popW - margin));
    setPopPos({ top: Math.round(clampedTop), left: Math.round(clampedLeft) });
  }, []);

  useEffect(() => {
    if (!open) return;

    if (step.mobilePane && onEnsureMobilePane) {
      onEnsureMobilePane(step.mobilePane);
    }

    let rafId = 0;
    let timer1 = 0;
    let timer2 = 0;

    const locateAndMeasure = (doScroll: boolean) => {
      const el = document.querySelector(step.selector) as HTMLElement | null;
      if (!el) {
        setRect(null);
        computePopoverPos(null);
        return;
      }

      if (doScroll) {
        el.scrollIntoView({
          behavior: 'instant' as ScrollBehavior,
          block: 'center',
          inline: 'nearest',
        });
      }

      const b = el.getBoundingClientRect();
      if (b.width === 0 && b.height === 0) {
        setRect(null);
        computePopoverPos(null);
        return;
      }

      const pad = 6;
      const top = Math.max(8, b.top - pad);
      const left = Math.max(8, b.left - pad);
      const bottom = Math.min(window.innerHeight - 8, b.bottom + pad);
      const right = Math.min(window.innerWidth - 8, b.right + pad);
      const nextRect: SpotlightRect = {
        top,
        left,
        width: Math.max(24, right - left),
        height: Math.max(24, bottom - top),
      };
      setRect(nextRect);
      computePopoverPos(nextRect);
    };

    const onViewportChange = () => locateAndMeasure(false);

    // Wait a tick if a mobile tab just switched so DOM is visible before scrolling
    rafId = requestAnimationFrame(() => locateAndMeasure(true));
    timer1 = window.setTimeout(() => locateAndMeasure(true), 80);
    timer2 = window.setTimeout(() => locateAndMeasure(false), 220);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open, step, onEnsureMobilePane, computePopoverPos]);

  // Re-clamp whenever popover's own height changes (e.g. text wraps differently per step)
  useLayoutEffect(() => {
    if (!open) return;
    computePopoverPos(rect);
    const node = popoverRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => computePopoverPos(rect));
    ro.observe(node);
    return () => ro.disconnect();
  }, [open, stepIdx, rect, computePopoverPos]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
      if (e.key === 'ArrowRight') {
        if (stepIdx < TOUR_STEPS.length - 1) setStepIdx((i) => i + 1);
        else handleClose();
      }
      if (e.key === 'ArrowLeft' && stepIdx > 0) {
        setStepIdx((i) => i - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, stepIdx, handleClose]);

  if (!open) return null;

  return (
    <div
      className="tour-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Torii Quick-Start Walkthrough"
    >
      <svg className="tour-svg-mask" onClick={handleClose}>
        <defs>
          <mask id="torii-spotlight-mask">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {rect && (
              <rect
                x={rect.left}
                y={rect.top}
                width={rect.width}
                height={rect.height}
                rx="10"
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgba(10, 9, 8, 0.62)"
          mask="url(#torii-spotlight-mask)"
        />
      </svg>

      {rect && (
        <div
          className="tour-spotlight-ring"
          style={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
          }}
        />
      )}

      <div
        ref={popoverRef}
        className="tour-popover"
        style={{ top: popPos.top, left: popPos.left }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="tour-popover-content">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="tour-step-badge">
              <Sparkles size={12} />
              Quick-Start · Step {stepIdx + 1} of {TOUR_STEPS.length}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={handleClose}
              aria-label="Close walkthrough"
            >
              <X size={15} />
            </button>
          </div>

          <h3 className="tour-title">{step.title}</h3>
          <p className="tour-desc">{step.description}</p>

          {step.tryIt && (
            <div className="tour-try-box">
              <strong>Try it:</strong> {step.tryIt}
            </div>
          )}
        </div>

        <div className="tour-footer">
          <div className="tour-dots" aria-hidden="true">
            {TOUR_STEPS.map((_, i) => (
              <span key={i} className={`tour-dot ${i === stepIdx ? 'active' : ''}`} />
            ))}
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleClose}>
              Skip
            </button>
            {stepIdx > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setStepIdx((i) => i - 1)}
              >
                <ArrowLeft size={13} />
                Back
              </button>
            )}
            <button
              id="tour-next-btn"
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                if (stepIdx < TOUR_STEPS.length - 1) setStepIdx((i) => i + 1);
                else handleClose();
              }}
            >
              {stepIdx < TOUR_STEPS.length - 1 ? (
                <>
                  Next
                  <ArrowRight size={13} />
                </>
              ) : (
                'Start Exploring'
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
