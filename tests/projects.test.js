import assert from 'node:assert/strict';
import test from 'node:test';
import { createProject, projectContextFromRoute, projectHandoff, projectRecordReference, projectRelation, relationProjectContext } from '../src/domain/projects.ts';
import { ProjectRepository } from '../src/projects/repository.ts';
import { BUILT_IN_PROJECT_TEMPLATES, getProjectTemplate } from '../src/projects/templates.ts';
import { normalizeProject, parseProjectJson, projectSemanticProblems } from '../src/projects/validation.ts';
import { ArchiveRepository } from '../src/archive/repository.ts';
import { ProjectService } from '../src/projects/service.ts';
import { relationsFromDailyRoute } from '../src/features/today/route-context.ts';

class MemoryProjectTransport {
  files = new Map();
  writes = 0;
  deletes = 0;
  failNextWrite = false;
  isAvailable = true;

  available() { return this.isAvailable; }
  async listProjects() { return [...this.files.keys()]; }
  async readProject(id) { return this.files.get(id) ?? null; }
  async writeProject(id, json) {
    this.writes++;
    if (this.failNextWrite) {
      this.failNextWrite = false;
      throw new Error('injected project write failure');
    }
    this.files.set(id, json);
    return `projects/${id}.json`;
  }
  async deleteProject(id) {
    this.deletes++;
    return this.files.delete(id);
  }
}

class MemoryArchiveTransport {
  files = new Map();

  async writeBatch(files) {
    for (const file of files) this.files.set(file.rel, new TextDecoder().decode(file.bytes));
    return files.map((file) => file.rel);
  }
  async writeBytes(rel, bytes) { this.files.set(rel, new TextDecoder().decode(bytes)); return rel; }
  async readText(rel) { return this.files.get(rel) ?? null; }
  async listDir(rel) {
    const prefix = `${rel}/`;
    return [...this.files.keys()]
      .filter((path) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
      .map((path) => ({ name: path.slice(prefix.length), isFile: true, isDirectory: false }));
  }
  async isAvailable() { return true; }
  async revealArchive() { return 'memory/archive'; }
  async exists(rel) { return this.files.has(rel); }
}

function reference(index = 1, chamber = 'oracle') {
  const id = `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
  return {
    id,
    path: `archive/${chamber}/2026-07-13T00-00-00-000Z__result_${id}.json`,
    chamber,
    type: `${chamber}-result`,
    summary: `${chamber} result ${index}`,
    created_at: `2026-07-13T00:00:0${index}.000Z`,
  };
}

test('all built-in templates create valid pinned project snapshots', () => {
  assert.deepEqual(BUILT_IN_PROJECT_TEMPLATES.map((template) => template.id), [
    'creative-session', 'decision-reflection', 'daily-constellation',
  ]);
  for (const template of BUILT_IN_PROJECT_TEMPLATES) {
    const project = createProject(template, template.name, '2026-07-13T00:00:00.000Z');
    assert.deepEqual(projectSemanticProblems(project), []);
    assert.equal(normalizeProject(project).template.version, 1);
    assert.notEqual(project.template, template);
    assert.equal(project.steps[0].status, 'current');
    assert.equal(project.steps.slice(1).every((step) => step.status === 'pending'), true);
  }
  const daily = createProject(getProjectTemplate('daily-constellation'), 'Daily', '2026-07-13T00:00:00.000Z');
  assert.equal(daily.steps[1].destination, null);
  assert.equal(daily.steps[1].selected_destination, null);
  assert.deepEqual(daily.steps[1].destination_options.map((option) => option.destination), ['oracle', 'constraint', 'canvas']);
});

test('project schema rejects missing, contradictory, oversized, and unknown state', () => {
  const project = createProject(getProjectTemplate('decision-reflection'), 'Schema checks', '2026-07-13T00:00:00.000Z');
  const missing = structuredClone(project);
  delete missing.name;
  assert.throws(() => normalizeProject(missing), /does not match v1/);

  const contradictory = structuredClone(project);
  contradictory.status = 'completed';
  contradictory.completed_at = '2026-07-13T00:01:00.000Z';
  assert.throws(() => normalizeProject(contradictory), /completed project state is inconsistent/);

  const oversized = structuredClone(project);
  oversized.name = 'x'.repeat(121);
  assert.throws(() => normalizeProject(oversized), /does not match v1/);

  const unknown = structuredClone(project);
  unknown.unexpected = true;
  assert.throws(() => normalizeProject(unknown), /does not match v1/);
});

test('repository persists lifecycle mutations and resumes from a new instance', async () => {
  const transport = new MemoryProjectTransport();
  const repository = new ProjectRepository(transport);
  await repository.load();
  const created = await repository.create('creative-session', '  Moon   study  ');
  assert.equal(created.name, 'Moon study');
  await repository.rename(created.id, 'Moon atlas');
  await repository.setNotes(created.id, 'A project note.');
  await repository.setStepNote(created.id, 'oracle', 'Remember the first card.');
  await repository.close(created.id);
  assert.equal(repository.get(created.id).status, 'closed');

  const resumed = new ProjectRepository(transport);
  const snapshot = await resumed.load();
  assert.equal(snapshot.projects.length, 1);
  assert.equal(resumed.get(created.id).name, 'Moon atlas');
  assert.equal(resumed.get(created.id).notes, 'A project note.');
  await resumed.reopen(created.id);
  assert.equal(resumed.get(created.id).status, 'active');

  const duplicated = await resumed.duplicate(created.id);
  assert.notEqual(duplicated.id, created.id);
  assert.equal(duplicated.name, 'Moon atlas copy');
  assert.equal(duplicated.notes, 'A project note.');
  assert.equal(duplicated.steps.every((step, index) => step.status === (index ? 'pending' : 'current')), true);
});

test('step choice, navigation, skip, revisit, and record completion preserve invariants', async () => {
  const repository = new ProjectRepository(new MemoryProjectTransport());
  await repository.load();
  let project = await repository.create('daily-constellation', 'A day');
  project = await repository.attachRecord(project.id, 'today', 1, reference(1, 'today'));
  assert.equal(project.current_step_id, 'chamber');
  project = await repository.selectDestination(project.id, 'chamber', 'canvas');
  assert.equal(project.steps[1].selected_destination, 'canvas');
  project = await repository.skipStep(project.id, 'chamber');
  assert.equal(project.current_step_id, 'diary');
  project = await repository.moveCurrent(project.id, -1).catch((error) => error);
  assert.match(project.message, /Revisit/);
  project = await repository.revisitStep(repository.snapshot.projects[0].id, 'chamber');
  assert.equal(project.steps[1].status, 'current');
  assert.equal(project.steps[1].attempt, 2);
  assert.equal(project.steps[1].record_reference, null);
  await assert.rejects(repository.attachRecord(project.id, 'chamber', 1, reference(2, 'canvas')), /earlier project step attempt/);
  project = await repository.attachRecord(project.id, 'chamber', 2, reference(2, 'canvas'));
  project = await repository.attachRecord(project.id, 'diary', 1, reference(3, 'diary'));
  assert.equal(project.status, 'completed');
  assert.equal(project.current_step_id, null);
  assert.ok(project.completed_at);
  assert.deepEqual(projectSemanticProblems(project), []);
  const idempotent = await repository.attachRecord(project.id, 'diary', 1, reference(3, 'diary'));
  assert.equal(idempotent.steps[2].record_reference.id, reference(3, 'diary').id);
});

test('failed writes leave repository memory and stored JSON unchanged', async () => {
  const transport = new MemoryProjectTransport();
  const repository = new ProjectRepository(transport);
  await repository.load();
  const project = await repository.create('decision-reflection', 'Decision');
  const before = transport.files.get(project.id);
  transport.failNextWrite = true;
  await assert.rejects(repository.attachRecord(project.id, 'decider', 1, reference(1, 'decider')), /injected project write failure/);
  assert.equal(repository.get(project.id).steps[0].status, 'current');
  assert.equal(repository.get(project.id).steps[0].record_reference, null);
  assert.equal(transport.files.get(project.id), before);
});

test('queued mutations serialize and a corrupt file remains a visible read error', async () => {
  const transport = new MemoryProjectTransport();
  const repository = new ProjectRepository(transport);
  await repository.load();
  const project = await repository.create('decision-reflection', 'Queue');
  await Promise.all([
    repository.setNotes(project.id, 'first'),
    repository.setNotes(project.id, 'second'),
  ]);
  assert.equal(repository.get(project.id).notes, 'second');

  const corruptId = '99999999-9999-4999-8999-999999999999';
  transport.files.set(corruptId, '{broken');
  const snapshot = await repository.load();
  assert.equal(snapshot.projects.length, 1);
  assert.equal(snapshot.read_errors.length, 1);
  assert.equal(snapshot.read_errors[0].project_id, corruptId);
  assert.match(snapshot.read_errors[0].error, /could not be parsed/);
});

test('project deletion reports retained archive records without touching any archive service', async () => {
  const transport = new MemoryProjectTransport();
  const repository = new ProjectRepository(transport);
  await repository.load();
  const project = await repository.create('decision-reflection', 'Disposable workspace');
  const summary = await repository.delete(project.id, 3);
  assert.deepEqual(summary, {
    project_id: project.id,
    project_name: 'Disposable workspace',
    deleted: true,
    retained_archive_records: 3,
  });
  assert.equal(transport.deletes, 1);
  assert.equal(repository.get(project.id), null);
});

test('route context, archive relation, record normalization, and handoff are explicit', () => {
  const project = createProject(getProjectTemplate('decision-reflection'), 'Handoff', '2026-07-13T00:00:00.000Z');
  const context = projectContextFromRoute({
    destination: 'decider',
    params: { project_id: project.id, project_step_id: 'decider', project_step_attempt: '1' },
  });
  assert.deepEqual(context, { project_id: project.id, project_step_id: 'decider', project_step_attempt: 1 });
  const relation = projectRelation(context, project.template.id);
  assert.deepEqual(relationProjectContext(relation), context);
  const normalized = projectRecordReference({
    path: reference(1, 'decider').path,
    record: {
      schema: 'sortilune.archive-record', schema_version: 1, id: reference(1).id,
      chamber: 'decider', type: 'decider-result', created_at: reference(1).created_at,
      summary: 'A result', payload: {}, provenance: [], relations: [relation], assets: [],
    },
  });
  project.steps[0].status = 'completed';
  project.steps[0].record_reference = normalized;
  project.steps[0].completed_at = reference(1).created_at;
  project.steps[1].status = 'current';
  project.current_step_id = 'diary';
  const handoff = projectHandoff(project);
  assert.equal(handoff.records.length, 1);
  assert.equal(handoff.records[0].step_id, 'decider');
  assert.equal(handoff.records[0].id, normalized.id);
  assert.equal(parseProjectJson(JSON.stringify(project)).id, project.id);
});

test('archive save completes the exact project attempt and failed second writes reconcile', async () => {
  const projectTransport = new MemoryProjectTransport();
  const archiveTransport = new MemoryArchiveTransport();
  const projects = new ProjectRepository(projectTransport);
  const archive = new ArchiveRepository(archiveTransport);
  const service = new ProjectService(projects, archive);
  await service.start();
  let project = await projects.create('decision-reflection', 'Connected');
  const route = {
    destination: 'decider',
    params: { project_id: project.id, project_step_id: 'decider', project_step_attempt: '1' },
  };
  const saved = await archive.save({
    chamber: 'decider', type: 'decider-decision', summary: 'A connected decision', payload: {},
    relations: service.relations(route),
  });
  project = projects.get(project.id);
  assert.equal(project.steps[0].status, 'completed');
  assert.equal(project.steps[0].record_reference.id, saved.record.id);
  assert.equal(project.current_step_id, 'diary');

  const diaryRoute = {
    destination: 'diary',
    params: { project_id: project.id, project_step_id: 'diary', project_step_attempt: '1' },
  };
  projectTransport.failNextWrite = true;
  const diarySaved = await archive.save({
    chamber: 'diary', type: 'diary-entry', summary: 'A recoverable reflection', payload: {},
    relations: service.relations(diaryRoute),
  });
  assert.equal(projects.get(project.id).steps[1].status, 'current');
  assert.equal(service.recoveries.length, 1);
  assert.equal(service.recoveries[0].reference.id, diarySaved.record.id);
  assert.equal(await service.reconcile(), 1);
  assert.equal(projects.get(project.id).status, 'completed');
  assert.equal(projects.get(project.id).steps[1].record_reference.id, diarySaved.record.id);
  assert.equal(service.recoveries.length, 0);
});

test('revisit attempt prevents an older archive relation from being reattached', async () => {
  const projectTransport = new MemoryProjectTransport();
  const archiveTransport = new MemoryArchiveTransport();
  const projects = new ProjectRepository(projectTransport);
  const archive = new ArchiveRepository(archiveTransport);
  const service = new ProjectService(projects, archive);
  await service.start();
  let project = await projects.create('decision-reflection', 'Revisit');
  const oldRoute = {
    destination: 'decider',
    params: { project_id: project.id, project_step_id: 'decider', project_step_attempt: '1' },
  };
  await archive.save({ chamber: 'decider', type: 'decider-decision', summary: 'First attempt', payload: {}, relations: service.relations(oldRoute) });
  project = await projects.revisitStep(project.id, 'decider');
  assert.equal(project.steps[0].attempt, 2);
  assert.equal(project.steps[0].record_reference, null);
  assert.equal(await service.reconcile(), 0);
  assert.equal(projects.get(project.id).steps[0].status, 'current');
  assert.equal(projects.get(project.id).steps[0].record_reference, null);
});

test('all templates persist after every step, complete through Archive, and produce ordered handoffs', async () => {
  for (const template of BUILT_IN_PROJECT_TEMPLATES) {
    const projectTransport = new MemoryProjectTransport();
    const archiveTransport = new MemoryArchiveTransport();
    const projects = new ProjectRepository(projectTransport);
    const archive = new ArchiveRepository(archiveTransport);
    const service = new ProjectService(projects, archive);
    await service.start();
    let project = await projects.create(template.id, `${template.name} workflow`);

    for (let index = 0; index < project.steps.length; index++) {
      project = projects.get(project.id);
      let step = project.steps.find((candidate) => candidate.id === project.current_step_id);
      assert.ok(step, `${template.id} should have a current step at index ${index}`);
      if (step.destination_options.length) {
        project = await projects.selectDestination(project.id, step.id, 'oracle');
        step = project.steps.find((candidate) => candidate.id === project.current_step_id);
      }
      const route = await service.routeForStep(project.id, step.id);
      const destination = route.destination;
      if (destination === 'today') {
        const daily = await archive.save({
          chamber: 'today',
          type: 'daily-record',
          summary: 'Daily constellation source',
          payload: {
            local_date: '2026-07-13',
            outputs: {
              oracle: { card_index: 2, illustration_seed: '00'.repeat(64) },
              diary: { prompt_index: 1, word_index: 2, number: 3, color: '#446688', direction: 'north' },
            },
          },
        });
        const selection = await service.captureToday(route, daily);
        assert.ok(selection);
        assert.deepEqual(selection.record.relations.map((relation) => relation.kind), ['daily-record', 'project']);
      } else {
        const relations = service.relations(route, relationsFromDailyRoute(route));
        const saved = await archive.save({
          chamber: destination,
          type: `${destination}-project-result`,
          summary: `${template.name}: ${step.title}`,
          payload: { step: step.id },
          relations,
        });
        assert.equal(saved.record.relations.some((relation) => relation.kind === 'project'), true);
        if (template.id === 'daily-constellation' && destination === 'oracle') {
          assert.deepEqual(saved.record.relations.map((relation) => relation.kind), ['daily-record', 'project']);
        }
      }

      const restarted = new ProjectRepository(projectTransport);
      await restarted.load();
      const resumed = restarted.get(project.id);
      assert.equal(resumed.steps[index].status, 'completed');
      assert.deepEqual(projectSemanticProblems(resumed), []);
    }

    project = projects.get(project.id);
    assert.equal(project.status, 'completed');
    const related = await service.relatedRecords(project.id);
    assert.equal(related.length, project.steps.length);
    const handoff = projectHandoff(project);
    assert.deepEqual(handoff.records.map((record) => record.step_id), project.steps.map((step) => step.id));
    assert.equal(handoff.records.length, project.steps.length);
  }
});

test('missing Today references fail clearly without blocking unrelated project routes', async () => {
  const projectTransport = new MemoryProjectTransport();
  const archiveTransport = new MemoryArchiveTransport();
  const projects = new ProjectRepository(projectTransport);
  const archive = new ArchiveRepository(archiveTransport);
  const service = new ProjectService(projects, archive);
  await service.start();

  let dailyProject = await projects.create('daily-constellation', 'Missing source');
  const todayRoute = await service.routeForStep(dailyProject.id, 'today');
  const daily = await archive.save({
    chamber: 'today', type: 'daily-record', summary: 'Temporary DailyRecord',
    payload: { local_date: '2026-07-13', outputs: { oracle: { card_index: 1, illustration_seed: '11'.repeat(64) } } },
  });
  await service.captureToday(todayRoute, daily);
  dailyProject = await projects.selectDestination(dailyProject.id, 'chamber', 'oracle');
  archiveTransport.files.delete(daily.path);
  await assert.rejects(service.routeForStep(dailyProject.id, 'chamber'), /linked DailyRecord is missing or unreadable/);

  const decision = await projects.create('decision-reflection', 'Still available');
  assert.equal((await service.routeForStep(decision.id, 'decider')).destination, 'decider');
});
