use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Component, Path};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::Manager;

static TEMP_SEQUENCE: AtomicU64 = AtomicU64::new(0);
const MAX_TEXT_ARCHIVE_BYTES: usize = 10 * 1024 * 1024;
const MAX_PNG_ARCHIVE_BYTES: usize = 25 * 1024 * 1024;

#[tauri::command]
pub fn write_archive(app: tauri::AppHandle, rel: String, bytes: Vec<u8>) -> Result<String, String> {
    let relative = validate_archive_path(&rel)?;
    validate_archive_size(relative, bytes.len())?;
    let destination = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("could not resolve app data dir: {e}"))?
        .join(relative);
    write_atomic(&destination, &bytes)?;
    Ok(rel)
}

fn validate_archive_size(path: &Path, size: usize) -> Result<(), String> {
    let maximum = if path.extension().and_then(|extension| extension.to_str()) == Some("png") {
        MAX_PNG_ARCHIVE_BYTES
    } else {
        MAX_TEXT_ARCHIVE_BYTES
    };
    if size > maximum {
        return Err(format!(
            "archive file exceeds the {} MB limit",
            maximum / 1024 / 1024
        ));
    }
    Ok(())
}

#[tauri::command]
pub fn reveal_archive(app: tauri::AppHandle) -> Result<String, String> {
    let path = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("could not resolve app data dir: {e}"))?
        .join("archive");
    std::fs::create_dir_all(&path).map_err(|e| format!("could not create archive: {e}"))?;
    open_directory(&path)?;
    Ok(path.to_string_lossy().into_owned())
}

#[cfg(target_os = "windows")]
fn open_directory(path: &Path) -> Result<(), String> {
    Command::new("explorer")
        .arg(path)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("could not open Explorer: {e}"))
}

fn validate_archive_path(rel: &str) -> Result<&Path, String> {
    let path = Path::new(rel);
    if path.is_absolute() {
        return Err("archive path must be relative".to_string());
    }
    let mut components = path.components();
    if components.next() != Some(Component::Normal("archive".as_ref())) {
        return Err("archive path must start with archive/".to_string());
    }
    let mut has_child = false;
    for part in components {
        if !matches!(part, Component::Normal(_)) {
            return Err("archive path contains an unsafe component".to_string());
        }
        has_child = true;
    }
    if !has_child || path.file_name().is_none() {
        return Err("archive path must name a file".to_string());
    }
    match path.extension().and_then(|extension| extension.to_str()) {
        Some("json" | "md" | "svg" | "png") => {}
        _ => return Err("archive file type is not allowed".to_string()),
    }
    Ok(path)
}

fn write_atomic(destination: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = destination
        .parent()
        .ok_or_else(|| "archive destination has no parent directory".to_string())?;
    std::fs::create_dir_all(parent)
        .map_err(|e| format!("could not create archive directory: {e}"))?;
    let filename = destination
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "archive filename is not valid UTF-8".to_string())?;
    let sequence = TEMP_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let temporary = parent.join(format!(".{filename}.tmp-{}-{sequence}", std::process::id()));

    let write_result = (|| -> Result<(), String> {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|e| format!("could not create temporary archive file: {e}"))?;
        file.write_all(bytes)
            .and_then(|_| file.sync_all())
            .map_err(|e| format!("could not write temporary archive file: {e}"))?;
        replace_file(&temporary, destination)
    })();

    if write_result.is_err() {
        let _ = std::fs::remove_file(&temporary);
    }
    write_result
}

#[cfg(windows)]
fn replace_file(from: &Path, to: &Path) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{
        MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
    };

    let from_wide: Vec<u16> = from.as_os_str().encode_wide().chain(Some(0)).collect();
    let to_wide: Vec<u16> = to.as_os_str().encode_wide().chain(Some(0)).collect();
    let result = unsafe {
        MoveFileExW(
            from_wide.as_ptr(),
            to_wide.as_ptr(),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
    };
    if result == 0 {
        Err(format!(
            "could not replace archive file: {}",
            std::io::Error::last_os_error()
        ))
    } else {
        Ok(())
    }
}

#[cfg(not(windows))]
fn replace_file(from: &Path, to: &Path) -> Result<(), String> {
    std::fs::rename(from, to).map_err(|e| format!("could not replace archive file: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn archive_paths_are_confined() {
        assert!(validate_archive_path("archive/diary/entry.md").is_ok());
        assert!(validate_archive_path("archive").is_err());
        assert!(validate_archive_path("archive/../outside.txt").is_err());
        assert!(validate_archive_path("outside/file.txt").is_err());
        assert!(validate_archive_path("C:\\outside.txt").is_err());
    }

    #[test]
    fn archive_sizes_are_bounded_by_type() {
        assert!(
            validate_archive_size(Path::new("archive/diary/entry.md"), MAX_TEXT_ARCHIVE_BYTES)
                .is_ok()
        );
        assert!(validate_archive_size(
            Path::new("archive/diary/entry.md"),
            MAX_TEXT_ARCHIVE_BYTES + 1
        )
        .is_err());
        assert!(validate_archive_size(
            Path::new("archive/canvas/export.png"),
            MAX_PNG_ARCHIVE_BYTES
        )
        .is_ok());
        assert!(validate_archive_size(
            Path::new("archive/canvas/export.png"),
            MAX_PNG_ARCHIVE_BYTES + 1
        )
        .is_err());
    }

    #[test]
    fn atomic_write_replaces_existing_file() {
        let dir = std::env::temp_dir().join(format!(
            "sortilune-archive-test-{}-{}",
            std::process::id(),
            TEMP_SEQUENCE.fetch_add(1, Ordering::Relaxed)
        ));
        let destination = dir.join("entry.txt");
        write_atomic(&destination, b"first").expect("first write should succeed");
        write_atomic(&destination, b"second").expect("replacement should succeed");
        assert_eq!(std::fs::read(&destination).unwrap(), b"second");
        std::fs::remove_dir_all(dir).unwrap();
    }
}

#[cfg(target_os = "macos")]
fn open_directory(path: &Path) -> Result<(), String> {
    Command::new("open")
        .arg(path)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("could not open Finder: {e}"))
}

#[cfg(all(unix, not(target_os = "macos")))]
fn open_directory(path: &Path) -> Result<(), String> {
    Command::new("xdg-open")
        .arg(path)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("could not open the file manager: {e}"))
}
