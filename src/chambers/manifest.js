/**
 * The eight chambers. The single source of truth for navigation order,
 * display names, taglines, phase-in-roadmap, and SVG line icons.
 * All icons: 24×24, single 1.5px stroke, currentColor, cosmic-instrumentation
 * vocabulary (dials, crosshairs, orbital lines, brackets, tick marks).
 */

const stroke = `fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"`;

export const CHAMBERS = [
  {
    id: 'oracle',
    displayName: 'The Oracle',
    tagline: 'Daily draw from the universe.',
    description: 'Pick a deck, draw a card with physical randomness, see where the entropy came from. Tarot, I-Ching, Runes, and an original cosmic deck. Every draw is archived forever, with its provenance.',
    phase: 4,
    icon: `<svg viewBox="0 0 24 24" ${stroke}>
      <path d="M16.5 5 A8 8 0 1 0 16.5 19 A6 6 0 1 1 16.5 5 Z"/>
      <line x1="4" y1="12" x2="2.5" y2="12"/>
      <line x1="22" y1="12" x2="20.5" y2="12"/>
    </svg>`,
  },
  {
    id: 'decider',
    displayName: 'The Decider',
    tagline: 'A choice cast by entropy.',
    description: 'Pose a question, list the options, pick a source. High-stakes mode requires NIST with no silent fallback and generates a shareable decision receipt.',
    phase: 3,
    icon: `<svg viewBox="0 0 24 24" ${stroke}>
      <line x1="3" y1="9" x2="21" y2="9"/>
      <line x1="12" y1="9" x2="12" y2="20"/>
      <circle cx="5" cy="9" r="1.5"/>
      <circle cx="19" cy="9" r="1.5"/>
      <path d="M9 20 H15"/>
    </svg>`,
  },
  {
    id: 'diary',
    displayName: 'The Diary',
    tagline: 'Write against the day’s pulse.',
    description: 'Each entry anchored to a NIST beacon pulse. The universe gives you a question, a color, a number, a direction, a word — you write against it. Markdown, plain files, calendar browse.',
    phase: 5,
    icon: `<svg viewBox="0 0 24 24" ${stroke}>
      <line x1="3" y1="16" x2="21" y2="16"/>
      <circle cx="16" cy="13" r="3"/>
      <line x1="6" y1="18" x2="6" y2="21"/>
      <line x1="11" y1="18" x2="11" y2="21"/>
      <line x1="20" y1="18" x2="20" y2="21"/>
    </svg>`,
  },
  {
    id: 'constraint',
    displayName: 'The Constraint',
    tagline: 'A discipline drawn at random.',
    description: 'Inspired by Eno’s Oblique Strategies. Creative, behavioral, perceptual, linguistic, whimsical — drawn from physical entropy. Accept or pass; what you accept is archived.',
    phase: 4,
    icon: `<svg viewBox="0 0 24 24" ${stroke}>
      <path d="M7 4 H4 V20 H7"/>
      <path d="M17 4 H20 V20 H17"/>
      <line x1="9" y1="12" x2="11" y2="12"/>
      <line x1="13" y1="12" x2="15" y2="12"/>
    </svg>`,
  },
  {
    id: 'canvas',
    displayName: 'The Canvas',
    tagline: 'Generative artwork from real entropy.',
    description: 'Constellations, stellar spectra, particle traces, Lissajous figures, Voronoi cosmic webs, wave interference. Each piece is a portrait of this moment in the universe. Export PNG; set as wallpaper.',
    phase: 6,
    icon: `<svg viewBox="0 0 24 24" ${stroke}>
      <line x1="12" y1="2.5" x2="12" y2="8"/>
      <line x1="12" y1="16" x2="12" y2="21.5"/>
      <line x1="2.5" y1="12" x2="8" y2="12"/>
      <line x1="16" y1="12" x2="21.5" y2="12"/>
      <circle cx="12" cy="12" r="2"/>
      <circle cx="12" cy="12" r="6"/>
    </svg>`,
  },
  {
    id: 'symphony',
    displayName: 'The Symphony',
    tagline: 'Live sound from a living planet.',
    description: 'Earthquakes, weather, and beacon pulses interpreted as tones in D Dorian. The planet is the orchestra. Save a readable session event log; exact audio replay is not yet implemented.',
    phase: 7,
    icon: `<svg viewBox="0 0 24 24" ${stroke}>
      <path d="M4 12 A8 8 0 0 1 20 12"/>
      <path d="M7 12 A5 5 0 0 1 17 12"/>
      <path d="M10 12 A2 2 0 0 1 14 12"/>
      <circle cx="12" cy="12" r="0.6" fill="currentColor"/>
    </svg>`,
  },
  {
    id: 'beacon',
    displayName: 'The Beacon',
    tagline: 'Public-pulse checksum recipes.',
    description: 'Bind text to a public NIST pulse with SHA-256 and later recompute the checksum. This checks internal consistency; it does not prove when the text was written.',
    phase: 5,
    icon: `<svg viewBox="0 0 24 24" ${stroke}>
      <line x1="3" y1="12" x2="6" y2="12"/>
      <line x1="18" y1="12" x2="21" y2="12"/>
      <path d="M6 12 L9 12 L10.5 7 L12 17 L13.5 7 L15 12 L18 12"/>
    </svg>`,
  },
  {
    id: 'lottery',
    displayName: 'The Lottery',
    tagline: 'A tiny ritual for everyday picks.',
    description: 'Coin, dice, wheel, name-picker, random number, list shuffle. Quick, ritual, or receipt — three ceremony levels. Every flip carries its provenance.',
    phase: 3,
    icon: `<svg viewBox="0 0 24 24" ${stroke}>
      <rect x="4" y="4" width="16" height="16" rx="2.5"/>
      <circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/>
      <circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" stroke="none"/>
    </svg>`,
  },
];

export const CHAMBER_BY_ID = Object.fromEntries(CHAMBERS.map((c) => [c.id, c]));

/** SVG mark for the app brand: crescent moon with a small horizontal calibration tick. */
export const BRAND_ICON = `<svg viewBox="0 0 24 24" ${stroke}>
  <path d="M16.5 4.5 A8 8 0 1 0 16.5 19.5 A6 6 0 1 1 16.5 4.5 Z"/>
</svg>`;
