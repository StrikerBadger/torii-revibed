import { buildTutorialFromSpec } from '../engine/store';
import type { TutorialDocument } from '../engine/types';

const INDEX_HTML = `<div class="stage">
  <canvas id="canvas" width="420" height="170"></canvas>
  <div class="hud">Torii Live Canvas — edit code to update live</div>
</div>`;

const STYLES_CSS = `.stage {
  background: #141413;
  padding: 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
canvas {
  background: #1e1e1c;
  border: 1px solid #33322e;
  border-radius: 8px;
  display: block;
  max-width: 100%;
  height: auto;
}
.hud {
  color: #a8a29e;
  font: 11px/1.2 monospace;
}`;

const SKETCH_JS = `const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const ball = {
  x: 110,
  y: 85,
  vx: 3.2,
  vy: 2.3,
  radius: 16,
  color: "#e0533c"
};

function drawBall() {
  ctx.fillStyle = "#1e1e1c";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.beginPath();
  ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
  ctx.fillStyle = ball.color;
  ctx.fill();
}

function updatePhysics() {
  ball.x += ball.vx;
  ball.y += ball.vy;
  if (ball.x + ball.radius > canvas.width || ball.x - ball.radius < 0) ball.vx *= -1;
  if (ball.y + ball.radius > canvas.height || ball.y - ball.radius < 0) ball.vy *= -1;
}

function loop() {
  if (typeof updatePhysics === "function") updatePhysics();
  drawBall();
  requestAnimationFrame(loop);
}

loop();`;

export function createCanvasGameTutorial(): TutorialDocument {
  return buildTutorialFromSpec(
    {
      id: 'canvas-game',
      title: 'Interactive Canvas Physics (Multi-File HTML + JS)',
      subtitle: 'Why notebooks aren’t enough for UI, game, and visualization tutorials',
      description:
        'Demonstrates multi-file tutorial authoring (HTML + CSS + JS) with incremental Live HTML Preview outputs — inspired by Figure 1 (game sprite tutorial) and HtmlOutput in andrewhead/torii.',
      badge: 'Live HTML',
      badgeTone: 'interactive',
      languageLabel: 'HTML / JS',
      paperReference: 'Head et al., CHI 2020 — Page 1–2 (Game/UI motivation) & HtmlOutput widget',
      defaultOutputKind: 'html',
      entryPath: 'index.html',
    },
    [
      { path: 'index.html', language: 'html', content: INDEX_HTML },
      { path: 'styles.css', language: 'css', content: STYLES_CSS },
      { path: 'sketch.js', language: 'javascript', content: SKETCH_JS },
    ],
    [
      {
        type: 'text',
        markdown: `## Building an Interactive Canvas Animation
In CHI 2020 (Page 2), Head et al. point out that computational notebooks fall short for **UI, game, and visualization tutorials** because code is best explained as incremental refinements across multiple files. Here we link \`index.html\`, \`styles.css\` (hidden boilerplate), and \`sketch.js\` into **live embedded previews**!`,
      },
      {
        type: 'snippet',
        path: 'styles.css',
        startLine: 1,
        endLine: 18,
        title: 'Hidden stage styling (styles.css)',
        hidden: true,
      },
      {
        type: 'text',
        markdown: `### 1. Create the Canvas & Ball State
First, we add the \`<canvas>\` markup and define our ball's starting position, radius, and vermilion color. **Try changing \`color\` to \`"#38bdf8"\` or \`radius\` to \`26\`** — every live preview below updates immediately!`,
      },
      {
        type: 'snippet',
        path: 'index.html',
        startLine: 1,
        endLine: 4,
        title: 'Canvas container markup',
      },
      {
        type: 'snippet',
        path: 'sketch.js',
        startLine: 1,
        endLine: 11,
        title: 'Canvas context & ball object',
      },
      {
        type: 'text',
        markdown: `### 2. Draw the Ball (Static Checkpoint)
Next, let's introduce \`drawBall()\` and the animation \`loop()\` — notice we haven't added \`updatePhysics()\` yet, so Preview 1 shows a calm static ball:`,
      },
      {
        type: 'snippet',
        path: 'sketch.js',
        startLine: 13,
        endLine: 21,
        title: 'drawBall() renderer',
      },
      {
        type: 'snippet',
        path: 'sketch.js',
        startLine: 30,
        endLine: 36,
        title: 'Animation loop',
      },
      {
        type: 'output',
        kind: 'html',
        label: 'Live Preview 1 — Static Ball',
      },
      {
        type: 'text',
        markdown: `### 3. Add Wall-Bounce Physics (Out-of-Order Refinement!)
Even though \`updatePhysics()\` sits *above* \`loop()\` in \`sketch.js\`, we introduce it **after** the static preview. Torii inserts it at lines 23–28 in the snapshot — bringing Preview 2 to life!`,
      },
      {
        type: 'snippet',
        path: 'sketch.js',
        startLine: 23,
        endLine: 28,
        title: 'updatePhysics() bounce logic',
      },
      {
        type: 'output',
        kind: 'html',
        label: 'Live Preview 2 — Bouncing Animation',
      },
      {
        type: 'text',
        markdown: `### 4. Motion Trails via Localized Fork
Finally, let's fork \`drawBall()\` (Sync edits **OFF**) so the canvas clears with a semi-transparent veil \`rgba(30, 30, 28, 0.18)\` instead of solid paint — creating smooth comet trails only in Preview 3 while Preview 1 & 2 stay crisp!`,
      },
      {
        type: 'snippet',
        path: 'sketch.js',
        startLine: 13,
        endLine: 21,
        title: 'Forked drawBall() with motion trail',
        fork: {
          label: 'Semi-transparent clear for motion trails',
          newText: `function drawBall() {
  ctx.fillStyle = "rgba(30, 30, 28, 0.18)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.beginPath();
  ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
  ctx.fillStyle = ball.color;
  ctx.fill();
}`,
        },
      },
      {
        type: 'output',
        kind: 'html',
        label: 'Live Preview 3 — Comet Trails Fork',
      },
    ]
  );
}
