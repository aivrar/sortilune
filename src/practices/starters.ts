import type { PracticeDraft } from '../domain/practices.js';

export interface PracticeStarter extends PracticeDraft {
  id: string;
  description: string;
}

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

export const PRACTICE_STARTERS: readonly PracticeStarter[] = Object.freeze([
  {
    id: 'creative-spark',
    name: 'Creative spark',
    description: 'A small invitation to make something without turning it into a performance target.',
    activities: ['Sketch one shape you noticed today.', 'Write six lines without editing.', 'Photograph an ordinary texture.', 'Make a tiny color palette from the room.'],
    eligible_weekdays: EVERY_DAY,
  },
  {
    id: 'notice-the-world',
    name: 'Notice the world',
    description: 'Brief observation prompts for attention and variety.',
    activities: ['Notice three different sounds.', 'Take a different familiar route.', 'Find a shadow with an interesting edge.', 'Spend five minutes looking closely at one object.'],
    eligible_weekdays: EVERY_DAY,
  },
  {
    id: 'screen-breath',
    name: 'Screen breath',
    description: 'Optional low-pressure breaks from the current screen.',
    activities: ['Look away from the screen and notice the farthest visible point.', 'Stand up and refill a drink.', 'Read one page on paper.', 'Listen to one song without multitasking.'],
    eligible_weekdays: [1, 2, 3, 4, 5],
  },
]);
