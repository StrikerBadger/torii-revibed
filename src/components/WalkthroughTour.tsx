import { ArrowLeft, ArrowRight, Sparkles, X } from 'lucide-react';
import { useEffect, useState } from 'react';

export interface TourStep {
  selector: string;
  title: string;
  description: string;
  tryIt?: string;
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
      'On the left lives your working source program. The colored S1, S2... chips in the gutter show exactly which lines are linked into tutorial snippets. Click any chip to jump straight to that snippet.',
    tryIt: 'Highlight any lines in shapes.py and click "Add Snippet" above the editor to extract a new linked snippet.',
  },
  {
    selector: '[data-tour="linked-snippet"]',
    title: 'Live Two-Way Linked Editing',
    description:
      'Every synced snippet is a live window into the Reference Implementation. Notice how S2 shows using Shape(100, 45) BEFORE the class is even defined — something standard notebooks cannot do!',
    tryIt: 'After the tour, change 100 to 90 right inside S2 (or shapes.py) and watch the source file and every console output below update simultaneously.',
  },
  {
    selector: '[data-tour="hidden-cell"]',
    title: 'Hidden Boilerplate Cells',
    description:
      'Authors can hide distracting setup code (like imports or CSS) so readers stay focused. Hidden cells collapse into a dashed bar — yet Torii STILL includes them when executing Program Snapshots and Outputs!',
    tryIt: 'Click any hidden bar to reveal it, or click the eye icon on any cell to hide it.',
  },
  {
    selector: '[data-tour="snapshot-tabs"]',
    title: 'Program Snapshot View',
    description:
      'Toggle any snippet between "Snippet" (focused lines) and "Program Snapshot" to inspect the exact assembled, deduplicated program Torii executes at that step — in Reference Implementation line order.',
    tryIt: 'Click "Program Snapshot" on S5 (the isolated area() method) to see how Torii stitches it back inside class Shape.',
  },
  {
    selector: '[data-tour="sync-toggle"]',
    title: 'Localized Edits via "Sync edits" Forking',
    description:
      'Need to evolve a method later in the tutorial without changing earlier steps? Flip "Sync edits" OFF to fork a localized version. Edits apply from that snippet onward while earlier outputs stay untouched.',
    tryIt: 'Toggle "Sync edits" back ON to see Torii’s Merge / Discard dialog, or use "Revert to Ref".',
  },
  {
    selector: '[data-tour="live-output"]',
    title: 'Auto-Updating Console & HTML Outputs',
    description:
      'Output cells assemble all snippets above them (including hidden ones), deduplicate repeated lines, and run right in your browser — supporting Python 3, JavaScript, and Live HTML Canvas previews.',
    tryIt: 'Click "+ Console Output" below any snippet to insert a new live checkpoint.',
  },
  {
    selector: '[data-tour="tutorial-picker"]',
    title: 'Test Tutorials & The Design Flaws Lab!',
    description:
      'Switch between 4 seminar tutorials here — including the CHI 2020 Study Maintenance Task, an Interactive HTML Canvas tutorial, and the "Design Flaws Lab" where you can deliberately trigger 5 real weaknesses of Torii!',
    tryIt: 'Open the Inspector and Export / Preview buttons on the top right to see Torii’s Chunk graph and Augmented Markdown output.',
  },
];

export interface WalkthroughTourProps {
  open: boolean;
  onClose: () => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function WalkthroughTour({ open, onClose }: WalkthroughTourProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);

  const step = TOUR_STEPS[stepIdx];

  const handleClose = () => {
    setStepIdx(0);
    onClose();
  };

  useEffect(() => {
    if (!open) return;

    const el = document.querySelector(step.selector) as HTMLElement | null;
    if (!el) {
      setRect(null);
      return;
    }

    el.scrollIntoView({ behavior: 'instant' as ScrollBehavior, block: 'center', inline: 'nearest' });

    const updateRect = () => {
      const b = el.getBoundingClientRect();
      const pad = 6;
      const top = Math.max(8, b.top - pad);
      const left = Math.max(8, b.left - pad);
      const bottom = Math.min(window.innerHeight - 8, b.bottom + pad);
      const right = Math.min(window.innerWidth - 8, b.right + pad);
      setRect({
        top,
        left,
        width: Math.max(24, right - left),
        height: Math.max(24, bottom - top),
      });
    };

    updateRect();
    const rafId = requestAnimationFrame(updateRect);
    const t = window.setTimeout(updateRect, 120);
    window.addEventListener('resize', updateRect);
    window.addEventListener('scroll', updateRect, true);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(t);
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('scroll', updateRect, true);
    };
  }, [open, step]);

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
  }, [open, stepIdx, onClose]);

  if (!open) return null;

  // Smart popover placement avoiding overlap with spotlight rect
  const popWidth = 370;
  const popHeight = 260;
  let popTop = window.innerHeight / 2 - popHeight / 2;
  let popLeft = window.innerWidth / 2 - popWidth / 2;

  if (rect) {
    const spaceRight = window.innerWidth - (rect.left + rect.width);
    const spaceLeft = rect.left;
    const spaceBottom = window.innerHeight - (rect.top + rect.height);
    const spaceTop = rect.top;

    if (spaceBottom >= popHeight + 18) {
      popTop = rect.top + rect.height + 14;
      popLeft = Math.min(Math.max(12, rect.left), window.innerWidth - popWidth - 12);
    } else if (spaceTop >= popHeight + 18) {
      popTop = Math.max(12, rect.top - popHeight - 14);
      popLeft = Math.min(Math.max(12, rect.left), window.innerWidth - popWidth - 12);
    } else if (spaceRight >= popWidth + 18) {
      popLeft = rect.left + rect.width + 14;
      popTop = Math.min(Math.max(12, rect.top), window.innerHeight - popHeight - 12);
    } else if (spaceLeft >= popWidth + 18) {
      popLeft = rect.left - popWidth - 14;
      popTop = Math.min(Math.max(12, rect.top), window.innerHeight - popHeight - 12);
    } else {
      popTop = Math.max(16, window.innerHeight - popHeight - 20);
      popLeft = Math.max(16, window.innerWidth - popWidth - 20);
    }
  }

  return (
    <div className="tour-overlay" role="dialog" aria-modal="true" aria-label="Torii Quick-Start Walkthrough">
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
          fill="rgba(18, 16, 14, 0.56)"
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
        className="tour-popover"
        style={{ top: popTop, left: popLeft }}
        onClick={(e) => e.stopPropagation()}
      >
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

        <div className="tour-footer">
          <div className="tour-dots" aria-hidden="true">
            {TOUR_STEPS.map((_, i) => (
              <span key={i} className={`tour-dot ${i === stepIdx ? 'active' : ''}`} />
            ))}
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleClose}
            >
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
