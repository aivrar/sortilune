fn main() {
    const COMMANDS: &[&str] = &[
        "clear_archive_cache",
        "delete_pack_content",
        "export_pack_file",
        "list_projects",
        "read_practice_store",
        "write_practice_store",
        "read_project",
        "write_project",
        "delete_project",
        "read_pack_content",
        "read_pack_registry",
        "reveal_archive",
        "select_pack_file",
        "set_wallpaper",
        "write_archive_annotations",
        "write_archive_cache",
        "write_archive",
        "write_archive_batch",
        "write_pack_content",
        "write_pack_registry",
    ];
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to build Sortilune's Tauri command manifest");
}
