import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { NAVIGATION_GROUPS, NAVIGATION_ITEMS } from '../src/app/navigation.ts';
import * as primitives from '../src/ui/primitives.ts';

test('adaptive navigation follows the approved information architecture exactly once', () => {
  assert.deepEqual(
    NAVIGATION_GROUPS.map((group) => [group.label, group.items.map((item) => item.id)]),
    [
      ['Home', ['today']],
      ['Consult', ['oracle', 'constraint']],
      ['Decide', ['decider', 'lottery']],
      ['Create', ['diary', 'canvas']],
      ['Observe', ['symphony']],
      ['Verify', ['beacon']],
      ['Workspace', ['projects', 'practices']],
      ['Memory', ['archive', 'journal']],
    ],
  );
  assert.equal(new Set(NAVIGATION_ITEMS.map((item) => item.id)).size, NAVIGATION_ITEMS.length);
});

test('the shared typed UI primitive surface is complete', () => {
  for (const name of [
    'ResultStage', 'ActionBar', 'SourceBadge', 'ProvenanceDisclosure', 'Dialog', 'MenuButton',
    'Toolbar', 'FieldGroup', 'EmptyState', 'ErrorState', 'Skeleton', 'ToastRegion',
  ]) {
    assert.equal(typeof primitives[name], 'function', `${name} is not exported`);
  }
});

test('legacy top-tab shell code and destructive palette commands are absent', async () => {
  const [main, shell, palette] = await Promise.all([
    readFile(new URL('../src/main.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/styles/shell.css', import.meta.url), 'utf8'),
    readFile(new URL('../src/ui/command-palette.ts', import.meta.url), 'utf8'),
  ]);
  assert.doesNotMatch(main, /class:\s*['"](?:topbar|tabs|tab)['"]/u);
  assert.doesNotMatch(shell, /^\s*\.(?:topbar|tabs|tab)(?:\W|$)/mu);
  assert.doesNotMatch(palette, /\b(?:delete|erase|remove|uninstall|reset)\b/iu);
});

test('every current chamber uses the approved shared result and action architecture', async () => {
  const directChambers = ['oracle', 'decider', 'diary', 'constraint', 'canvas', 'symphony', 'beacon'];
  for (const chamber of directChambers) {
    const source = await readFile(new URL(`../src/chambers/${chamber}/index.js`, import.meta.url), 'utf8');
    assert.match(source, /\bResultStage\s*\(/u, `${chamber} does not render through ResultStage`);
    assert.match(source, /\bActionBar\s*\(/u, `${chamber} does not render actions through ActionBar`);
  }

  const lotteryTools = ['coin', 'dice', 'wheel', 'name-picker', 'number', 'shuffle'];
  for (const tool of lotteryTools) {
    const source = await readFile(new URL(`../src/chambers/lottery/${tool}.js`, import.meta.url), 'utf8');
    assert.match(source, /\bbuildLotteryResult\s*\(/u, `${tool} bypasses the shared Lottery result shell`);
    assert.match(source, /\bstopActive\b/u, `${tool} lacks stale-picker lifecycle cancellation`);
    if (tool !== 'coin') {
      assert.match(
        source,
        /onRepeat:\s*\(\)\s*=>\s*\w+\(r\.request\)/u,
        `${tool} Repeat is not bound to the committed result request`,
      );
    }
  }

  const lotteryShared = await readFile(new URL('../src/chambers/lottery/_shared.js', import.meta.url), 'utf8');
  assert.match(lotteryShared, /\bResultStage\s*\(/u);
  assert.match(lotteryShared, /\bActionBar\s*\(/u);
  assert.match(lotteryShared, /\bProvenanceDisclosure\s*\(/u);
  assert.doesNotMatch(lotteryShared, /Export receipt PNG/u);

  const lotteryHost = await readFile(new URL('../src/chambers/lottery/index.js', import.meta.url), 'utf8');
  const afterPickerMount = lotteryHost.split('await mod.mount', 2)[1] || '';
  assert.doesNotMatch(
    afterPickerMount.split('} catch', 1)[0],
    /mod\.unmount/u,
    'a stale load must not unmount a newer instance owned by the same picker module',
  );
});

test('chamber controls never disguise a random action as an apply-settings step', async () => {
  const files = [
    'decider/index.js', 'canvas/index.js',
    'lottery/dice.js', 'lottery/wheel.js', 'lottery/name-picker.js', 'lottery/number.js', 'lottery/shuffle.js',
  ];
  for (const file of files) {
    const source = await readFile(new URL(`../src/chambers/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /apply (?:changes|settings)/iu, `${file} still exposes a manual apply-settings label`);
  }
  const canvas = await readFile(new URL('../src/chambers/canvas/index.js', import.meta.url), 'utf8');
  assert.match(canvas, /applyCanvasControl/u);
  assert.match(canvas, /Changes regenerate automatically\./u);
});
