import { config as base } from './wdio.browser.conf.mjs';

export const config = {
  ...base,
  specs: ['./tests/wdio/release.e2e.js'],
  mochaOpts: { ...base.mochaOpts, timeout: 120_000 },
};
