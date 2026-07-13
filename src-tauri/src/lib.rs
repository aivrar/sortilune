mod archive;
mod packs;
mod practices;
mod projects;
mod wallpaper;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init());
    #[cfg(feature = "wdio")]
    let builder = builder
        .plugin(tauri_plugin_wdio::init())
        .plugin(tauri_plugin_wdio_webdriver::init());
    builder
        .setup(|app| {
            archive::cleanup_abandoned_temps(app.handle()).map_err(std::io::Error::other)?;
            packs::cleanup_abandoned_temps(app.handle()).map_err(std::io::Error::other)?;
            projects::cleanup_abandoned_temps(app.handle()).map_err(std::io::Error::other)?;
            practices::cleanup_abandoned_temps(app.handle()).map_err(std::io::Error::other)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            archive::reveal_archive,
            archive::clear_archive_cache,
            archive::write_archive_annotations,
            archive::write_archive_cache,
            archive::write_archive,
            archive::write_archive_batch,
            packs::select_pack_file,
            packs::read_pack_registry,
            packs::write_pack_registry,
            packs::read_pack_content,
            packs::write_pack_content,
            packs::delete_pack_content,
            packs::export_pack_file,
            projects::list_projects,
            projects::read_project,
            projects::write_project,
            projects::delete_project,
            practices::read_practice_store,
            practices::write_practice_store,
            wallpaper::set_wallpaper
        ])
        .run(tauri::generate_context!())
        .expect("error while running Sortilune");
}
