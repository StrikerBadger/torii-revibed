import type { TutorialDocument, TutorialMeta } from '../engine/types';
import { createCanvasGameTutorial } from './canvasGame';
import { createDesignFlawsLabTutorial } from './designFlawsLab';
import { createEmptyTutorial } from './emptyTutorial';
import { createMaintenanceLabTutorial } from './maintenanceLab';
import { createOopPythonTutorial } from './oopPython';

export interface TutorialPreset {
  id: string;
  meta: TutorialMeta;
  create: () => TutorialDocument;
}

const oop = createOopPythonTutorial();
const maintenance = createMaintenanceLabTutorial();
const canvas = createCanvasGameTutorial();
const flaws = createDesignFlawsLabTutorial();
const empty = createEmptyTutorial();

export const TUTORIAL_PRESETS: TutorialPreset[] = [
  { id: oop.meta.id, meta: oop.meta, create: createOopPythonTutorial },
  { id: maintenance.meta.id, meta: maintenance.meta, create: createMaintenanceLabTutorial },
  { id: canvas.meta.id, meta: canvas.meta, create: createCanvasGameTutorial },
  { id: flaws.meta.id, meta: flaws.meta, create: createDesignFlawsLabTutorial },
  { id: empty.meta.id, meta: empty.meta, create: createEmptyTutorial },
];

export function createTutorialById(id: string): TutorialDocument {
  const preset = TUTORIAL_PRESETS.find((p) => p.id === id) || TUTORIAL_PRESETS[0];
  return preset.create();
}
