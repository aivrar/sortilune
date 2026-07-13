import { config as base } from './wdio.browser.conf.mjs';

export const config = {
  ...base,
  specs: ['./tests/wdio/phase6-projects.e2e.js'],
  mochaOpts: { ...base.mochaOpts, timeout: 90_000 },
};
