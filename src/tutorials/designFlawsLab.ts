import { buildTutorialFromSpec } from '../engine/store';
import type { TutorialDocument } from '../engine/types';

const FLAWS_PY = `# Hidden helper definitions
TAX_RATE = 0.08
def format_usd(amount):
    return f"\${amount:.2f}"

# Flaw 1: Checkout total using hidden helper
subtotal = 100
total = subtotal * (1 + TAX_RATE)
print("Flaw 1 Total:", format_usd(total))

# Flaw 2: Side-effectful line repeated twice
score = 0
score += 10
print("Flaw 2 Score (expected 20, got?):", score)

# Flaw 3: Class method shown BEFORE class header
class Counter:
    def __init__(self, n):
        self.n = n
    def double(self):
        return self.n * 2

# Flaw 4: Function forked then "reverted"
def greet(name):
    return f"Hello, {name}!"

print("Flaw 4 Greeting:", greet("Seminar"))

# Flaw 5: Unlinked prose & forked drift
price = 100
discount = 0.20
print("Flaw 5 Final Price:", format_usd(price * (1 - discount)))`;

export function createDesignFlawsLabTutorial(): TutorialDocument {
  return buildTutorialFromSpec(
    {
      id: 'design-flaws-lab',
      title: 'Torii Stress Test: 5 Design Flaws & Edge Cases',
      subtitle: 'Interactive seminar lab uncovering real architectural & UX flaws in Torii (CHI 2020)',
      description:
        'A purposefully problematic tutorial that triggers 5 documented weaknesses of Torii’s chunk-location model: Hidden-Cell Ghost Dependencies, Duplicate-Line Execution Loss, IndentationError from Out-of-Order Fragments, the CHI Study Subtask C Revert Trap, and Stale Prose / Fork Drift.',
      badge: 'Design Flaws Lab',
      badgeTone: 'warning',
      languageLabel: 'Python 3',
      paperReference: 'Head et al., CHI 2020 — Limitations, Study Results (Subtask C), & torii-store architecture',
      defaultOutputKind: 'console',
      entryPath: 'flaws_lab.py',
    },
    [{ path: 'flaws_lab.py', language: 'python', content: FLAWS_PY }],
    [
      {
        type: 'text',
        variant: 'flaw',
        markdown: `## Welcome to the Torii Design Flaws Lab
Torii's core idea — linking snippets to **line numbers in a single Reference Implementation** — is remarkably clever, yet creates **five concrete failure modes** you can trigger and inspect live below. Open the **Chunk Inspector** in the top bar while exploring!`,
      },
      {
        type: 'snippet',
        path: 'flaws_lab.py',
        startLine: 1,
        endLine: 4,
        title: 'Hidden dependency: TAX_RATE & format_usd()',
        hidden: true,
      },
      {
        type: 'text',
        variant: 'flaw',
        markdown: `### Flaw #1 — Hidden-Cell "Ghost Dependencies" (Reader Illusion)
Torii lets authors hide boilerplate cells so outputs still run. Below, we calculate a checkout total using \`TAX_RATE\` and \`format_usd()\`. **Look at the output**: it succeeds (\`$108.00\`)!

**Why this is a flaw:** Neither \`TAX_RATE\` nor \`format_usd\` was ever shown to the reader (they live in the collapsed hidden line right above!). A student following the published tutorial gets \`NameError: name 'TAX_RATE' is not defined\`. Notice the **amber divergence warning** on the Output cell below!`,
      },
      {
        type: 'snippet',
        path: 'flaws_lab.py',
        startLine: 7,
        endLine: 9,
        title: 'Uses hidden TAX_RATE & format_usd()',
      },
      {
        type: 'output',
        kind: 'console',
        label: 'Output 1 — Works in Torii, Broken for Readers!',
      },
      {
        type: 'text',
        variant: 'flaw',
        markdown: `### Flaw #2 — Deduplication Breaks Repeated Side-Effectful Code
Suppose an author teaches a game loop by showing \`score += 10\` **twice** ("Step A: Collect coin", then "Step B: Collect bonus coin"), expecting \`score\` to reach \`20\`.

**Why this is a flaw:** Because both snippets link to **line 13** of \`flaws_lab.py\`, Torii assumes the second snippet is merely repeating context and **deduplicates it to execute only ONCE**! Check Output 2 below — \`score\` is \`10\`, not \`20\`!`,
      },
      {
        type: 'snippet',
        path: 'flaws_lab.py',
        startLine: 12,
        endLine: 13,
        title: 'Step A: Initialize score & collect first coin (+10)',
      },
      {
        type: 'snippet',
        path: 'flaws_lab.py',
        startLine: 13,
        endLine: 13,
        title: 'Step B: Collect second coin (+10) — silently deduplicated!',
      },
      {
        type: 'snippet',
        path: 'flaws_lab.py',
        startLine: 14,
        endLine: 14,
        title: 'Print score',
      },
      {
        type: 'output',
        kind: 'console',
        label: 'Output 2 — Deduplication Bug (10 instead of 20)',
      },
      {
        type: 'text',
        variant: 'flaw',
        markdown: `### Flaw #3 — Out-of-Order Fragments Trigger \`IndentationError\`
Torii promises freedom to introduce fragments out of order (e.g., explaining a method before its \`class\` declaration). Below, we explain \`def double(self):\` *before* introducing \`class Counter:\` — and place a Console Output right after the fragment.

**Try fixing it:** Look at Output 3 crashing with \`IndentationError: unexpected indent\`, even though \`flaws_lab.py\` is 100% valid Python! Now click the **↑ Move Up** button on the \`class Counter:\` snippet *below* Output 3 to drag it above Output 3 — watch the error vanish!`,
      },
      {
        type: 'snippet',
        path: 'flaws_lab.py',
        startLine: 20,
        endLine: 21,
        title: 'Indented method shown BEFORE class header',
      },
      {
        type: 'output',
        kind: 'console',
        label: 'Output 3 — Crashes with IndentationError!',
      },
      {
        type: 'snippet',
        path: 'flaws_lab.py',
        startLine: 17,
        endLine: 19,
        title: 'class Counter: header (move me above Output 3 to fix!)',
      },
      {
        type: 'text',
        variant: 'flaw',
        markdown: `### Flaw #4 — The CHI 2020 "Revert Edit" Trap (70% Study Failure Rate!)
In Head et al.'s user study (Page 8–9), **only 3 of 10 participants** completed Subtask C (reverting a localized edit). Below, \`greet()\` was forked locally to return \`"Howdy, ..."\`.

**Try breaking it right now:** Suppose you now want to revert \`greet()\` back to the original \`"Hello, ..."\` from \`flaws_lab.py\`. Select **lines 24–25** in \`flaws_lab.py\` on the left and click **Add Snippet**! Instead of reverting to \`"Hello"\`, Torii links the new snippet to the **active fork (\`"Howdy"\`)**! *(To actually revert in original Torii, authors had to copy, unsync AGAIN, and manually re-type the old code — or use our modernized **Revert to Ref** button.)*`,
      },
      {
        type: 'snippet',
        path: 'flaws_lab.py',
        startLine: 24,
        endLine: 25,
        title: 'Forked greet() — changed "Hello" to "Howdy"',
        fork: {
          label: 'Localized greeting experiment',
          newText: `def greet(name):
    return f"Howdy, {name}!"`,
        },
      },
      {
        type: 'snippet',
        path: 'flaws_lab.py',
        startLine: 27,
        endLine: 27,
        title: 'Call greet()',
      },
      {
        type: 'output',
        kind: 'console',
        label: 'Output 4 — Forked "Howdy" Output',
      },
      {
        type: 'text',
        variant: 'flaw',
        markdown: `### Flaw #5 — Unlinked Prose & One-Way Reference Drift After Forking
Look at this sentence right here: **"When \`price\` is \`100\` and \`discount\` is \`20%\`, the final price is \`$80.00\`."**

**Try this 5-second test:** Change \`price = 100\` to \`price = 250\` in \`flaws_lab.py\` (line 30).
- **Failure 5A (Stale Prose):** Output 5 updates to \`$200.00\`, yet the prose above *still falsely claims* \`$80.00\` — Torii links code and outputs, **never** inline values inside prose!
- **Failure 5B (Fork Drift):** Notice \`flaws_lab.py\` line 25 (\`"Hello"\`) can be edited freely, and it will **never** propagate to the forked \`greet()\` snippet above — creating silent clone drift as soon as an author forks a chunk!`,
      },
      {
        type: 'snippet',
        path: 'flaws_lab.py',
        startLine: 30,
        endLine: 32,
        title: 'Synced pricing snippet (prose above is NOT linked!)',
      },
      {
        type: 'output',
        kind: 'console',
        label: 'Output 5 — Updates Live While Prose Goes Stale',
      },
    ]
  );
}
