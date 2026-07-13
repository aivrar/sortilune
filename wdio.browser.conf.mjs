import process from 'node:process';

export const config = {
  runner: 'local',
  specs: ['./tests/wdio/renderer.e2e.js'],
  maxInstances: 1,
  capabilities: [{ browserName: 'tauri' }],
  logLevel: 'error',
  bail: 0,
  baseUrl: 'http://127.0.0.1:1420',
  waitforTimeout: 10_000,
  connectionRetryTimeout: 120_000,
  connectionRetryCount: 1,
  services: [[
    '@wdio/tauri-service',
    { mode: 'browser', devServerUrl: 'http://127.0.0.1:1420' },
  ]],
  framework: 'mocha',
  reporters: ['spec'],
  mochaOpts: {
    ui: 'bdd',
    timeout: 30_000,
    grep: process.env.SORTILUNE_WDIO_GREP || undefined,
  },
};
