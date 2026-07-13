fn main() {
    const COMMANDS: &[&str] = &[
        "clear_archive_cache",
        "reveal_archive",
        "set_wallpaper",
        "write_archive_annotations",
        "write_archive_cache",
        "write_archive",
        "write_archive_batch",
    ];
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to build Sortilune's Tauri command manifest");
}
