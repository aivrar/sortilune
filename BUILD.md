# Building Sortilune for Windows

Sortilune’s supported release artifact is one portable Windows executable. The release gate in this repository does not certify macOS, Linux, MSI, or NSIS outputs.

## Prerequisites

- Windows 10 version 1803 or newer, or Windows 11
- Node.js 20.19+ or 22.12+
- npm matching the selected Node installation
- stable Rust with the `x86_64-pc-windows-msvc` target
- Microsoft C++ Build Tools
- Microsoft WebView2 Runtime

The exact frontend and Rust dependency graphs are locked by `package-lock.json` and `src-tauri/Cargo.lock`.

## Install and develop

```powershell
git clone https://github.com/aivrar/sortilune.git
Set-Location sortilune
npm ci
npm run tauri:dev
```

Vite serves the renderer on `127.0.0.1:1420` during development. Rust or Tauri-configuration changes require the desktop process to restart.

## Build the portable executable

```powershell
npm run tauri:build:portable
```

This runs `tauri build --no-bundle` and produces:

```text
src-tauri\target\release\sortilune.exe
```

All frontend assets are embedded. The executable can be copied to another folder or Windows machine, but the destination must have WebView2 Runtime. User data remains in `%APPDATA%\com.sortilune.desktop\`, beside neither the executable nor the source tree.

To build and stage a versioned GitHub Release asset with its SHA-256 checksum and manifest:

```powershell
npm run release:windows
```

The files are written to the ignored `artifacts\release\` directory, so binaries and generated reports cannot accidentally enter the source commit.

## Quality gate

Run from the repository root:

```powershell
npm ci
npm run content:check
npm run schemas:check
npm test
npm run typecheck
npm run lint
npm run test:renderer
npm run build
npm audit

Set-Location src-tauri
cargo fmt --all -- --check
cargo check --all-targets
cargo clippy --all-targets -- -D warnings
cargo test --all-targets
Set-Location ..
```

The feature-specific WebDriver suites exercise Today, Archive, Packs, Projects, receipt verification, Practices, Symphony replay/export, Journal Export, and release behavior. Run them with `npm run test:today`, `test:archive`, `test:packs`, `test:projects`, `test:receipts`, `test:practices`, `test:symphony`, `test:journal`, and `test:release`.

## Native WebView2 smoke

Build the test-only desktop driver and run its real Tauri/WebView2 workflow:

```powershell
npm run test:desktop:build
npm run test:desktop
```

The native suite opens the embedded app, navigates the rail, saves and restores a real Archive record, exercises annotations and watcher refresh, and persists/reloads a Project through native IPC. Its test-only WebDriver capability is defined in `src-tauri/tauri.wdio.conf.json` and is not present in the production executable.

## Production startup smoke

After the optimized build:

```powershell
$process = Start-Process .\src-tauri\target\release\sortilune.exe -PassThru
Start-Sleep -Seconds 5
if ($process.HasExited) { throw "Sortilune exited during startup smoke" }
Stop-Process -Id $process.Id
```

For manual inspection, launch the same executable without `-PassThru` handling and verify that Today appears, the navigation rail scrolls, `Ctrl+K` opens the command palette, themes switch, Settings opens, and normal window close exits the process.

## Generated content and schemas

- `npm run content:check` proves committed compact deck modules match their source data.
- `npm run schemas:check` proves committed standalone validators match their schemas.
- `npm run build` regenerates both before the Vite production build.

If a check fails after an intentional source/schema change, run the matching `*:generate` command and review the generated diff before committing.

## Size and dependency reports

After `npm run build` and the portable build:

```powershell
npm run quality:sizes
npm run quality:licenses
npm audit
```

The size report enforces the committed frontend and executable budgets. The license census and npm audit are review evidence; neither replaces source-level dependency-necessity review.

## Troubleshooting

See [docs/release/TROUBLESHOOTING.md](docs/release/TROUBLESHOOTING.md) for WebView2, source availability, local data, audio, printing, pack import, and build failures.
