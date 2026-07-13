import type { ProjectTemplate } from '../domain/projects.js';
import { cloneTemplate } from '../domain/projects.js';

const templates: ProjectTemplate[] = [
  {
    id: 'creative-session',
    version: 1,
    name: 'Creative session',
    description: 'Move from a spark through a useful limit, make an image, then capture what emerged.',
    steps: [
      { id: 'oracle', title: 'Find a spark', description: 'Draw an Oracle reading to open the session.', destination: 'oracle', destination_options: [] },
      { id: 'constraint', title: 'Choose a constraint', description: 'Draw a practical creative limit to give the spark a shape.', destination: 'constraint', destination_options: [] },
      { id: 'canvas', title: 'Make the field', description: 'Create a Canvas work from the direction you have gathered.', destination: 'canvas', destination_options: [] },
      { id: 'diary', title: 'Reflect', description: 'Close the session with a Diary entry.', destination: 'diary', destination_options: [] },
    ],
  },
  {
    id: 'decision-reflection',
    version: 1,
    name: 'Decision reflection',
    description: 'Make a bounded choice, then write down what the result reveals rather than treating it as an order.',
    steps: [
      { id: 'decider', title: 'Explore the choice', description: 'Use Decider to surface one option and its recorded provenance.', destination: 'decider', destination_options: [] },
      { id: 'diary', title: 'Reflect', description: 'Write what you agree with, resist, or learned from the result.', destination: 'diary', destination_options: [] },
    ],
  },
  {
    id: 'daily-constellation',
    version: 1,
    name: 'Daily constellation',
    description: 'Compose Today, follow one strand into a chamber, and leave a short reflection.',
    steps: [
      { id: 'today', title: 'Compose today', description: 'Create or reopen today’s deterministic constellation.', destination: 'today', destination_options: [] },
      {
        id: 'chamber',
        title: 'Follow one strand',
        description: 'Choose the part of today’s constellation that feels useful now.',
        destination: null,
        destination_options: [
          { destination: 'oracle', label: 'Oracle', description: 'Follow today’s card stream into a reading.' },
          { destination: 'constraint', label: 'Constraint', description: 'Use today’s constraint stream as a creative limit.' },
          { destination: 'canvas', label: 'Canvas', description: 'Turn today’s palette and seed into an image.' },
        ],
      },
      { id: 'diary', title: 'Reflect', description: 'Capture one thought from the daily constellation.', destination: 'diary', destination_options: [] },
    ],
  },
];

export const BUILT_IN_PROJECT_TEMPLATES: readonly ProjectTemplate[] = Object.freeze(templates.map((template) => Object.freeze(template)));

export function getProjectTemplate(id: string): ProjectTemplate {
  const template = BUILT_IN_PROJECT_TEMPLATES.find((candidate) => candidate.id === id);
  if (!template) throw new Error(`unknown project template: ${id}`);
  return cloneTemplate(template);
}
