use tauri::Manager;
use ::wallpaper as wp;

/// Write the provided PNG bytes to the app data dir and set the desktop wallpaper.
/// Cross-platform via the `wallpaper` crate.
#[tauri::command]
pub fn set_wallpaper(app: tauri::AppHandle, bytes: Vec<u8>) -> Result<String, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("could not resolve app data dir: {e}"))?;
    let wp_dir = dir.join("wallpaper");
    std::fs::create_dir_all(&wp_dir).map_err(|e| format!("mkdir failed: {e}"))?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let path = wp_dir.join(format!("sortilune-{}.png", stamp));
    std::fs::write(&path, &bytes).map_err(|e| format!("write failed: {e}"))?;
    let path_str = path
        .to_str()
        .ok_or_else(|| "wallpaper path is not valid UTF-8".to_string())?;
    wp::set_from_path(path_str).map_err(|e| format!("set wallpaper failed: {e}"))?;
    let _ = wp::set_mode(wp::Mode::Crop);
    Ok(path_str.to_string())
}
