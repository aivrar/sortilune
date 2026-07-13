import assert from 'node:assert/strict';
import test from 'node:test';
import { assignmentForDate, createPracticePlan } from '../src/domain/practices.ts';
import { PracticeRepository } from '../src/practices/repository.ts';

const draft = {
  name: 'Creative rhythm',
  activities: ['Sketch one shape', 'Write six lines', 'Notice one sound'],
  eligible_weekdays: [0, 1, 2, 3, 4, 5, 6],
};

test('practice assignment is stable for a plan and date and respects rest days', () => {
  const plan = createPracticePlan(draft, '2026-07-13T00:00:00.000Z');
  assert.deepEqual(assignmentForDate(plan, '2026-07-13'), assignmentForDate(plan, '2026-07-13'));
  assert.notEqual(assignmentForDate(plan, '2026-07-13'), null);
  plan.eligible_weekdays = [0];
  assert.equal(assignmentForDate(plan, '2026-07-13'), null);
  plan.status = 'paused';
  assert.equal(assignmentForDate(plan, '2026-07-12'), null);
});

test('practice repository persists create, edit, pause, stop, resume, and delete', async () => {
  const transport = memoryTransport();
  const repository = new PracticeRepository(transport);
  await repository.load();
  const created = await repository.create(draft);
  assert.equal(JSON.parse(transport.source).plans.length, 1);
  await repository.update(created.id, { ...draft, name: 'Edited rhythm', activities: ['One revised prompt'] });
  await repository.setStatus(created.id, 'paused');
  await repository.setStatus(created.id, 'stopped');
  await repository.setStatus(created.id, 'active');

  const restarted = new PracticeRepository(transport);
  await restarted.load();
  assert.equal(restarted.snapshot.store.plans[0].name, 'Edited rhythm');
  assert.equal(restarted.snapshot.store.plans[0].status, 'active');
  await restarted.delete(created.id);
  assert.equal(restarted.snapshot.store.plans.length, 0);
});

test('failed practice writes leave the previous published and stored plan intact', async () => {
  const transport = memoryTransport();
  const repository = new PracticeRepository(transport);
  await repository.load();
  const created = await repository.create(draft);
  const before = transport.source;
  transport.fail = true;
  await assert.rejects(() => repository.setStatus(created.id, 'paused'), /injected write failure/u);
  assert.equal(transport.source, before);
  assert.equal(repository.snapshot.store.plans[0].status, 'active');
});

function memoryTransport() {
  return {
    source: null,
    fail: false,
    available: () => true,
    async read() { return this.source; },
    async write(json) {
      if (this.fail) throw new Error('injected write failure');
      this.source = json;
      return 'practices/plans.json';
    },
  };
}
