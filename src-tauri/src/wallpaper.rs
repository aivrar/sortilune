use ::wallpaper as wp;
use tauri::Manager;

const MAX_WALLPAPER_BYTES: usize = 25 * 1024 * 1024;
const PNG_SIGNATURE: &[u8; 8] = b"\x89PNG\r\n\x1a\n";
const MAX_WALLPAPER_DIMENSION: u32 = 16_384;

/// Write the provided PNG bytes to the app data dir and set the desktop wallpaper.
/// Cross-platform via the `wallpaper` crate.
#[tauri::command]
pub fn set_wallpaper(app: tauri::AppHandle, bytes: Vec<u8>) -> Result<String, String> {
    validate_wallpaper(&bytes)?;
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("could not resolve app data dir: {e}"))?;
    let wp_dir = dir.join("wallpaper");
    std::fs::create_dir_all(&wp_dir).map_err(|e| format!("mkdir failed: {e}"))?;
    let path = wp_dir.join("sortilune-current.png");
    std::fs::write(&path, &bytes).map_err(|e| format!("write failed: {e}"))?;
    let path_str = path
        .to_str()
        .ok_or_else(|| "wallpaper path is not valid UTF-8".to_string())?;
    wp::set_from_path(path_str).map_err(|e| format!("set wallpaper failed: {e}"))?;
    let _ = wp::set_mode(wp::Mode::Crop);
    Ok(path_str.to_string())
}

fn validate_wallpaper(bytes: &[u8]) -> Result<(), String> {
    if bytes.len() > MAX_WALLPAPER_BYTES {
        return Err("wallpaper PNG exceeds the 25 MB limit".to_string());
    }
    if !bytes.starts_with(PNG_SIGNATURE) {
        return Err("wallpaper payload is not a PNG file".to_string());
    }
    if bytes.len() < 33 || &bytes[12..16] != b"IHDR" {
        return Err("wallpaper PNG is missing its IHDR header".to_string());
    }
    let width = u32::from_be_bytes(bytes[16..20].try_into().expect("four-byte width"));
    let height = u32::from_be_bytes(bytes[20..24].try_into().expect("four-byte height"));
    if width == 0
        || height == 0
        || width > MAX_WALLPAPER_DIMENSION
        || height > MAX_WALLPAPER_DIMENSION
    {
        return Err("wallpaper PNG dimensions are invalid or too large".to_string());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_png_header() {
        assert!(validate_wallpaper(&png_header(1920, 1080)).is_ok());
    }

    #[test]
    fn rejects_non_png_payload() {
        assert!(validate_wallpaper(b"not a png").is_err());
    }

    #[test]
    fn rejects_oversized_payload() {
        let mut bytes = vec![0; MAX_WALLPAPER_BYTES + 1];
        bytes[..PNG_SIGNATURE.len()].copy_from_slice(PNG_SIGNATURE);
        assert!(validate_wallpaper(&bytes).is_err());
    }

    #[test]
    fn rejects_missing_header_and_unsafe_dimensions() {
        assert!(validate_wallpaper(PNG_SIGNATURE).is_err());
        assert!(validate_wallpaper(&png_header(0, 1080)).is_err());
        assert!(validate_wallpaper(&png_header(MAX_WALLPAPER_DIMENSION + 1, 1080)).is_err());
    }

    fn png_header(width: u32, height: u32) -> Vec<u8> {
        let mut bytes = vec![0; 33];
        bytes[..PNG_SIGNATURE.len()].copy_from_slice(PNG_SIGNATURE);
        bytes[8..12].copy_from_slice(&13u32.to_be_bytes());
        bytes[12..16].copy_from_slice(b"IHDR");
        bytes[16..20].copy_from_slice(&width.to_be_bytes());
        bytes[20..24].copy_from_slice(&height.to_be_bytes());
        bytes[24] = 8;
        bytes[25] = 6;
        bytes
    }
}
