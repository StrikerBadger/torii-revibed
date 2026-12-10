import { buildTutorialFromSpec } from '../engine/store';
import type { TutorialDocument } from '../engine/types';

const EMPTY_PY = `# Write your Reference Implementation here!
# Then highlight any lines and click "+ Add Snippet" to link them into your tutorial.

`;

export function createEmptyTutorial(): TutorialDocument {
  return buildTutorialFromSpec(
    {
      id: 'empty-scratchpad',
      title: 'Blank Tutorial (Start from Scratch)',
      subtitle: 'Write your own Reference Implementation on the left and compose linked snippets & live outputs on the right',
      description:
        'An empty workspace with a clean main.py file and zero cells — ideal for authoring your own tutorial from scratch or completing Mission 2 (Out-of-Order Authoring).',
      badge: 'Empty',
      badgeTone: 'default',
      languageLabel: 'Python 3',
      defaultOutputKind: 'console',
      entryPath: 'main.py',
    },
    [{ path: 'main.py', language: 'python', content: EMPTY_PY }],
    []
  );
}
