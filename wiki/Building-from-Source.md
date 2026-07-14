# Building from Source

The supported release target is the portable Windows executable. See the repository’s current [BUILD.md](https://github.com/aivrar/sortilune/blob/main/BUILD.md) for the authoritative commands.

## Requirements

- Windows 10/11 with WebView2 Runtime
- Node.js 20.19+ or 22.12+
- stable Rust MSVC toolchain
- Microsoft C++ Build Tools

## Build

```powershell
git clone https://github.com/aivrar/sortilune.git
Set-Location sortilune
npm ci
npm run tauri:build:portable
```

The output is:

```text
src-tauri\target\release\sortilune.exe
```

## Develop

```powershell
npm run tauri:dev
```

The frontend is a Vite bundle of TypeScript and JavaScript ES modules. Rust/Tauri supplies scoped HTTP, local persistence, native dialogs, filesystem observation, and wallpaper application. Route modules are lazy-loaded.

## Test

```powershell
npm run content:check
npm run schemas:check
npm test
npm run typecheck
npm run lint
npm run test:renderer
npm run build
npm audit
```

Then run Rust format, check, clippy, and test commands from `src-tauri`, followed by the native WebView2 suite when preparing a release. The full list and production startup smoke are maintained in [BUILD.md](https://github.com/aivrar/sortilune/blob/main/BUILD.md).

## Boundaries and permissions

Renderer UI code does not construct native paths. Approved bridge/repository modules invoke a fixed command manifest, and Tauri capabilities allow only the five public network hosts and scoped local operations required by the app. Content packs are validated data, never executable modules.

To add a network source, native command, schema, or persistent format, update its narrow boundary, tests, and user-facing documentation together. Do not grant a broad filesystem or HTTP capability as a shortcut.
