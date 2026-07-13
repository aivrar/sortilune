fn main() {
    const COMMANDS: &[&str] = &[
        "reveal_archive",
        "set_wallpaper",
        "write_archive",
        "write_archive_batch",
    ];
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to build Sortilune's Tauri command manifest");
}
