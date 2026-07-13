import type { Relation } from '../../domain/archive-record.js';
import type { LegacyEntropyProvenance } from '../../domain/contracts.js';
import type { RouteReference } from '../../domain/settings.js';
import { isStableId } from '../../domain/identifiers.js';

export interface DailyRouteContext {
  dailyRecordId: string;
  projectId?: string;
  params: Readonly<Record<string, string>>;
}

export function readDailyRouteContext(route?: RouteReference): DailyRouteContext | null {
  const params = route?.params ?? {};
  const dailyRecordId = params.daily_record_id;
  if (!isStableId(dailyRecordId)) return null;
  const projectId = isStableId(params.project_id) ? params.project_id : undefined;
  return {
    dailyRecordId,
    ...(projectId ? { projectId } : {}),
    params: Object.freeze({ ...params }),
  };
}

export function relationsFromDailyRoute(route?: RouteReference): Relation[] {
  const context = readDailyRouteContext(route);
  if (!context) return [];
  const relations: Relation[] = [{
    kind: 'daily-record',
    target_id: context.dailyRecordId as Relation['target_id'],
    target_schema: 'sortilune.daily-record.v1',
    metadata: { origin: 'today' },
  }];
  if (context.projectId) {
    relations.push({
      kind: 'project',
      target_id: context.projectId as Relation['target_id'],
      target_schema: 'sortilune.project.v1',
      metadata: { origin: 'today' },
    });
  }
  return relations;
}

export function dailyDerivedProvenance(
  route: RouteReference | undefined,
  raw: string,
  label: string,
): LegacyEntropyProvenance | null {
  const context = readDailyRouteContext(route);
  if (!context || !raw) return null;
  return {
    source_id: 'daily-record',
    source_name: 'Today derived stream',
    flavor: 'derived',
    description: `${label} derived from archived DailyRecord ${context.dailyRecordId}`,
    fetched_at: new Date().toISOString(),
    raw,
    signature: null,
    extra: {
      daily_record_id: context.dailyRecordId,
      daily_stream: context.params.daily_stream ?? 'unknown',
      verification_state: 'derived from archived DailyRecord',
    },
  };
}
