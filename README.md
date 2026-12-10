# Torii Revibed ⛩️

A modern, zero-setup browser reimagining of **Torii** from:

> Andrew Head, Jason Jiang, James Smith, Marti A. Hearst, and Björn Hartmann.
> **Composing Flexibly-Organized Step-by-Step Tutorials from Linked Source Code, Snippets, and Outputs.** *CHI 2020* (Paper 669).

Inspired by the authors' original VS Code prototype ([`andrewhead/vscode-torii`](https://github.com/andrewhead/vscode-torii), [`andrewhead/torii`](https://github.com/andrewhead/torii), and [`andrewhead/torii-store`](https://github.com/andrewhead/torii-store)), **Torii Revibed** runs completely in the browser with no IDE extension or backend required — ideal for live in-class seminar demos.

## Key Features

- **Two-Way Linked Code Editing**: Edit code in either the **Reference Implementation** (left pane) or any synced **Snippet** (right pane) and watch changes propagate live across all linked copies and downstream outputs.
- **Flexible Code Organization**: Present code out of order (e.g., usage before class declaration), split classes/functions into syntactically incomplete fragments, repeat lines for focused explanation (deduplicated at runtime), and collapse boilerplate into **Hidden Cells** that still execute.
- **Program Snapshot View**: Toggle any snippet between **Snippet** and **Program Snapshot** to inspect the exact simulated reader program assembled in Reference Implementation line order, with per-line provenance tags (`S# · L#`, `Hidden`, `Fork v2`).
- **Localized Evolution (`Sync edits` Fork / Merge)**: Turn **Sync edits OFF** on a snippet to create a localized `ChunkVersion` fork affecting only that snippet and outputs below it. Re-enabling opens Torii's **Merge / Discard** dialog (plus a modernized **Revert to Ref** button for comparison).
- **In-Browser Live Execution**:
  - **Python 3**: Runs instantly via a zero-latency pure-TypeScript interpreter (`MiniPython`), with optional one-click upgrade to full CPython 3.12 via **Pyodide WebAssembly**.
  - **HTML / CSS / JS**: Live sandboxed `<iframe>` previews for multi-file UI, game, and visualization tutorials.
- **5–10 Minute Auto-Verified Seminar Missions**: Click **Missions (0/5)** in the navbar to open 5 hands-on challenges that automatically check off as students perform linked edits, out-of-order authoring, localized forks, `IndentationError` fixes, and the CHI 2020 Revert Trap.
- **Quick-Start Spotlight Walkthrough**: An interactive 8-step SVG spotlight tour that launches on first visit (and can be replayed anytime via **Tour**).
- **Chunk & Sync Inspector**: Visualize Torii's underlying `Chunk → ChunkVersion → Snippet` graph and detect **Reader vs. Snapshot Divergence** caused by hidden boilerplate.
- **Augmented Markdown Export & Reader Preview**: Preview or download Torii's augmented Markdown with expandable `<details><summary>View all code to this point</summary>` snapshots after every snippet, plus `.json` workspace save/import.

## Included Seminar Test Tutorials

1. **Object-Oriented Python: Classes & Shapes (`Paper Classic`)** — Adapted from Rhia's tutorial in CHI 2020 Figure 4 (`Shape`, `area()`, `perimeter()`, `scaleSize()`), showcasing out-of-order usage, method fragments, deduplicated repeated lines, hidden imports, and a localized fork.
2. **Functions & Default Arguments (`CHI Study Task`)** — Modeled on the CHI 2020 in-lab evaluation maintenance benchmark (Subtasks A: linked edit, B: localized fork, C: revert edit).
3. **Interactive Canvas Physics (`Live HTML`)** — Multi-file `index.html` + `styles.css` + `sketch.js` tutorial demonstrating incremental live visual previews (and why standard notebooks fall short for UI/game tutorials).
4. **Torii Stress Test: 5 Design Flaws & Edge Cases (`Design Flaws Lab`)** — A deliberately problematic tutorial uncovering 5 real design flaws of Torii's chunk-location model:
   - **Flaw #1**: *Hidden-Cell "Ghost Dependencies"* — outputs succeed in Torii while readers copying visible snippets hit `NameError`.
   - **Flaw #2**: *Deduplication Breaks Repeated Side-Effectful Code* — repeating `score += 10` from the same reference line only executes once (`10` instead of `20`).
   - **Flaw #3**: *Out-of-Order Fragments Trigger `IndentationError`* — putting an output after an indented method shown before its `class` header breaks the assembled snapshot even though the reference file is valid.
   - **Flaw #4**: *The CHI 2020 "Revert Edit" Trap (Subtask C — 70% failure rate)* — copying original lines from the Reference Implementation after a fork still attaches to the active fork instead of reverting.
   - **Flaw #5**: *Unlinked Prose & One-Way Fork Drift* — inline values in prose go stale when code updates, and forked chunks permanently stop receiving bugfixes from the Reference Implementation.
5. **Blank Tutorial (Start from Scratch) (`Empty`)** — An empty workspace with a clean starter `main.py` and zero cells for authoring a tutorial from scratch (used in Mission 2).

## Running Locally

```bash
npm install
npm run dev
```

To build a static bundle (ready for GitHub Pages, Vercel, or Netlify so every student can open it directly in their browser):

```bash
npm run build
npm run preview
```
