import { buildTutorialFromSpec } from '../engine/store';
import type { TutorialDocument } from '../engine/types';

const SHAPES_PY = `import math

class Shape:
    def __init__(self, x, y):
        self.x = x
        self.y = y
        self.description = "A geometric shape"
        self.author = "Rhia"

    def area(self):
        return self.x * self.y

    def perimeter(self):
        return 2 * self.x + 2 * self.y

    def describe(self, text):
        self.description = text

    def scaleSize(self, scale):
        self.x = self.x * scale
        self.y = self.y * scale

rectangle = Shape(100, 45)
print("Area:", rectangle.area())
print("Perimeter:", rectangle.perimeter())

rectangle.scaleSize(0.5)
print("Scaled area:", rectangle.area())`;

export function createOopPythonTutorial(): TutorialDocument {
  return buildTutorialFromSpec(
    {
      id: 'oop-python',
      title: 'Object-Oriented Python: Classes & Shapes',
      subtitle: 'Adapted from Rhia’s walkthrough in Head et al. (CHI 2020, Figure 4)',
      description:
        'Showcases every core Torii capability: live two-way linked editing, out-of-order code presentation, syntactically-incomplete method fragments, deduplicated repeated lines, hidden boilerplate, Program Snapshots, and localized forks.',
      badge: 'Paper Classic',
      badgeTone: 'default',
      languageLabel: 'Python 3',
      paperReference: 'Head et al., CHI 2020 — Section "Tool Design: Torii" (Fig. 4)',
      defaultOutputKind: 'console',
      entryPath: 'shapes.py',
    },
    [{ path: 'shapes.py', language: 'python', content: SHAPES_PY }],
    [
      {
        type: 'text',
        markdown: `## Building Your First Python Class

In this tutorial, we will build a reusable \`Shape\` class step by step. Notice how Torii lets us **present code in the best pedagogical order** — showing how to *use* the class before defining every method, and hiding distracting imports.`,
      },
      {
        type: 'snippet',
        path: 'shapes.py',
        startLine: 1,
        endLine: 1,
        title: 'Hidden boilerplate imports',
        hidden: true,
      },
      {
        type: 'text',
        markdown: `### 1. Start with the Goal (Out-of-Order Presentation)
Before writing any class boilerplate, here is what we want to do: instantiate a \`Shape\` with width \`100\` and height \`45\`, and print its area.

> **Try linked editing:** Change \`100\` to \`90\` below (or in \`shapes.py\` on the left) and watch the Reference Implementation and every Console Output update live!`,
      },
      {
        type: 'snippet',
        path: 'shapes.py',
        startLine: 23,
        endLine: 24,
        title: 'Usage shown before declaration',
      },
      {
        type: 'text',
        markdown: `### 2. Define the \`Shape\` Class & Constructor
Now let's introduce the class header and \`__init__\` method. Even though this snippet is **syntactically incomplete** without the methods we'll add later, Torii links it cleanly to lines 3–8 of \`shapes.py\`.`,
      },
      {
        type: 'snippet',
        path: 'shapes.py',
        startLine: 3,
        endLine: 8,
        title: 'Class header & __init__',
      },
      {
        type: 'text',
        markdown: `Look closely at the two assignment lines inside \`__init__\`. We can **repeat** those exact lines in their own focused snippet to explain instance attributes — Torii knows they come from lines 5–6 and will only execute them **once**!`,
      },
      {
        type: 'snippet',
        path: 'shapes.py',
        startLine: 5,
        endLine: 6,
        title: 'Repeated lines (deduplicated at runtime)',
      },
      {
        type: 'text',
        markdown: `### 3. Add the \`area()\` Method Fragment
In a standard Jupyter notebook, you cannot show an indented method outside its \`class\` block. In Torii, we show just \`area(self)\` in isolation — click **Program Snapshot** on this snippet to see how Torii stitches it back into \`class Shape\` in reference line order!`,
      },
      {
        type: 'snippet',
        path: 'shapes.py',
        startLine: 10,
        endLine: 11,
        title: 'Isolated method fragment',
      },
      {
        type: 'output',
        kind: 'console',
        label: 'Console Output — Checkpoint 1',
      },
      {
        type: 'text',
        markdown: `### 4. Add \`perimeter()\` & Verify Both Metrics
Let's expose \`perimeter(self)\` and print its value. Notice that the new output below automatically inherits every snippet above it.`,
      },
      {
        type: 'snippet',
        path: 'shapes.py',
        startLine: 13,
        endLine: 14,
        title: 'perimeter() method',
      },
      {
        type: 'snippet',
        path: 'shapes.py',
        startLine: 25,
        endLine: 25,
        title: 'Print perimeter',
      },
      {
        type: 'output',
        kind: 'console',
        label: 'Console Output — Checkpoint 2',
      },
      {
        type: 'text',
        markdown: `### 5. Localized Evolution with \`Sync edits\` OFF
Suppose we now introduce \`scaleSize(self, scale)\`, and for teaching purposes we want this step to log a message when scaling — **without** modifying \`shapes.py\` or earlier outputs. This snippet has **Sync edits turned OFF** (a localized fork).`,
      },
      {
        type: 'snippet',
        path: 'shapes.py',
        startLine: 19,
        endLine: 21,
        title: 'Localized fork of scaleSize()',
        fork: {
          label: 'Added debug print in tutorial step 5',
          newText: `    def scaleSize(self, scale):
        print(f"Scaling shape by {scale}x...")
        self.x = self.x * scale
        self.y = self.y * scale`,
        },
      },
      {
        type: 'snippet',
        path: 'shapes.py',
        startLine: 27,
        endLine: 28,
        title: 'Scale and print updated area',
      },
      {
        type: 'output',
        kind: 'console',
        label: 'Console Output — Final Checkpoint',
      },
    ]
  );
}
