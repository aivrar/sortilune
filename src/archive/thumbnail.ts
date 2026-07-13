import type { NormalizedArchiveItem } from './repository.js';

export interface ArchiveThumbnail {
  hue: number;
  secondaryHue: number;
  angle: number;
  orbit: number;
  mark: string;
  label: string;
}

const MARKS = ['◐', '◇', '✦', '⌁', '△', '○', '⋮', '◫', '✧'];

export function archiveThumbnail(item: Pick<NormalizedArchiveItem, 'id' | 'chamber' | 'type'>): ArchiveThumbnail {
  const hash = fnv1a(`${item.id}\0${item.chamber}\0${item.type}`);
  const hue = hash % 360;
  return Object.freeze({
    hue,
    secondaryHue: (hue + 70 + ((hash >>> 8) % 80)) % 360,
    angle: (hash >>> 12) % 360,
    orbit: 28 + ((hash >>> 18) % 28),
    mark: MARKS[hash % MARKS.length]!,
    label: `${item.chamber} ${item.type} deterministic preview`,
  });
}

function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
