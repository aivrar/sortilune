import { createStableId, nowRfc3339, type Rfc3339Timestamp, type StableId } from './identifiers.js';

export type PracticeStatus = 'active' | 'paused' | 'stopped';

export interface PracticeActivity {
  id: StableId;
  title: string;
}

export interface PracticePlan {
  id: StableId;
  name: string;
  status: PracticeStatus;
  activities: PracticeActivity[];
  eligible_weekdays: number[];
  created_at: Rfc3339Timestamp;
  updated_at: Rfc3339Timestamp;
}

export interface PracticeStore {
  schema: 'sortilune.practice-store';
  schema_version: 1;
  updated_at: Rfc3339Timestamp;
  plans: PracticePlan[];
}

export interface PracticeAssignment {
  plan_id: StableId;
  plan_name: string;
  activity_id: StableId;
  activity: string;
  local_date: string;
  algorithm: 'sortilune.practice-assignment/v1';
}

export interface PracticeDraft {
  name: string;
  activities: string[];
  eligible_weekdays: number[];
}

export function emptyPracticeStore(timestamp = nowRfc3339()): PracticeStore {
  return { schema: 'sortilune.practice-store', schema_version: 1, updated_at: timestamp, plans: [] };
}

export function createPracticePlan(draft: PracticeDraft, timestamp = nowRfc3339()): PracticePlan {
  const normalized = normalizePracticeDraft(draft);
  return {
    id: createStableId(),
    name: normalized.name,
    status: 'active',
    activities: normalized.activities.map((title) => ({ id: createStableId(), title })),
    eligible_weekdays: normalized.eligible_weekdays,
    created_at: timestamp,
    updated_at: timestamp,
  };
}

export function normalizePracticeDraft(draft: PracticeDraft): PracticeDraft {
  const name = draft.name.normalize('NFC').trim().replace(/\s+/gu, ' ');
  if (!name || name.length > 120) throw new TypeError('Practice name must contain 1 to 120 characters.');
  const activities = [...new Set(draft.activities.map((item) => item.normalize('NFC').trim().replace(/\s+/gu, ' ')).filter(Boolean))];
  if (!activities.length || activities.length > 24 || activities.some((item) => item.length > 240)) {
    throw new TypeError('Add 1 to 24 distinct activities, each no longer than 240 characters.');
  }
  const eligible = [...new Set(draft.eligible_weekdays.map((value) => Math.trunc(value)))].sort((a, b) => a - b);
  if (!eligible.length || eligible.some((value) => value < 0 || value > 6)) throw new TypeError('Choose at least one eligible weekday.');
  return { name, activities, eligible_weekdays: eligible };
}

export function assignmentForDate(plan: PracticePlan, localDate: string): PracticeAssignment | null {
  if (plan.status !== 'active' || !/^\d{4}-\d{2}-\d{2}$/u.test(localDate)) return null;
  const weekday = new Date(`${localDate}T12:00:00Z`).getUTCDay();
  if (!plan.eligible_weekdays.includes(weekday) || !plan.activities.length) return null;
  const index = hash32(`${plan.id}\0${localDate}\0sortilune.practice-assignment/v1`) % plan.activities.length;
  const activity = plan.activities[index]!;
  return {
    plan_id: plan.id,
    plan_name: plan.name,
    activity_id: activity.id,
    activity: activity.title,
    local_date: localDate,
    algorithm: 'sortilune.practice-assignment/v1',
  };
}

export function clonePracticeStore(store: PracticeStore): PracticeStore {
  return structuredClone(store);
}

function hash32(value: string): number {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(value)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}
