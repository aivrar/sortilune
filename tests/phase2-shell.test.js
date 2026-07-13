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
      ['Workspace', ['projects']],
      ['Memory', ['archive']],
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
