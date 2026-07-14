import { config as base } from './wdio.browser.conf.mjs';

export const config = {
  ...base,
  specs: ['./tests/wdio/practices.e2e.js'],
  mochaOpts: { ...base.mochaOpts, timeout: 60_000 },
};
