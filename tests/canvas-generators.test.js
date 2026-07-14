import test from 'node:test';
import assert from 'node:assert/strict';

import * as constellation from '../src/chambers/canvas/generators/constellation.js';
import * as spectral from '../src/chambers/canvas/generators/spectral.js';
import * as interference from '../src/chambers/canvas/generators/interference.js';

const seed = Uint8Array.from({ length: 64 }, (_, index) => (index * 37 + 11) % 256);
const options = { width: 1600, height: 1000, palette: ['#d4a574', '#7fb3d5'] };

test('strengthened Canvas generators stay deterministic and visibly composed', () => {
  const cases = [
    [constellation, 'data-layer="atlas-figures"', /data-layer="constellation-figure"/gu, 4],
    [spectral, 'data-layer="emission-spectrum"', /data-layer="emission-line"/gu, 12],
    [interference, 'data-layer="interference-fringes"', /data-layer="wavefronts"/gu, 2],
  ];

  for (const [generator, requiredLayer, repeatedLayer, minimumCount] of cases) {
    const first = generator.generate(seed, options);
    const second = generator.generate(seed, options);
    assert.equal(first, second, `${generator.id} must replay exactly from its seed`);
    assert.match(first, /^<svg[\s\S]*<\/svg>$/u);
    assert.ok(first.includes(requiredLayer), `${generator.id} is missing its primary visual layer`);
    assert.ok((first.match(repeatedLayer) || []).length >= minimumCount, `${generator.id} is under-composed`);
    assert.ok(first.length > 12_000, `${generator.id} output is unexpectedly sparse`);
    assert.ok(first.length < 1_000_000, `${generator.id} output is too large for interactive use`);
  }
});
