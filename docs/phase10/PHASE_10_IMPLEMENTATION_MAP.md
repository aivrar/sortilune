# Phase 10 implementation map — foreground-only desktop behavior

- Status: complete (2026-07-13)
- Scope: P10-S1 and P10-S2

Sortilune remains a one-window portable Windows application. The decorated, resizable `main` window is the only configured window. Normal Windows close behavior exits the Tauri event loop because the app does not intercept `CloseRequested` or call `prevent_exit`. Tauri documents `prevent_exit` as the mechanism that would keep a process running without open windows; Sortilune has no such handler: [Tauri RunEvent](https://docs.rs/tauri/latest/tauri/enum.RunEvent.html), [Tauri plugin event example](https://docs.rs/tauri/latest/tauri/plugin/struct.Builder.html#method.on_event).

Ctrl+K is an in-window DOM keyboard handler that opens the existing command palette; it is not an operating-system global shortcut. The palette provides destinations, Settings, and theme actions. The Settings About section accurately reports background activity, autostart, global shortcut, and notifications as off.

No tray, autostart, OS notification, global-shortcut, clipboard-monitor, secondary-window, or close-to-tray code/dependency was added. User-invoked receipt copy still writes to the clipboard on that explicit action; it never monitors clipboard contents. A user-started Symphony session intentionally continues across in-app navigation until Stop or window close, but there is no resident process after the app window exits.
