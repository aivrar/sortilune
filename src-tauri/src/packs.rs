use serde::de::{self, DeserializeSeed, MapAccess, SeqAccess, Visitor};
use serde::Serialize;
use std::collections::HashSet;
use std::fs::OpenOptions;
use std::io::Read;
use std::path::{Path, PathBuf};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

const MAX_PACK_BYTES: usize = 5 * 1024 * 1024;
const MAX_REGISTRY_BYTES: usize = 10 * 1024 * 1024;
const MAX_JSON_DEPTH: usize = 32;
const PACK_SUFFIX: &str = ".sortilune-pack.json";
const TEMP_PREFIX: &str = ".sortilune-tmp-";

#[derive(Debug, Serialize)]
pub struct PackCommandError {
    code: &'static str,
    path: String,
    message: String,
}

impl PackCommandError {
    fn new(code: &'static str, path: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code,
            path: path.into(),
            message: message.into(),
        }
    }
}

#[derive(Debug, Serialize)]
pub struct SelectedPackFile {
    source_name: String,
    json_text: String,
    bytes: usize,
}

#[tauri::command]
pub async fn select_pack_file(
    app: tauri::AppHandle,
) -> Result<Option<SelectedPackFile>, PackCommandError> {
    let selected = app
        .dialog()
        .file()
        .add_filter("Sortilune pack", &["json"])
        .blocking_pick_file();
    let Some(selected) = selected else {
        return Ok(None);
    };
    let path = selected.into_path().map_err(|error| {
        PackCommandError::new(
            "file.path",
            "$",
            format!("Could not use selected file: {error}"),
        )
    })?;
    inspect_pack_path(&path).map(Some)
}

#[tauri::command]
pub fn read_pack_registry(app: tauri::AppHandle) -> Result<Option<String>, PackCommandError> {
    read_bounded_optional(&pack_root(&app)?.join("registry.json"), MAX_REGISTRY_BYTES)
}

#[tauri::command]
pub fn write_pack_registry(
    app: tauri::AppHandle,
    json_text: String,
) -> Result<String, PackCommandError> {
    if json_text.len() > MAX_REGISTRY_BYTES {
        return Err(PackCommandError::new(
            "registry.size",
            "$",
            "Pack registry exceeds the 10 MiB limit.",
        ));
    }
    validate_checked_json(&json_text).map_err(|message| json_error("registry.json", message))?;
    validate_registry_envelope(&json_text)?;
    let destination = pack_root(&app)?.join("registry.json");
    crate::archive::write_atomic(&destination, json_text.as_bytes())
        .map_err(|message| PackCommandError::new("registry.write", "$", message))?;
    Ok("packs/registry.json".to_string())
}

#[tauri::command]
pub fn read_pack_content(
    app: tauri::AppHandle,
    storage_key: String,
) -> Result<Option<String>, PackCommandError> {
    let key = validate_storage_key(&storage_key)?;
    read_bounded_optional(
        &pack_root(&app)?.join("content").join(format!("{key}.json")),
        MAX_PACK_BYTES,
    )
}

#[tauri::command]
pub fn write_pack_content(
    app: tauri::AppHandle,
    storage_key: String,
    json_text: String,
) -> Result<String, PackCommandError> {
    let key = validate_storage_key(&storage_key)?;
    if json_text.len() > MAX_PACK_BYTES {
        return Err(PackCommandError::new(
            "content.size",
            "$",
            "Pack content exceeds the 5 MiB limit.",
        ));
    }
    validate_checked_json(&json_text).map_err(|message| json_error("content", message))?;
    let destination = pack_root(&app)?.join("content").join(format!("{key}.json"));
    if let Some(existing) = read_bounded_optional(&destination, MAX_PACK_BYTES)? {
        if existing == json_text {
            return Ok(format!("packs/content/{key}.json"));
        }
        return Err(PackCommandError::new(
            "content.conflict",
            "$",
            "This pack identity already has different content.",
        ));
    }
    crate::archive::write_atomic(&destination, json_text.as_bytes())
        .map_err(|message| PackCommandError::new("content.write", "$", message))?;
    Ok(format!("packs/content/{key}.json"))
}

#[tauri::command]
pub fn delete_pack_content(
    app: tauri::AppHandle,
    storage_key: String,
) -> Result<bool, PackCommandError> {
    let key = validate_storage_key(&storage_key)?;
    let destination = pack_root(&app)?.join("content").join(format!("{key}.json"));
    match std::fs::remove_file(destination) {
        Ok(()) => Ok(true),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(PackCommandError::new(
            "content.delete",
            "$",
            format!("Could not remove pack content: {error}"),
        )),
    }
}

#[tauri::command]
pub async fn export_pack_file(
    app: tauri::AppHandle,
    suggested_name: String,
    json_text: String,
) -> Result<Option<String>, PackCommandError> {
    if json_text.len() > MAX_PACK_BYTES {
        return Err(PackCommandError::new(
            "export.size",
            "$",
            "Pack export exceeds the 5 MiB limit.",
        ));
    }
    validate_checked_json(&json_text).map_err(|message| json_error("export", message))?;
    let safe_name = safe_suggested_name(&suggested_name);
    let selected = app
        .dialog()
        .file()
        .add_filter("Sortilune pack", &["json"])
        .set_file_name(format!("{safe_name}{PACK_SUFFIX}"))
        .blocking_save_file();
    let Some(selected) = selected else {
        return Ok(None);
    };
    let mut path = selected.into_path().map_err(|error| {
        PackCommandError::new(
            "export.path",
            "$",
            format!("Could not use save path: {error}"),
        )
    })?;
    if !path
        .file_name()
        .and_then(|value| value.to_str())
        .is_some_and(|name| name.to_ascii_lowercase().ends_with(PACK_SUFFIX))
    {
        let current = path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or(&safe_name);
        path.set_file_name(format!("{current}{PACK_SUFFIX}"));
    }
    crate::archive::write_atomic(&path, format!("{json_text}\n").as_bytes())
        .map_err(|message| PackCommandError::new("export.write", "$", message))?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

fn inspect_pack_path(path: &Path) -> Result<SelectedPackFile, PackCommandError> {
    let source_name = path
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| {
            PackCommandError::new("file.name", "$", "Selected filename is not valid Unicode.")
        })?
        .to_string();
    if !source_name.to_ascii_lowercase().ends_with(PACK_SUFFIX) {
        return Err(PackCommandError::new(
            "file.extension",
            "$",
            format!("Choose a file ending in {PACK_SUFFIX}."),
        ));
    }
    let file = OpenOptions::new().read(true).open(path).map_err(|error| {
        PackCommandError::new(
            "file.read",
            "$",
            format!("Could not open selected pack: {error}"),
        )
    })?;
    let metadata = file.metadata().map_err(|error| {
        PackCommandError::new(
            "file.metadata",
            "$",
            format!("Could not inspect selected pack: {error}"),
        )
    })?;
    if !metadata.is_file() {
        return Err(PackCommandError::new(
            "file.type",
            "$",
            "Selected pack must be a regular file.",
        ));
    }
    if metadata.len() > MAX_PACK_BYTES as u64 {
        return Err(PackCommandError::new(
            "file.size",
            "$",
            "Selected pack exceeds the 5 MiB limit.",
        ));
    }
    let mut bytes = Vec::with_capacity(metadata.len() as usize);
    file.take(MAX_PACK_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| {
            PackCommandError::new(
                "file.read",
                "$",
                format!("Could not read selected pack: {error}"),
            )
        })?;
    if bytes.len() > MAX_PACK_BYTES {
        return Err(PackCommandError::new(
            "file.size",
            "$",
            "Selected pack exceeds the 5 MiB limit.",
        ));
    }
    let text = String::from_utf8(bytes).map_err(|_| {
        PackCommandError::new("file.utf8", "$", "Selected pack is not valid UTF-8 text.")
    })?;
    validate_checked_json(&text).map_err(|message| json_error(&source_name, message))?;
    Ok(SelectedPackFile {
        source_name,
        bytes: text.len(),
        json_text: text,
    })
}

fn pack_root(app: &tauri::AppHandle) -> Result<PathBuf, PackCommandError> {
    app.path()
        .app_data_dir()
        .map(|path| path.join("packs"))
        .map_err(|error| {
            PackCommandError::new(
                "storage.root",
                "$",
                format!("Could not resolve pack storage: {error}"),
            )
        })
}

fn read_bounded_optional(path: &Path, maximum: usize) -> Result<Option<String>, PackCommandError> {
    let bytes = match std::fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => {
            return Err(PackCommandError::new(
                "storage.read",
                "$",
                format!("Could not read pack storage: {error}"),
            ))
        }
    };
    if bytes.len() > maximum {
        return Err(PackCommandError::new(
            "storage.size",
            "$",
            "Stored pack data is unexpectedly large.",
        ));
    }
    String::from_utf8(bytes).map(Some).map_err(|_| {
        PackCommandError::new("storage.utf8", "$", "Stored pack data is not valid UTF-8.")
    })
}

fn validate_storage_key(value: &str) -> Result<&str, PackCommandError> {
    if value.len() == 64
        && value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
    {
        Ok(value)
    } else {
        Err(PackCommandError::new(
            "storage.key",
            "$",
            "Pack storage key is invalid.",
        ))
    }
}

fn validate_registry_envelope(text: &str) -> Result<(), PackCommandError> {
    let value: serde_json::Value = serde_json::from_str(text).map_err(|error| {
        PackCommandError::new(
            "registry.json",
            "$",
            format!("Pack registry is invalid: {error}"),
        )
    })?;
    let object = value.as_object().ok_or_else(|| {
        PackCommandError::new("registry.shape", "$", "Pack registry must be an object.")
    })?;
    if object.get("schema").and_then(serde_json::Value::as_str) != Some("sortilune.pack-registry")
        || object
            .get("schema_version")
            .and_then(serde_json::Value::as_u64)
            != Some(1)
        || !object
            .get("updated_at")
            .is_some_and(serde_json::Value::is_string)
    {
        return Err(PackCommandError::new(
            "registry.shape",
            "$",
            "Pack registry has an unsupported format.",
        ));
    }
    let entries = object
        .get("entries")
        .and_then(serde_json::Value::as_array)
        .ok_or_else(|| {
            PackCommandError::new(
                "registry.shape",
                "/entries",
                "Pack registry entries must be an array.",
            )
        })?;
    if entries.len() > 1000 {
        return Err(PackCommandError::new(
            "registry.entries",
            "/entries",
            "Pack registry contains too many entries.",
        ));
    }
    Ok(())
}

fn safe_suggested_name(value: &str) -> String {
    let safe = value
        .chars()
        .filter(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
        .take(80)
        .collect::<String>();
    if safe.is_empty() {
        "sortilune-starter".to_string()
    } else {
        safe
    }
}

fn json_error(path: &str, message: String) -> PackCommandError {
    let code = if message.contains("duplicate JSON key") {
        "json.duplicate-key"
    } else if message.contains("nesting exceeds") {
        "json.depth"
    } else {
        "json.syntax"
    };
    PackCommandError::new(code, path, message)
}

struct CheckedJson;
struct CheckedJsonSeed {
    depth: usize,
}

fn validate_checked_json(text: &str) -> Result<(), String> {
    let mut deserializer = serde_json::Deserializer::from_str(text);
    CheckedJsonSeed { depth: 0 }
        .deserialize(&mut deserializer)
        .map_err(|error| format!("Pack JSON is invalid: {error}"))?;
    deserializer
        .end()
        .map_err(|error| format!("Pack JSON is invalid: {error}"))
}

impl<'de> DeserializeSeed<'de> for CheckedJsonSeed {
    type Value = CheckedJson;

    fn deserialize<D>(self, deserializer: D) -> Result<Self::Value, D::Error>
    where
        D: serde::Deserializer<'de>,
    {
        if self.depth > MAX_JSON_DEPTH {
            return Err(de::Error::custom("JSON nesting exceeds 32 levels"));
        }
        deserializer.deserialize_any(CheckedJsonVisitor { depth: self.depth })
    }
}

struct CheckedJsonVisitor {
    depth: usize,
}

impl<'de> Visitor<'de> for CheckedJsonVisitor {
    type Value = CheckedJson;

    fn expecting(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("a JSON value")
    }

    fn visit_bool<E>(self, _value: bool) -> Result<Self::Value, E> {
        Ok(CheckedJson)
    }
    fn visit_i64<E>(self, _value: i64) -> Result<Self::Value, E> {
        Ok(CheckedJson)
    }
    fn visit_u64<E>(self, _value: u64) -> Result<Self::Value, E> {
        Ok(CheckedJson)
    }
    fn visit_f64<E>(self, value: f64) -> Result<Self::Value, E>
    where
        E: de::Error,
    {
        if value.is_finite() {
            Ok(CheckedJson)
        } else {
            Err(E::custom("JSON number must be finite"))
        }
    }
    fn visit_str<E>(self, _value: &str) -> Result<Self::Value, E> {
        Ok(CheckedJson)
    }
    fn visit_string<E>(self, _value: String) -> Result<Self::Value, E> {
        Ok(CheckedJson)
    }
    fn visit_none<E>(self) -> Result<Self::Value, E> {
        Ok(CheckedJson)
    }
    fn visit_unit<E>(self) -> Result<Self::Value, E> {
        Ok(CheckedJson)
    }
    fn visit_seq<A>(self, mut sequence: A) -> Result<Self::Value, A::Error>
    where
        A: SeqAccess<'de>,
    {
        while sequence
            .next_element_seed(CheckedJsonSeed {
                depth: self.depth + 1,
            })?
            .is_some()
        {}
        Ok(CheckedJson)
    }
    fn visit_map<A>(self, mut map: A) -> Result<Self::Value, A::Error>
    where
        A: MapAccess<'de>,
    {
        let mut keys = HashSet::new();
        while let Some(key) = map.next_key::<String>()? {
            if !keys.insert(key.clone()) {
                return Err(de::Error::custom(format!("duplicate JSON key: {key}")));
            }
            map.next_value_seed(CheckedJsonSeed {
                depth: self.depth + 1,
            })?;
        }
        Ok(CheckedJson)
    }
}

pub fn cleanup_abandoned_temps(app: &tauri::AppHandle) -> Result<usize, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("could not resolve app data dir: {error}"))?
        .join("packs");
    cleanup_temps_at(&root, 0)
}

fn cleanup_temps_at(directory: &Path, depth: usize) -> Result<usize, String> {
    if depth > 2 {
        return Ok(0);
    }
    let entries = match std::fs::read_dir(directory) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(0),
        Err(error) => return Err(format!("could not inspect pack temp files: {error}")),
    };
    let mut removed = 0;
    for entry in entries {
        let entry = entry.map_err(|error| format!("could not inspect pack temp entry: {error}"))?;
        let file_type = entry
            .file_type()
            .map_err(|error| format!("could not inspect pack temp type: {error}"))?;
        if file_type.is_dir() {
            removed += cleanup_temps_at(&entry.path(), depth + 1)?;
        } else if file_type.is_file()
            && entry.file_name().to_string_lossy().starts_with(TEMP_PREFIX)
        {
            std::fs::remove_file(entry.path())
                .map_err(|error| format!("could not remove abandoned pack temp: {error}"))?;
            removed += 1;
        }
    }
    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn test_root(label: &str) -> PathBuf {
        std::env::temp_dir().join(format!("sortilune-pack-{label}-{}", std::process::id()))
    }

    #[test]
    fn checked_json_rejects_duplicate_keys_and_depth() {
        assert!(validate_checked_json(r#"{"a":1,"a":2}"#)
            .unwrap_err()
            .contains("duplicate JSON key"));
        let accepted = format!(
            "{}0{}",
            "[".repeat(MAX_JSON_DEPTH),
            "]".repeat(MAX_JSON_DEPTH)
        );
        let rejected = format!(
            "{}0{}",
            "[".repeat(MAX_JSON_DEPTH + 2),
            "]".repeat(MAX_JSON_DEPTH + 2)
        );
        assert!(validate_checked_json(&accepted).is_ok());
        assert!(validate_checked_json(&rejected)
            .unwrap_err()
            .contains("nesting exceeds"));
    }

    #[test]
    fn selected_file_checks_suffix_size_utf8_and_json() {
        let root = test_root("inspect");
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let valid = root.join("valid.sortilune-pack.json");
        std::fs::write(&valid, br#"{"schema":"sortilune.pack"}"#).unwrap();
        assert_eq!(inspect_pack_path(&valid).unwrap().bytes, 27);
        let wrong = root.join("valid.json");
        std::fs::write(&wrong, b"{}").unwrap();
        assert_eq!(
            inspect_pack_path(&wrong).unwrap_err().code,
            "file.extension"
        );
        let malformed = root.join("bad.sortilune-pack.json");
        std::fs::write(&malformed, [0xff, 0xfe]).unwrap();
        assert_eq!(inspect_pack_path(&malformed).unwrap_err().code, "file.utf8");
        let duplicate = root.join("duplicate.sortilune-pack.json");
        std::fs::write(&duplicate, br#"{"a":1,"a":2}"#).unwrap();
        assert_eq!(
            inspect_pack_path(&duplicate).unwrap_err().code,
            "json.duplicate-key"
        );
        let oversized = root.join("large.sortilune-pack.json");
        let mut handle = std::fs::File::create(&oversized).unwrap();
        handle.set_len(MAX_PACK_BYTES as u64 + 1).unwrap();
        handle.flush().unwrap();
        assert_eq!(inspect_pack_path(&oversized).unwrap_err().code, "file.size");
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn storage_keys_and_registry_envelopes_are_bounded() {
        assert!(validate_storage_key(&"a".repeat(64)).is_ok());
        assert!(validate_storage_key("../outside").is_err());
        assert!(validate_registry_envelope(r#"{"schema":"sortilune.pack-registry","schema_version":1,"updated_at":"2026-07-13T00:00:00Z","entries":[]}"#).is_ok());
        assert!(validate_registry_envelope(
            r#"{"schema":"wrong","schema_version":1,"updated_at":"x","entries":[]}"#
        )
        .is_err());
    }

    #[test]
    fn temp_cleanup_removes_only_pack_temps() {
        let root = test_root("cleanup");
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("content")).unwrap();
        std::fs::write(root.join(".sortilune-tmp-one"), b"temp").unwrap();
        std::fs::write(root.join("content/.sortilune-tmp-two"), b"temp").unwrap();
        std::fs::write(root.join("content/keep.json"), b"{}").unwrap();
        assert_eq!(cleanup_temps_at(&root, 0).unwrap(), 2);
        assert!(root.join("content/keep.json").exists());
        let _ = std::fs::remove_dir_all(root);
    }
}
