mod archive;
mod wallpaper;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_fs::init());
    #[cfg(feature = "wdio")]
    let builder = builder
        .plugin(tauri_plugin_wdio::init())
        .plugin(tauri_plugin_wdio_webdriver::init());
    builder
        .setup(|app| {
            archive::cleanup_abandoned_temps(app.handle()).map_err(std::io::Error::other)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            archive::reveal_archive,
            archive::clear_archive_cache,
            archive::write_archive_annotations,
            archive::write_archive_cache,
            archive::write_archive,
            archive::write_archive_batch,
            wallpaper::set_wallpaper
        ])
        .run(tauri::generate_context!())
        .expect("error while running Sortilune");
}
