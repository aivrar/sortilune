export const config = {
  runner: 'local',
  specs: ['./tests/wdio/native.e2e.js'],
  maxInstances: 1,
  capabilities: [{ browserName: 'tauri' }],
  logLevel: 'warn',
  bail: 0,
  waitforTimeout: 15_000,
  connectionRetryTimeout: 120_000,
  connectionRetryCount: 1,
  services: [[
    '@wdio/tauri-service',
    {
      appBinaryPath: './src-tauri/target/debug/sortilune.exe',
      driverProvider: 'embedded',
      embeddedPort: 4445,
    },
  ]],
  framework: 'mocha',
  reporters: ['spec'],
  mochaOpts: { ui: 'bdd', timeout: 60_000 },
};
