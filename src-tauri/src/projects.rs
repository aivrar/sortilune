use std::path::{Path, PathBuf};
use tauri::Manager;

const MAX_PROJECT_BYTES: usize = 1024 * 1024;
const TEMP_PREFIX: &str = ".sortilune-tmp-";

#[tauri::command]
pub fn list_projects(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    list_projects_at(&project_root(&app)?)
}

#[tauri::command]
pub fn read_project(app: tauri::AppHandle, project_id: String) -> Result<Option<String>, String> {
    let id = validate_project_id(&project_id)?;
    read_project_at(&project_root(&app)?, id)
}

#[tauri::command]
pub fn write_project(
    app: tauri::AppHandle,
    project_id: String,
    json_text: String,
) -> Result<String, String> {
    let id = validate_project_id(&project_id)?;
    write_project_at(&project_root(&app)?, id, &json_text)
}

#[tauri::command]
pub fn delete_project(app: tauri::AppHandle, project_id: String) -> Result<bool, String> {
    let id = validate_project_id(&project_id)?;
    delete_project_at(&project_root(&app)?, id)
}

fn project_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|error| format!("could not resolve app data dir: {error}"))?
        .join("projects"))
}

fn list_projects_at(root: &Path) -> Result<Vec<String>, String> {
    let entries = match std::fs::read_dir(root) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(format!("could not list projects: {error}")),
    };
    let mut ids = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|error| format!("could not read project entry: {error}"))?;
        let file_type = entry
            .file_type()
            .map_err(|error| format!("could not inspect project entry: {error}"))?;
        if !file_type.is_file() {
            continue;
        }
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        let Some(id) = name.strip_suffix(".json") else {
            continue;
        };
        if validate_project_id(id).is_ok() {
            ids.push(id.to_string());
        }
    }
    ids.sort();
    Ok(ids)
}

fn read_project_at(root: &Path, project_id: &str) -> Result<Option<String>, String> {
    let path = project_path(root, project_id);
    let metadata = match std::fs::metadata(&path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("could not inspect project: {error}")),
    };
    if !metadata.is_file() {
        return Err("project path is not a regular file".to_string());
    }
    if metadata.len() > MAX_PROJECT_BYTES as u64 {
        return Err("project file exceeds the 1 MiB limit".to_string());
    }
    let text = std::fs::read_to_string(path)
        .map_err(|error| format!("could not read project as UTF-8 JSON: {error}"))?;
    validate_project_envelope(&text, project_id)?;
    Ok(Some(text))
}

fn write_project_at(root: &Path, project_id: &str, json_text: &str) -> Result<String, String> {
    if json_text.len() > MAX_PROJECT_BYTES {
        return Err("project file exceeds the 1 MiB limit".to_string());
    }
    validate_project_envelope(json_text, project_id)?;
    let destination = project_path(root, project_id);
    crate::archive::write_atomic(&destination, json_text.as_bytes())?;
    Ok(format!("projects/{project_id}.json"))
}

fn delete_project_at(root: &Path, project_id: &str) -> Result<bool, String> {
    match std::fs::remove_file(project_path(root, project_id)) {
        Ok(()) => Ok(true),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(format!("could not delete project: {error}")),
    }
}

fn validate_project_envelope(json_text: &str, project_id: &str) -> Result<(), String> {
    let value: serde_json::Value = serde_json::from_str(json_text)
        .map_err(|error| format!("project JSON is invalid: {error}"))?;
    let object = value
        .as_object()
        .ok_or_else(|| "project JSON must be an object".to_string())?;
    if object.get("schema").and_then(serde_json::Value::as_str) != Some("sortilune.project")
        || object
            .get("schema_version")
            .and_then(serde_json::Value::as_u64)
            != Some(1)
    {
        return Err("project JSON must use sortilune.project v1".to_string());
    }
    if object.get("id").and_then(serde_json::Value::as_str) != Some(project_id) {
        return Err("project document ID must match its filename".to_string());
    }
    Ok(())
}

fn project_path(root: &Path, project_id: &str) -> PathBuf {
    root.join(format!("{project_id}.json"))
}

fn validate_project_id(value: &str) -> Result<&str, String> {
    let bytes = value.as_bytes();
    if bytes.len() != 36
        || bytes[8] != b'-'
        || bytes[13] != b'-'
        || bytes[18] != b'-'
        || bytes[23] != b'-'
        || !bytes
            .iter()
            .enumerate()
            .all(|(index, byte)| matches!(index, 8 | 13 | 18 | 23) || byte.is_ascii_hexdigit())
        || !matches!(bytes[14].to_ascii_lowercase(), b'1'..=b'8')
        || !matches!(bytes[19].to_ascii_lowercase(), b'8' | b'9' | b'a' | b'b')
    {
        return Err("project ID must be a valid UUID".to_string());
    }
    Ok(value)
}

pub fn cleanup_abandoned_temps(app: &tauri::AppHandle) -> Result<usize, String> {
    cleanup_temps_at(&project_root(app)?)
}

fn cleanup_temps_at(root: &Path) -> Result<usize, String> {
    let entries = match std::fs::read_dir(root) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(0),
        Err(error) => return Err(format!("could not inspect project temp files: {error}")),
    };
    let mut removed = 0;
    for entry in entries {
        let entry =
            entry.map_err(|error| format!("could not inspect project temp entry: {error}"))?;
        if entry
            .file_type()
            .map_err(|error| format!("could not inspect project temp type: {error}"))?
            .is_file()
            && entry.file_name().to_string_lossy().starts_with(TEMP_PREFIX)
        {
            std::fs::remove_file(entry.path())
                .map_err(|error| format!("could not remove abandoned project temp: {error}"))?;
            removed += 1;
        }
    }
    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    static TEST_SEQUENCE: AtomicUsize = AtomicUsize::new(0);
    const ID: &str = "11111111-1111-4111-8111-111111111111";

    fn test_root(label: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "sortilune-project-{label}-{}-{}",
            std::process::id(),
            TEST_SEQUENCE.fetch_add(1, Ordering::Relaxed)
        ))
    }

    fn project_json(id: &str, name: &str) -> String {
        serde_json::json!({
            "schema": "sortilune.project",
            "schema_version": 1,
            "id": id,
            "name": name
        })
        .to_string()
    }

    #[test]
    fn ids_and_envelopes_are_checked() {
        assert!(validate_project_id(ID).is_ok());
        assert!(validate_project_id("../outside").is_err());
        assert!(validate_project_id("11111111-1111-0111-8111-111111111111").is_err());
        assert!(validate_project_envelope(&project_json(ID, "Moon"), ID).is_ok());
        assert!(validate_project_envelope(
            &project_json(ID, "Moon"),
            "22222222-2222-4222-8222-222222222222"
        )
        .is_err());
        assert!(validate_project_envelope("[]", ID).is_err());
    }

    #[test]
    fn write_read_list_replace_and_delete_round_trip() {
        let root = test_root("roundtrip");
        let _ = std::fs::remove_dir_all(&root);
        write_project_at(&root, ID, &project_json(ID, "First")).unwrap();
        assert_eq!(list_projects_at(&root).unwrap(), vec![ID]);
        assert!(read_project_at(&root, ID)
            .unwrap()
            .unwrap()
            .contains("First"));
        write_project_at(&root, ID, &project_json(ID, "Second")).unwrap();
        assert!(read_project_at(&root, ID)
            .unwrap()
            .unwrap()
            .contains("Second"));
        assert!(delete_project_at(&root, ID).unwrap());
        assert!(!delete_project_at(&root, ID).unwrap());
        assert!(list_projects_at(&root).unwrap().is_empty());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn list_ignores_unrelated_files_and_cleanup_removes_only_temps() {
        let root = test_root("cleanup");
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("notes.txt"), b"keep").unwrap();
        std::fs::write(root.join("not-a-project.json"), b"{}").unwrap();
        std::fs::write(root.join(".sortilune-tmp-stale"), b"temp").unwrap();
        assert!(list_projects_at(&root).unwrap().is_empty());
        assert_eq!(cleanup_temps_at(&root).unwrap(), 1);
        assert!(root.join("notes.txt").exists());
        let _ = std::fs::remove_dir_all(root);
    }
}
