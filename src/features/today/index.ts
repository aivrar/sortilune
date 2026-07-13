import type { AppContext } from '../../domain/contracts.js';
import type { SavedArchiveRecord } from '../../archive/repository.js';
import { assignmentForDate } from '../../domain/practices.js';
import type { RouteReference } from '../../domain/settings.js';
import { isStableId } from '../../domain/identifiers.js';
import { clear, h } from '../../lib/dom.js';
import { toast } from '../../chambers/lottery/_shared.js';
import { makeIllustration } from '../../chambers/oracle/illustration.js';
import { ActionBar, Dialog, EmptyState, ErrorState, ResultStage, Skeleton, type DialogController } from '../../ui/primitives.js';
import { hexToBytesStrict } from './crypto.js';
import {
  createDailyRecord,
  type DailyRecord,
  type DailyRecordSourceInput,
} from './daily-record.js';
import { PersistentNistCertificateCache } from './certificate-cache.js';
import { NistBeaconClient, NistSourceError, type DailyVerification } from './nist.js';
import { DailyRecordRepository } from './repository.js';
import { currentLocalDate, localDayBounds, systemTimeZone } from './time.js';

export const id = 'today';

type TodayState =
  | { kind: 'loading'; message: string }
  | { kind: 'new' }
  | { kind: 'error'; code: string; detail: string }
  | { kind: 'corrupt'; errors: Array<{ path: string; detail: string }> }
  | { kind: 'daily'; daily: DailyRecord; verification: DailyVerification; reopened: boolean; visuals: DailyVisuals };

interface DailyVisuals {
  oracleSvg: string;
  canvasSvg: string;
}

const canvasLoaders = {
  constellation: () => import('../../chambers/canvas/generators/constellation.js'),
  spectral: () => import('../../chambers/canvas/generators/spectral.js'),
  particles: () => import('../../chambers/canvas/generators/particles.js'),
  lissajous: () => import('../../chambers/canvas/generators/lissajous.js'),
  voronoi: () => import('../../chambers/canvas/generators/voronoi.js'),
  interference: () => import('../../chambers/canvas/generators/interference.js'),
} as const;

let rootElement: HTMLElement | null = null;
let context: AppContext | null = null;
let routeReference: RouteReference | undefined;
let repository: DailyRecordRepository | null = null;
let client: NistBeaconClient | null = null;
let state: TodayState = { kind: 'loading', message: 'Reading the local sky…' };
let lifecycle = 0;
let receiptDialog: DialogController | null = null;
let localDate = '';
let timeZone = '';

export async function mount(root: HTMLElement, appContext: AppContext, route?: RouteReference): Promise<void> {
  const token = ++lifecycle;
  rootElement = root;
  context = appContext;
  routeReference = route;
  repository = new DailyRecordRepository(appContext.archive);
  client = new NistBeaconClient({ cache: new PersistentNistCertificateCache() });
  timeZone = systemTimeZone();
  localDate = currentLocalDate(timeZone);
  state = { kind: 'loading', message: 'Looking for today in your Archive…' };
  render();

  try {
    const shared = await repository.find(localDate, timeZone, 1, 'nist');
    if (token !== lifecycle) return;
    if (shared.status === 'found') {
      await showDaily(shared.daily, true, token, { path: shared.archive.path, record: shared.archive.record });
      return;
    }
    if (shared.status === 'corrupt') {
      state = { kind: 'corrupt', errors: shared.errors };
      render();
      return;
    }
    const local = await repository.find(localDate, timeZone, 1, 'local');
    if (token !== lifecycle) return;
    if (local.status === 'found') {
      await showDaily(local.daily, true, token, { path: local.archive.path, record: local.archive.record });
      return;
    }
    if (local.status === 'corrupt') state = { kind: 'corrupt', errors: local.errors };
    else state = { kind: 'new' };
    render();
  } catch (error) {
    if (token !== lifecycle) return;
    state = { kind: 'error', code: 'archive-unavailable', detail: messageOf(error) };
    render();
  }
}

export function unmount(): void {
  lifecycle += 1;
  receiptDialog?.close();
  receiptDialog = null;
  rootElement = null;
  context = null;
  routeReference = undefined;
  repository = null;
  client = null;
}

function render(): void {
  if (!rootElement) return;
  clear(rootElement);
  const frame = h('div', { class: `chamber-frame today-frame reveal today-${state.kind}` }, [
    h('header', { class: 'today-header' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, ['Daily root · ', presentationDate()]),
        h('h1', { class: 'chamber-title-big', 'data-page-title': 'true', tabindex: -1 }, ['Today']),
        h('p', { class: 'chamber-tagline' }, ['One public root, composed into a constellation for this local day.']),
      ]),
      h('div', { class: 'today-zone mono small', title: 'IANA time zone used for deterministic day bounds' }, [timeZone]),
    ]),
    renderBody(),
  ]);
  rootElement.append(frame);
}

function renderBody(): HTMLElement {
  if (state.kind === 'loading') {
    return ResultStage({
      label: 'Today loading',
      status: 'loading',
      className: 'today-state-stage',
      children: [Skeleton(4), h('p', { class: 'muted center-x' }, [state.message])],
    });
  }
  if (state.kind === 'new') {
    return ResultStage({
      label: 'New daily constellation',
      status: 'idle',
      className: 'today-state-stage',
      children: [EmptyState(
        'The day is uncomposed',
        'Sortilune will request the first compatible NIST pulse inside your local day, verify it, then derive nine independent streams. Nothing is saved until every strict check passes.',
        ActionBar({
          label: 'New day actions',
          primary: [button('Compose today', beginNist, 'btn btn-primary')],
          secondary: [button('How verification works', openExplanation, 'btn btn-ghost')],
        }),
      )],
    });
  }
  if (state.kind === 'error') {
    const copy = errorCopy(state.code, state.detail);
    return ResultStage({
      label: 'Today unavailable',
      status: 'error',
      className: 'today-state-stage',
      children: [ErrorState(copy.title, copy.detail, ActionBar({
        label: 'Today error actions',
        primary: [button('Try NIST again', beginNist, 'btn btn-primary')],
        secondary: [
          button('Create clearly local fallback', beginLocal, 'btn'),
          button('Verification details', openExplanation, 'btn btn-ghost'),
        ],
      }))],
    });
  }
  if (state.kind === 'corrupt') {
    return ResultStage({
      label: 'Corrupt daily record',
      status: 'error',
      className: 'today-state-stage',
      children: [ErrorState(
        'Today’s saved record needs attention',
        `Sortilune found ${state.errors.length} damaged or inconsistent record${state.errors.length === 1 ? '' : 's'} and will not replace it silently.`,
        ActionBar({
          label: 'Corrupt record actions',
          primary: [button('Open Archive folder', revealArchive, 'btn btn-primary')],
          secondary: [button('Inspect details', openCorruptionDetails, 'btn btn-ghost')],
        }),
      )],
    });
  }
  return renderConstellation(state);
}

function renderConstellation(view: Extract<TodayState, { kind: 'daily' }>): HTMLElement {
  const daily = view.daily;
  const oracle = objectValue(daily.outputs.oracle);
  const card = objectValue(oracle.card);
  const constraint = objectValue(daily.outputs.constraint);
  const diary = objectValue(daily.outputs.diary);
  const canvas = objectValue(daily.outputs.canvas);
  const symphony = objectValue(daily.outputs.symphony);
  const local = daily.source.kind === 'local';
  const stage = ResultStage({
    label: `Daily constellation for ${daily.local_date}`,
    status: 'result',
    className: `today-constellation${local ? ' is-local' : ' is-shared'}`,
    children: [
      h('div', { class: 'today-source-line' }, [
        h('div', { class: `today-source-seal${local ? ' is-local' : ''}` }, [
          h('span', { class: 'today-source-mark', 'aria-hidden': 'true' }, [local ? '◇' : '✦']),
          h('span', null, [local ? 'Local fallback' : 'NIST shared sky']),
          h('span', { class: 'mono' }, [`edition ${daily.edition}`]),
        ]),
        h('span', { class: 'muted small' }, [view.reopened ? 'Restored from Archive · no entropy consumed' : 'Archived once · immutable edition']),
      ]),
      h('div', { class: 'today-composition' }, [
        h('section', { class: 'today-oracle', 'aria-labelledby': 'today-oracle-title' }, [
          h('div', { class: 'today-region-label' }, ['Oracle · signal']),
          h('div', { class: 'today-oracle-art', html: view.visuals.oracleSvg, 'aria-hidden': 'true' }, []),
          h('div', { class: 'today-oracle-copy' }, [
            h('h2', { id: 'today-oracle-title' }, [String(card.name ?? 'Unknown card')]),
            h('p', { class: 'today-oracle-category' }, [String(card.category ?? 'cosmic')]),
            h('p', null, [String(card.description ?? '')]),
            button('Open in Oracle', () => openOracle(daily, oracle), 'btn btn-small'),
          ]),
        ]),
        h('section', { class: 'today-canvas', 'aria-labelledby': 'today-canvas-title' }, [
          h('div', { class: 'today-region-label' }, ['Canvas · field']),
          h('div', { class: 'today-canvas-art', html: view.visuals.canvasSvg, 'aria-hidden': 'true' }, []),
          h('div', { class: 'today-canvas-caption' }, [
            h('h2', { id: 'today-canvas-title' }, [titleCase(String(canvas.generator ?? 'constellation'))]),
            button('Open in Canvas', () => openCanvas(daily, canvas), 'btn btn-small btn-ghost'),
          ]),
        ]),
        h('section', { class: 'today-constraint', 'aria-labelledby': 'today-constraint-title' }, [
          h('div', { class: 'today-region-label' }, [`Constraint · ${String(constraint.category ?? '')}`]),
          h('blockquote', { id: 'today-constraint-title' }, [String(constraint.text ?? '')]),
          button('Carry into Constraint', () => openConstraint(daily, constraint), 'btn btn-small'),
        ]),
        h('section', { class: 'today-diary', 'aria-labelledby': 'today-diary-title' }, [
          h('div', { class: 'today-region-label' }, ['Diary · coordinates']),
          h('h2', { id: 'today-diary-title' }, [String(diary.question ?? '')]),
          h('div', { class: 'today-coordinates', 'aria-label': 'Daily word, number, color, and direction' }, [
            coordinate('word', diary.word),
            coordinate('number', diary.number),
            h('span', { class: 'today-coordinate' }, [
              h('span', { class: 'today-coordinate-key' }, ['color']),
              h('span', { class: 'today-color-swatch', style: { background: String(diary.color ?? '#888888') }, 'aria-hidden': 'true' }, []),
              h('span', { class: 'mono' }, [String(diary.color ?? '')]),
            ]),
            coordinate('direction', diary.direction),
          ]),
          button('Evening reflection', () => openDiary(daily, diary), 'btn btn-primary'),
        ]),
        h('section', { class: 'today-symphony', 'aria-labelledby': 'today-symphony-title' }, [
          h('div', { class: 'today-region-label' }, ['Symphony · motif']),
          h('div', { class: 'today-motif', 'aria-hidden': 'true' }, motifBars(symphony)),
          h('div', { class: 'today-symphony-copy' }, [
            h('h2', { id: 'today-symphony-title' }, [`${String(symphony.tempo_bpm ?? '')} BPM · D Dorian`]),
            button('Open in Symphony', () => openSymphony(daily, symphony), 'btn btn-small btn-ghost'),
          ]),
        ]),
      ]),
      renderPracticeCallout(daily.local_date),
      renderVerification(view),
      ActionBar({
        label: 'Daily constellation actions',
        primary: [button('Evening reflection', () => openDiary(daily, diary), 'btn btn-primary')],
        secondary: [
          button('View receipt', () => openReceipt(daily), 'btn'),
          button('Print journal', () => context?.navigate('journal', { record_id: daily.id }), 'btn'),
          button('Copy receipt data', () => copyReceipt(daily), 'btn btn-ghost'),
          button('Alternate edition', alternateEdition, 'btn btn-ghost'),
        ],
      }),
    ],
  });
  return stage;
}

function renderPracticeCallout(localDate: string): HTMLElement {
  const plans = context?.practices.snapshot.store.plans ?? [];
  const assignment = plans.map((plan) => assignmentForDate(plan, localDate)).find(Boolean);
  return h('section', { class: 'today-practice-callout', 'aria-labelledby': 'today-practice-title' }, [
    h('div', { class: 'today-practice-callout-copy' }, [
      h('span', { class: 'today-region-label' }, ['Practice · optional']),
      h('h2', { id: 'today-practice-title' }, [assignment?.activity ?? (plans.length ? 'No practice scheduled today' : 'Add a gentle practice')]),
      h('p', { class: 'small muted' }, [assignment ? `${assignment.plan_name} · skipping is always neutral` : 'Creative prompts without streaks, pressure, or health claims.']),
    ]),
    button(assignment ? 'Open practice' : 'Set up practices', () => context?.navigate('practices'), 'btn'),
  ]);
}

function renderVerification(view: Extract<TodayState, { kind: 'daily' }>): HTMLElement {
  const labels: Array<[keyof DailyVerification, string]> = [
    ['schema', 'Schema'],
    ['output_hash', 'Output'],
    ['certificate_digest', 'Certificate'],
    ['signature', 'Signature'],
    ['live_refetch', 'Live refetch'],
    ['adjacent_links', 'Previous link'],
  ];
  return h('details', { class: 'today-verification' }, [
    h('summary', null, [
      h('span', null, ['Verification facts']),
      h('span', { class: 'today-verification-summary' }, [verificationSummary(view.verification)]),
    ]),
    h('div', { class: 'today-verification-grid' }, labels.map(([key, label]) => {
      const fact = view.verification[key];
      return h('div', { class: `today-verification-fact is-${fact.status}` }, [
        h('span', { class: 'today-verification-dot', 'aria-hidden': 'true' }, [fact.status === 'verified' ? '✓' : fact.status === 'failed' ? '×' : '·']),
        h('span', null, [h('strong', null, [label]), h('span', { class: 'small muted' }, [fact.detail])]),
      ]);
    })),
    view.daily.source.kind === 'nist'
      ? ActionBar({
        label: 'Verification actions',
        primary: [button('Verify cached signature + live pulse', () => reverify(view.daily), 'btn btn-small')],
        secondary: [button('How to read these facts', openExplanation, 'btn btn-small btn-ghost')],
      })
      : h('p', { class: 'small muted' }, ['Local fallback is reproducible from its archived root, but it has no public NIST signature or chain.']),
  ]);
}

async function beginNist(): Promise<void> {
  const token = lifecycle;
  if (!repository || !client) return;
  state = { kind: 'loading', message: 'Requesting and verifying the first NIST pulse inside this local day…' };
  render();
  try {
    const source = await client.fetchDay(localDayBounds(localDate, timeZone));
    if (token !== lifecycle) return;
    const daily = await createDailyRecord({ localDate, timeZone, source: { kind: 'nist', value: source } });
    const saved = await repository.saveOnce(daily);
    const archived = saved.record.payload as unknown as DailyRecord;
    await showDaily(archived, JSON.stringify(archived) !== JSON.stringify(daily), token, saved);
  } catch (error) {
    if (token !== lifecycle) return;
    state = {
      kind: 'error',
      code: error instanceof NistSourceError ? error.code : 'generation-failed',
      detail: messageOf(error),
    };
    render();
  }
}

async function beginLocal(): Promise<void> {
  const token = lifecycle;
  if (!repository) return;
  state = { kind: 'loading', message: 'Creating a clearly labeled local fallback…' };
  render();
  try {
    const daily = await createDailyRecord({ localDate, timeZone, source: { kind: 'local' } });
    const saved = await repository.saveOnce(daily);
    const archived = saved.record.payload as unknown as DailyRecord;
    await showDaily(archived, JSON.stringify(archived) !== JSON.stringify(daily), token, saved);
  } catch (error) {
    if (token !== lifecycle) return;
    state = { kind: 'error', code: 'local-generation-failed', detail: messageOf(error) };
    render();
  }
}

async function alternateEdition(): Promise<void> {
  if (state.kind !== 'daily' || !repository) return;
  const current = state.daily;
  const token = lifecycle;
  state = { kind: 'loading', message: `Composing immutable edition ${current.edition + 1}…` };
  render();
  try {
    let source: DailyRecordSourceInput;
    if (current.source.kind === 'nist') {
      source = {
        kind: 'nist',
        value: {
          pulse: current.source.nist.pulse,
          certificatePem: current.source.nist.certificate_pem,
          requestedAt: current.source.nist.requested_at,
          requestedEpochMs: current.source.nist.requested_epoch_ms,
          requestUrl: current.source.nist.request_url,
          verification: current.verification,
        },
      };
    } else {
      source = {
        kind: 'local',
        rootValue: hexToBytesStrict(current.source.root_value, 64),
        generatedAt: current.source.local.generated_at,
      };
    }
    const daily = await createDailyRecord({
      localDate: current.local_date,
      timeZone: current.time_zone,
      edition: current.edition + 1,
      source,
    });
    const saved = await repository.saveOnce(daily);
    const archived = saved.record.payload as unknown as DailyRecord;
    await showDaily(archived, JSON.stringify(archived) !== JSON.stringify(daily), token, saved);
  } catch (error) {
    if (token !== lifecycle) return;
    state = { kind: 'error', code: 'alternate-failed', detail: messageOf(error) };
    render();
  }
}

async function showDaily(
  daily: DailyRecord,
  reopened: boolean,
  token: number,
  saved?: SavedArchiveRecord,
): Promise<void> {
  const visuals = await createVisuals(daily);
  if (token !== lifecycle) return;
  state = { kind: 'daily', daily, verification: daily.verification, reopened, visuals };
  render();
  if (saved && context && routeReference) {
    try {
      await context.projects.captureToday(routeReference, saved);
    } catch (error) {
      toast(`Today is saved, but project progress could not be recorded: ${messageOf(error)}`, 'danger');
    }
  }
}

async function createVisuals(daily: DailyRecord): Promise<DailyVisuals> {
  const oracle = objectValue(daily.outputs.oracle);
  const card = objectValue(oracle.card);
  const canvas = objectValue(daily.outputs.canvas);
  let oracleSvg = '';
  let canvasSvg = '';
  try {
    oracleSvg = makeIllustration({
      rawBytes: hexToBytesStrict(String(oracle.illustration_seed), 64),
      deck: 'cosmic',
      card,
      size: 380,
    });
  } catch {
    oracleSvg = '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="34" fill="none" stroke="currentColor"/></svg>';
  }
  try {
    const generator = String(canvas.generator) as keyof typeof canvasLoaders;
    const loader = canvasLoaders[generator];
    if (!loader) throw new Error('unknown Canvas generator');
    const module = await loader();
    canvasSvg = module.generate(hexToBytesStrict(String(canvas.seed), 64), { width: 640, height: 400 });
  } catch {
    canvasSvg = '<svg viewBox="0 0 640 400" xmlns="http://www.w3.org/2000/svg"><path d="M40 300 Q180 80 320 220 T600 100" fill="none" stroke="currentColor"/></svg>';
  }
  return { oracleSvg, canvasSvg };
}

async function reverify(daily: DailyRecord): Promise<void> {
  if (!client || daily.source.kind !== 'nist' || state.kind !== 'daily') return;
  const prior = state;
  const token = lifecycle;
  toast('Checking cached cryptography and live NIST reference…', 'info');
  try {
    const verification = await client.verifyStored(
      daily.source.nist.pulse,
      daily.source.nist.certificate_pem,
      { liveRefetch: true, adjacentLinks: true },
    );
    if (token !== lifecycle || state !== prior) return;
    state = { ...prior, verification };
    render();
    toast(verification.live_refetch.status === 'verified' ? 'Live NIST pulse matches.' : 'Verification facts updated.', 'success');
  } catch (error) {
    if (token !== lifecycle || state !== prior) return;
    toast(`Live verification could not finish: ${messageOf(error)}`, 'danger');
  }
}

function openOracle(daily: DailyRecord, oracle: Record<string, unknown>): void {
  navigate('oracle', daily, {
    daily_card_index: String(oracle.card_index ?? ''),
    daily_seed: String(oracle.illustration_seed ?? ''),
  });
}

function openConstraint(daily: DailyRecord, constraint: Record<string, unknown>): void {
  navigate('constraint', daily, {
    daily_category: String(constraint.category ?? ''),
    daily_item_index: String(constraint.item_index ?? ''),
  });
}

function openDiary(daily: DailyRecord, diary: Record<string, unknown>): void {
  navigate('diary', daily, {
    daily_date: daily.local_date,
    daily_prompt_index: String(diary.prompt_index ?? ''),
    daily_word_index: String(diary.word_index ?? ''),
    daily_number: String(diary.number ?? ''),
    daily_color: String(diary.color ?? ''),
    daily_direction: String(diary.direction ?? ''),
  });
}

function openCanvas(daily: DailyRecord, canvas: Record<string, unknown>): void {
  navigate('canvas', daily, {
    daily_generator: String(canvas.generator ?? ''),
    daily_seed: String(canvas.seed ?? ''),
  });
}

function openSymphony(daily: DailyRecord, symphony: Record<string, unknown>): void {
  navigate('symphony', daily, {
    daily_motif: JSON.stringify({
      tempo: symphony.tempo_bpm,
      notes: symphony.midi_notes,
      durations: symphony.beat_durations,
    }),
  });
}

function navigate(destination: string, daily: DailyRecord, values: Record<string, string>): void {
  const projectId = routeReference?.params.project_id;
  const params = {
    daily_record_id: daily.id,
    daily_stream: destination,
    ...values,
    ...(isStableId(projectId) ? { project_id: projectId } : {}),
  };
  context?.navigate(destination, params).catch((error) => toast(`Could not open ${destination}: ${messageOf(error)}`, 'danger'));
}

function openReceipt(daily: DailyRecord): void {
  receiptDialog?.close();
  const pre = h('pre', { class: 'today-receipt selectable', tabindex: 0 }, [JSON.stringify(daily, null, 2)]);
  receiptDialog = Dialog({
    title: `Today receipt · ${daily.local_date} · edition ${daily.edition}`,
    className: 'today-receipt-dialog',
    content: [
      h('p', { class: 'muted small' }, ['Public reproducibility data, content snapshots, derivation labels, and separate verification facts. It is not proof of interpretation, authorship, or file creation time.']),
      pre,
      ActionBar({ label: 'Receipt actions', primary: [button('Copy receipt data', () => copyReceipt(daily), 'btn btn-primary')] }),
    ],
  });
  receiptDialog.open();
}

async function copyReceipt(daily: DailyRecord): Promise<void> {
  const text = `${JSON.stringify(daily, null, 2)}\n`;
  try {
    if (!navigator.clipboard?.writeText) throw new Error('clipboard is unavailable');
    await navigator.clipboard.writeText(text);
    toast('Today receipt copied.', 'success');
  } catch {
    openReceipt(daily);
    toast('Select the receipt text to copy it manually.', 'info');
  }
}

function openExplanation(): void {
  receiptDialog?.close();
  receiptDialog = Dialog({
    title: 'How Today is verified',
    content: [
      h('p', null, ['Sortilune asks NIST for a pulse inside the exact local-day interval, validates its fields, recomputes its SHA-512 output, checks the certificate digest, and verifies the RSA signature before creating a shared constellation.']),
      h('p', null, ['Schema, output, certificate, signature, live refetch, and adjacent chain links remain separate facts. Offline cryptographic verification can stay valid while live refetch is unknown.']),
      h('p', { class: 'muted' }, ['The pulse is public. Today is reproducible, not secret, and it does not prove anyone’s identity or interpretation.']),
    ],
  });
  receiptDialog.open();
}

function openCorruptionDetails(): void {
  if (state.kind !== 'corrupt') return;
  receiptDialog?.close();
  receiptDialog = Dialog({
    title: 'DailyRecord diagnostics',
    content: state.errors.map((error) => h('div', { class: 'today-corrupt-row' }, [
      h('code', null, [error.path]),
      h('p', null, [error.detail]),
    ])),
  });
  receiptDialog.open();
}

async function revealArchive(): Promise<void> {
  try {
    const path = await context?.archive.reveal();
    if (path) toast(`Opened ${path}`, 'success');
  } catch (error) {
    toast(`Could not open Archive: ${messageOf(error)}`, 'danger');
  }
}

function coordinate(label: string, value: unknown): HTMLElement {
  return h('span', { class: 'today-coordinate' }, [
    h('span', { class: 'today-coordinate-key' }, [label]),
    h('strong', null, [String(value ?? '')]),
  ]);
}

function motifBars(symphony: Record<string, unknown>): HTMLElement[] {
  const notes = Array.isArray(symphony.midi_notes) ? symphony.midi_notes : [];
  const durations = Array.isArray(symphony.beat_durations) ? symphony.beat_durations : [];
  return notes.slice(0, 8).map((note, index) => h('span', {
    style: {
      height: `${24 + (Number(note) - 48) * 4}px`,
      width: `${8 + Number(durations[index] ?? 1) * 3}px`,
    },
  }, []));
}

function button(label: string, action: () => void | Promise<void>, className = 'btn'): HTMLButtonElement {
  return h('button', { class: className, type: 'button', onclick: action }, [label]) as HTMLButtonElement;
}

function presentationDate(): string {
  if (!localDate || !timeZone) return 'today';
  const bounds = localDayBounds(localDate, timeZone);
  return new Intl.DateTimeFormat(undefined, { timeZone, weekday: 'long', month: 'long', day: 'numeric' }).format(bounds.startEpochMs + 12 * 60 * 60 * 1000);
}

function errorCopy(code: string, detail: string): { title: string; detail: string } {
  const title = ({
    unavailable: 'NIST is quiet right now',
    'no-pulse': 'No NIST pulse belongs to this local day',
    'out-of-day': 'NIST returned a pulse from another day',
    'unsupported-profile': 'NIST changed an unsupported field',
    'output-mismatch': 'The pulse output did not verify',
    'certificate-mismatch': 'The NIST certificate digest did not match',
    'signature-invalid': 'The NIST pulse signature was invalid',
    'archive-unavailable': 'Today could not read the Archive',
  } as Record<string, string>)[code] ?? 'Today could not be composed';
  return { title, detail: `${detail} No local fallback was created automatically.` };
}

function verificationSummary(verification: DailyVerification): string {
  const values = Object.values(verification);
  const verified = values.filter((fact) => fact.status === 'verified').length;
  const failedCount = values.filter((fact) => fact.status === 'failed').length;
  return failedCount ? `${failedCount} failed · ${verified} verified` : `${verified} verified · ${values.length - verified} separate unknown/not applicable`;
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function titleCase(value: string): string {
  return value.replaceAll('-', ' ').replace(/\b\w/gu, (letter) => letter.toUpperCase());
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
