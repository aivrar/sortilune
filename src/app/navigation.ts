import { CHAMBER_BY_ID, BRAND_ICON } from '../chambers/manifest.js';

export interface NavigationItem {
  id: string;
  label: string;
  description: string;
  icon: string;
  keywords: string[];
}

export interface NavigationGroup {
  id: string;
  label: string;
  items: NavigationItem[];
}

const stroke = 'fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';
const todayIcon = `<svg viewBox="0 0 24 24" ${stroke}><circle cx="12" cy="12" r="7"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/><circle cx="12" cy="12" r="1.5"/></svg>`;
const projectIcon = `<svg viewBox="0 0 24 24" ${stroke}><path d="M4 6.5h6l1.5 2H20v10H4z"/><path d="M8 13h8M12 10v6"/></svg>`;
const practiceIcon = `<svg viewBox="0 0 24 24" ${stroke}><path d="M5 17c3-6 7-9 14-10-1 7-4 11-10 12"/><path d="M5 17c2 0 3 1 4 3M10 14l2 2"/></svg>`;
const archiveIcon = `<svg viewBox="0 0 24 24" ${stroke}><rect x="3" y="4" width="18" height="4" rx="1"/><rect x="4" y="8" width="16" height="12" rx="1"/><line x1="9" y1="13" x2="15" y2="13"/></svg>`;
const journalIcon = `<svg viewBox="0 0 24 24" ${stroke}><path d="M5 3.5h11a3 3 0 0 1 3 3v14H8a3 3 0 0 1-3-3z"/><path d="M8 3.5v17M11 8h5M11 12h5"/></svg>`;

function chamber(id: keyof typeof CHAMBER_BY_ID, keywords: string[] = []): NavigationItem {
  const value = CHAMBER_BY_ID[id];
  if (!value) throw new Error(`Unknown chamber navigation destination: ${String(id)}`);
  return {
    id: value.id,
    label: value.displayName.replace(/^The\s+/u, ''),
    description: value.tagline,
    icon: value.icon,
    keywords: [value.id, value.displayName, value.tagline, ...keywords],
  };
}

export const NAVIGATION_GROUPS: NavigationGroup[] = [
  {
    id: 'home',
    label: 'Home',
    items: [{
      id: 'today',
      label: 'Today',
      description: 'Your daily constellation.',
      icon: todayIcon,
      keywords: ['home', 'daily', 'constellation', 'ritual'],
    }],
  },
  { id: 'consult', label: 'Consult', items: [chamber('oracle', ['cards', 'draw']), chamber('constraint', ['prompt', 'discipline'])] },
  { id: 'decide', label: 'Decide', items: [chamber('decider', ['choice', 'options']), chamber('lottery', ['coin', 'dice', 'picker'])] },
  { id: 'create', label: 'Create', items: [chamber('diary', ['journal', 'write']), chamber('canvas', ['art', 'wallpaper'])] },
  { id: 'observe', label: 'Observe', items: [chamber('symphony', ['audio', 'planet', 'live'])] },
  { id: 'verify', label: 'Verify', items: [chamber('beacon', ['checksum', 'nist', 'pulse'])] },
  {
    id: 'workspace',
    label: 'Workspace',
    items: [{
      id: 'projects',
      label: 'Projects',
      description: 'Multi-step creative workspaces.',
      icon: projectIcon,
      keywords: ['workflow', 'workspace', 'creative session'],
    }, {
      id: 'practices',
      label: 'Practices',
      description: 'Gentle optional creative prompts.',
      icon: practiceIcon,
      keywords: ['practice', 'prompt', 'creative', 'observation', 'break'],
    }],
  },
  {
    id: 'archive',
    label: 'Memory',
    items: [{
      id: 'archive',
      label: 'Archive',
      description: 'Browse saved records.',
      icon: archiveIcon,
      keywords: ['history', 'saved', 'records', 'memory'],
    }, {
      id: 'journal',
      label: 'Journal Export',
      description: 'Preview and print selected memories.',
      icon: journalIcon,
      keywords: ['export', 'print', 'pdf', 'html', 'journal'],
    }],
  },
];

export const NAVIGATION_ITEMS = NAVIGATION_GROUPS.flatMap((group) => group.items);
export const NAVIGATION_BY_ID = new Map(NAVIGATION_ITEMS.map((item) => [item.id, item]));
export const APP_MARK = BRAND_ICON;

export function groupForDestination(destination: string): NavigationGroup | undefined {
  return NAVIGATION_GROUPS.find((group) => group.items.some((item) => item.id === destination));
}
