use std::path::{Path, PathBuf};
use tauri::Manager;

const MAX_BYTES: usize = 1024 * 1024;
const TEMP_PREFIX: &str = ".sortilune-tmp-";

#[tauri::command]
pub fn read_practice_store(app: tauri::AppHandle) -> Result<Option<String>, String> {
    read_at(&store_path(&app)?)
}

#[tauri::command]
pub fn write_practice_store(app: tauri::AppHandle, json_text: String) -> Result<String, String> {
    let path = store_path(&app)?;
    write_at(&path, &json_text)?;
    Ok("practices/plans.json".to_string())
}

fn store_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|error| format!("could not resolve app data dir: {error}"))?
        .join("practices")
        .join("plans.json"))
}

fn read_at(path: &Path) -> Result<Option<String>, String> {
    let metadata = match std::fs::metadata(path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("could not inspect practice store: {error}")),
    };
    if !metadata.is_file() || metadata.len() > MAX_BYTES as u64 {
        return Err("practice store is not a regular bounded file".to_string());
    }
    let text = std::fs::read_to_string(path)
        .map_err(|error| format!("could not read practice store as UTF-8 JSON: {error}"))?;
    validate(&text)?;
    Ok(Some(text))
}

fn write_at(path: &Path, json_text: &str) -> Result<(), String> {
    if json_text.len() > MAX_BYTES {
        return Err("practice store exceeds the 1 MiB limit".to_string());
    }
    validate(json_text)?;
    crate::archive::write_atomic(path, json_text.as_bytes())
}

fn validate(json_text: &str) -> Result<(), String> {
    let value: serde_json::Value = serde_json::from_str(json_text)
        .map_err(|error| format!("practice store JSON is invalid: {error}"))?;
    let object = value
        .as_object()
        .ok_or_else(|| "practice store must be an object".to_string())?;
    if object.get("schema").and_then(serde_json::Value::as_str) != Some("sortilune.practice-store")
        || object
            .get("schema_version")
            .and_then(serde_json::Value::as_u64)
            != Some(1)
        || !object.get("plans").is_some_and(serde_json::Value::is_array)
    {
        return Err("practice store must use sortilune.practice-store v1".to_string());
    }
    Ok(())
}

pub fn cleanup_abandoned_temps(app: &tauri::AppHandle) -> Result<usize, String> {
    let path = store_path(app)?;
    cleanup_at(
        path.parent()
            .ok_or_else(|| "practice directory is missing".to_string())?,
    )
}

fn cleanup_at(root: &Path) -> Result<usize, String> {
    let entries = match std::fs::read_dir(root) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(0),
        Err(error) => return Err(format!("could not inspect practice temp files: {error}")),
    };
    let mut removed = 0;
    for entry in entries {
        let entry =
            entry.map_err(|error| format!("could not inspect practice temp entry: {error}"))?;
        if entry
            .file_type()
            .map_err(|error| error.to_string())?
            .is_file()
            && entry.file_name().to_string_lossy().starts_with(TEMP_PREFIX)
        {
            std::fs::remove_file(entry.path()).map_err(|error| error.to_string())?;
            removed += 1;
        }
    }
    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir() -> PathBuf {
        let path = std::env::temp_dir().join(format!("sortilune-practices-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&path);
        std::fs::create_dir_all(&path).unwrap();
        path
    }

    #[test]
    fn round_trip_and_invalid_envelope() {
        let root = temp_dir();
        let path = root.join("plans.json");
        let json = r#"{"schema":"sortilune.practice-store","schema_version":1,"updated_at":"2026-07-13T00:00:00Z","plans":[]}"#;
        write_at(&path, json).unwrap();
        assert_eq!(read_at(&path).unwrap().as_deref(), Some(json));
        assert!(write_at(&path, "{}").is_err());
        std::fs::remove_dir_all(root).unwrap();
    }
}
