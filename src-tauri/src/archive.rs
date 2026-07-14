use serde::de::{self, DeserializeSeed, MapAccess, SeqAccess, Visitor};
use serde::Deserialize;
use std::collections::HashSet;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Component, Path};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::Manager;

static TEMP_SEQUENCE: AtomicU64 = AtomicU64::new(0);
const MAX_TEXT_ARCHIVE_BYTES: usize = 10 * 1024 * 1024;
const MAX_PNG_ARCHIVE_BYTES: usize = 25 * 1024 * 1024;
const MAX_BATCH_FILES: usize = 64;
const MAX_BATCH_BYTES: usize = 128 * 1024 * 1024;
const MAX_ARCHIVE_PATH_BYTES: usize = 520;
const MAX_ARCHIVE_DEPTH: usize = 8;
const MAX_JSON_DEPTH: usize = 64;
const MAX_ANNOTATION_BYTES: usize = 10 * 1024 * 1024;
const MAX_CACHE_BYTES: usize = 10 * 1024 * 1024;
const TEMP_PREFIX: &str = ".sortilune-tmp-";

#[derive(Clone, Debug, Deserialize)]
pub struct ArchiveWrite {
    rel: String,
    bytes: Vec<u8>,
}

#[tauri::command]
pub fn write_archive(app: tauri::AppHandle, rel: String, bytes: Vec<u8>) -> Result<String, String> {
    let relative = validate_archive_path(&rel)?;
    validate_archive_size(relative, bytes.len())?;
    validate_archive_content(relative, &bytes)?;
    let root = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("could not resolve app data dir: {e}"))?;
    let destination = secure_archive_destination(&root, relative)?;
    write_atomic(&destination, &bytes)?;
    Ok(rel)
}

#[tauri::command]
pub fn write_archive_batch(
    app: tauri::AppHandle,
    files: Vec<ArchiveWrite>,
) -> Result<Vec<String>, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("could not resolve app data dir: {e}"))?;
    write_batch_at(&root, &files, None)
}

#[tauri::command]
pub fn write_archive_annotations(app: tauri::AppHandle, bytes: Vec<u8>) -> Result<String, String> {
    if bytes.len() > MAX_ANNOTATION_BYTES {
        return Err("archive annotations exceed the 10 MB limit".to_string());
    }
    let text = std::str::from_utf8(&bytes)
        .map_err(|_| "archive annotations must contain valid UTF-8".to_string())?;
    validate_json(text)?;
    let value: serde_json::Value = serde_json::from_str(text)
        .map_err(|error| format!("archive annotations are invalid: {error}"))?;
    validate_annotation_envelope(&value)?;
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("could not resolve app data dir: {error}"))?;
    let relative = Path::new("archive/_sortilune/annotations.json");
    let destination = secure_archive_destination(&root, relative)?;
    write_atomic(&destination, &bytes)?;
    Ok(relative.to_string_lossy().replace('\\', "/"))
}

#[tauri::command]
pub fn write_archive_cache(
    app: tauri::AppHandle,
    name: String,
    bytes: Vec<u8>,
) -> Result<String, String> {
    if bytes.len() > MAX_CACHE_BYTES {
        return Err("archive cache file exceeds the 10 MB limit".to_string());
    }
    let cache_name = validate_cache_name(&name)?;
    let text = std::str::from_utf8(&bytes)
        .map_err(|_| "archive cache JSON must contain valid UTF-8".to_string())?;
    validate_json(text)?;
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("could not resolve app data dir: {error}"))?;
    let relative = Path::new("archive/_sortilune/cache").join(cache_name);
    let destination = secure_archive_destination(&root, &relative)?;
    write_atomic(&destination, &bytes)?;
    Ok(relative.to_string_lossy().replace('\\', "/"))
}

#[tauri::command]
pub fn clear_archive_cache(app: tauri::AppHandle) -> Result<usize, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("could not resolve app data dir: {error}"))?;
    clear_archive_cache_at(&root)
}

fn validate_archive_size(path: &Path, size: usize) -> Result<(), String> {
    let maximum = match path.extension().and_then(|extension| extension.to_str()) {
        Some("png" | "wav") => MAX_PNG_ARCHIVE_BYTES,
        _ => MAX_TEXT_ARCHIVE_BYTES,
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
    if rel.len() > MAX_ARCHIVE_PATH_BYTES {
        return Err("archive path is too long".to_string());
    }
    let path = Path::new(rel);
    if path.is_absolute() {
        return Err("archive path must be relative".to_string());
    }
    let mut components = path.components();
    if components.next() != Some(Component::Normal("archive".as_ref())) {
        return Err("archive path must start with archive/".to_string());
    }
    let mut depth = 1;
    for part in components {
        if !matches!(part, Component::Normal(_)) {
            return Err("archive path contains an unsafe component".to_string());
        }
        validate_portable_component(part.as_os_str())?;
        depth += 1;
    }
    if depth < 3 || path.file_name().is_none() {
        return Err("archive path must name a file".to_string());
    }
    if depth > MAX_ARCHIVE_DEPTH {
        return Err("archive path is nested too deeply".to_string());
    }
    match path.extension().and_then(|extension| extension.to_str()) {
        Some("json" | "md" | "svg" | "png" | "wav") => {}
        _ => return Err("archive file type is not allowed".to_string()),
    }
    Ok(path)
}

fn validate_cache_name(name: &str) -> Result<&Path, String> {
    if name.is_empty() || name.len() > 260 {
        return Err("archive cache name has an invalid length".to_string());
    }
    let path = Path::new(name);
    if path.is_absolute() {
        return Err("archive cache name must be relative".to_string());
    }
    let components = path.components().collect::<Vec<_>>();
    if components.is_empty() || components.len() > 2 || path.file_name().is_none() {
        return Err("archive cache name is nested too deeply".to_string());
    }
    for component in components {
        let Component::Normal(value) = component else {
            return Err("archive cache name contains an unsafe component".to_string());
        };
        validate_portable_component(value)?;
    }
    match path.extension().and_then(|extension| extension.to_str()) {
        Some("json") => Ok(path),
        _ => Err("archive cache file type is not allowed".to_string()),
    }
}

fn clear_archive_cache_at(root: &Path) -> Result<usize, String> {
    let cache = root.join("archive/_sortilune/cache");
    let metadata = match std::fs::symlink_metadata(&cache) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(0),
        Err(error) => return Err(format!("could not inspect archive cache: {error}")),
    };
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return Err("archive cache is not a safe directory".to_string());
    }
    std::fs::create_dir_all(root)
        .map_err(|error| format!("could not create application data directory: {error}"))?;
    let canonical_root = std::fs::canonicalize(root)
        .map_err(|error| format!("could not resolve application data directory: {error}"))?;
    validate_cache_ancestors(root, &canonical_root)?;
    let canonical_cache = std::fs::canonicalize(&cache)
        .map_err(|error| format!("could not resolve archive cache: {error}"))?;
    if !canonical_cache.starts_with(&canonical_root) {
        return Err("archive cache resolves outside application data".to_string());
    }
    let count = count_regular_files_without_links(&cache, 0)?;
    std::fs::remove_dir_all(&cache)
        .map_err(|error| format!("could not clear archive cache: {error}"))?;
    Ok(count)
}

fn validate_cache_ancestors(root: &Path, canonical_root: &Path) -> Result<(), String> {
    for relative in ["archive", "archive/_sortilune"] {
        let path = root.join(relative);
        let metadata = std::fs::symlink_metadata(&path)
            .map_err(|error| format!("could not inspect archive cache parent: {error}"))?;
        if metadata.file_type().is_symlink() || !metadata.is_dir() {
            return Err("archive cache parent is not a safe directory".to_string());
        }
        let canonical = std::fs::canonicalize(&path)
            .map_err(|error| format!("could not resolve archive cache parent: {error}"))?;
        if canonical != canonical_root.join(relative) {
            return Err("archive cache parent resolves through a link or junction".to_string());
        }
    }
    Ok(())
}

fn validate_annotation_envelope(value: &serde_json::Value) -> Result<(), String> {
    let object = value
        .as_object()
        .ok_or_else(|| "archive annotations must be a JSON object".to_string())?;
    let allowed = [
        "schema",
        "schema_version",
        "updated_at",
        "records",
        "collections",
    ];
    if object.len() != allowed.len() || object.keys().any(|key| !allowed.contains(&key.as_str())) {
        return Err("archive annotations contain missing or unsupported root fields".to_string());
    }
    if object.get("schema").and_then(serde_json::Value::as_str)
        != Some("sortilune.archive-annotations")
        || object
            .get("schema_version")
            .and_then(serde_json::Value::as_u64)
            != Some(1)
    {
        return Err("archive annotations have an unsupported schema".to_string());
    }
    require_bounded_string(object.get("updated_at"), 1, 64, "annotation timestamp")?;
    let records = object
        .get("records")
        .and_then(serde_json::Value::as_object)
        .ok_or_else(|| "archive annotation records must be an object".to_string())?;
    if records.len() > 25_000 {
        return Err("archive annotations contain too many records".to_string());
    }
    for (id, annotation) in records {
        if !is_uuid(id) {
            return Err("archive annotation record ID is invalid".to_string());
        }
        validate_annotation(id, annotation)?;
    }
    let collections = object
        .get("collections")
        .and_then(serde_json::Value::as_object)
        .ok_or_else(|| "archive annotation collections must be an object".to_string())?;
    if collections.len() > 1_000 {
        return Err("archive annotations contain too many collections".to_string());
    }
    for (id, collection) in collections {
        if !is_uuid(id) {
            return Err("archive collection ID is invalid".to_string());
        }
        validate_collection(id, collection)?;
    }
    Ok(())
}

fn validate_annotation(_id: &str, value: &serde_json::Value) -> Result<(), String> {
    let object = value
        .as_object()
        .ok_or_else(|| "archive annotation must be an object".to_string())?;
    let allowed = [
        "title",
        "tags",
        "favorite",
        "hidden",
        "collections",
        "updated_at",
    ];
    if object.keys().any(|key| !allowed.contains(&key.as_str())) {
        return Err("archive annotation contains unsupported fields".to_string());
    }
    for required in ["tags", "favorite", "hidden", "collections", "updated_at"] {
        if !object.contains_key(required) {
            return Err(format!("archive annotation is missing {required}"));
        }
    }
    if object.contains_key("title") {
        require_bounded_string(object.get("title"), 1, 240, "annotation title")?;
    }
    validate_string_array(object.get("tags"), 32, 64, false, "annotation tags")?;
    if object
        .get("favorite")
        .and_then(serde_json::Value::as_bool)
        .is_none()
        || object
            .get("hidden")
            .and_then(serde_json::Value::as_bool)
            .is_none()
    {
        return Err("archive annotation flags must be booleans".to_string());
    }
    validate_string_array(
        object.get("collections"),
        32,
        36,
        true,
        "annotation collection IDs",
    )?;
    require_bounded_string(object.get("updated_at"), 1, 64, "annotation timestamp")?;
    Ok(())
}

fn validate_collection(id: &str, value: &serde_json::Value) -> Result<(), String> {
    let object = value
        .as_object()
        .ok_or_else(|| "archive collection must be an object".to_string())?;
    let allowed = ["id", "name", "created_at", "updated_at"];
    if object.len() != allowed.len() || object.keys().any(|key| !allowed.contains(&key.as_str())) {
        return Err("archive collection contains missing or unsupported fields".to_string());
    }
    if object.get("id").and_then(serde_json::Value::as_str) != Some(id) {
        return Err("archive collection key and ID do not match".to_string());
    }
    require_bounded_string(object.get("name"), 1, 120, "collection name")?;
    require_bounded_string(
        object.get("created_at"),
        1,
        64,
        "collection creation timestamp",
    )?;
    require_bounded_string(
        object.get("updated_at"),
        1,
        64,
        "collection update timestamp",
    )?;
    Ok(())
}

fn validate_string_array(
    value: Option<&serde_json::Value>,
    maximum_items: usize,
    maximum_length: usize,
    require_uuid: bool,
    label: &str,
) -> Result<(), String> {
    let values = value
        .and_then(serde_json::Value::as_array)
        .ok_or_else(|| format!("{label} must be an array"))?;
    if values.len() > maximum_items {
        return Err(format!("{label} contain too many values"));
    }
    let mut unique = HashSet::new();
    for value in values {
        let text = value
            .as_str()
            .ok_or_else(|| format!("{label} must contain strings"))?;
        if text.is_empty() || text.chars().count() > maximum_length {
            return Err(format!("{label} contain an invalid string length"));
        }
        if require_uuid && !is_uuid(text) {
            return Err(format!("{label} contain an invalid ID"));
        }
        if !unique.insert(text) {
            return Err(format!("{label} must be unique"));
        }
    }
    Ok(())
}

fn require_bounded_string(
    value: Option<&serde_json::Value>,
    minimum: usize,
    maximum: usize,
    label: &str,
) -> Result<(), String> {
    let text = value
        .and_then(serde_json::Value::as_str)
        .ok_or_else(|| format!("{label} must be a string"))?;
    let length = text.chars().count();
    if length < minimum || length > maximum {
        return Err(format!("{label} has an invalid length"));
    }
    Ok(())
}

fn is_uuid(value: &str) -> bool {
    value.len() == 36
        && value.bytes().enumerate().all(|(index, byte)| {
            if [8, 13, 18, 23].contains(&index) {
                byte == b'-'
            } else {
                byte.is_ascii_hexdigit()
            }
        })
}

fn count_regular_files_without_links(directory: &Path, depth: usize) -> Result<usize, String> {
    if depth > 2 {
        return Err("archive cache is nested too deeply".to_string());
    }
    let mut count = 0;
    for entry in std::fs::read_dir(directory)
        .map_err(|error| format!("could not inspect archive cache: {error}"))?
    {
        let entry = entry.map_err(|error| format!("could not inspect archive cache: {error}"))?;
        let file_type = entry
            .file_type()
            .map_err(|error| format!("could not inspect archive cache entry: {error}"))?;
        if file_type.is_symlink() {
            return Err("archive cache contains a symbolic link or junction".to_string());
        }
        if file_type.is_dir() {
            count += count_regular_files_without_links(&entry.path(), depth + 1)?;
        } else if file_type.is_file() {
            count += 1;
        } else {
            return Err("archive cache contains an unsupported entry".to_string());
        }
    }
    Ok(count)
}

fn validate_portable_component(component: &std::ffi::OsStr) -> Result<(), String> {
    let value = component
        .to_str()
        .ok_or_else(|| "archive path component is not valid UTF-8".to_string())?;
    if value.chars().count() > 128 {
        return Err("archive path component is too long".to_string());
    }
    if value.ends_with(['.', ' '])
        || value.chars().any(|character| {
            character.is_control() || matches!(character, '<' | '>' | ':' | '"' | '|' | '?' | '*')
        })
    {
        return Err("archive path contains a non-portable component".to_string());
    }
    let stem = value
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase();
    let is_device = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || stem
            .strip_prefix("COM")
            .or_else(|| stem.strip_prefix("LPT"))
            .is_some_and(|suffix| {
                matches!(suffix, "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9")
            });
    if is_device {
        return Err("archive path contains a reserved device name".to_string());
    }
    Ok(())
}

fn validate_archive_content(path: &Path, bytes: &[u8]) -> Result<(), String> {
    match path.extension().and_then(|extension| extension.to_str()) {
        Some("json") => {
            let text = std::str::from_utf8(bytes)
                .map_err(|_| "JSON archive file must contain valid UTF-8".to_string())?;
            validate_json(text)
        }
        Some("md" | "svg") => std::str::from_utf8(bytes)
            .map(|_| ())
            .map_err(|_| "text archive file must contain valid UTF-8".to_string()),
        Some("png" | "wav") => Ok(()),
        _ => Err("archive file type is not allowed".to_string()),
    }
}

fn validate_json(text: &str) -> Result<(), String> {
    let mut deserializer = serde_json::Deserializer::from_str(text);
    CheckedJsonSeed { depth: 0 }
        .deserialize(&mut deserializer)
        .map_err(|error| format!("invalid JSON archive file: {error}"))?;
    deserializer
        .end()
        .map_err(|error| format!("invalid JSON archive file: {error}"))
}

struct CheckedJson;
struct CheckedJsonSeed {
    depth: usize,
}

impl<'de> DeserializeSeed<'de> for CheckedJsonSeed {
    type Value = CheckedJson;

    fn deserialize<D>(self, deserializer: D) -> Result<Self::Value, D::Error>
    where
        D: serde::Deserializer<'de>,
    {
        if self.depth > MAX_JSON_DEPTH {
            return Err(de::Error::custom("JSON nesting exceeds 64 levels"));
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

fn write_batch_at(
    root: &Path,
    files: &[ArchiveWrite],
    fail_after_commits: Option<usize>,
) -> Result<Vec<String>, String> {
    if files.is_empty() || files.len() > MAX_BATCH_FILES {
        return Err(format!(
            "archive batch must contain between 1 and {MAX_BATCH_FILES} files"
        ));
    }
    validate_batch_total(files.iter().map(|file| file.bytes.len()))?;

    let mut validated = Vec::with_capacity(files.len());
    let mut seen = HashSet::new();
    for file in files {
        let relative = validate_archive_path(&file.rel)?;
        validate_archive_size(relative, file.bytes.len())?;
        validate_archive_content(relative, &file.bytes)?;
        if !seen.insert(file.rel.to_lowercase()) {
            return Err("archive batch contains a duplicate destination".to_string());
        }
        validated.push(relative.to_path_buf());
    }

    // Do every side-effect-free validation before creating archive directories.
    // Invalid batches therefore cannot leave even empty directory remnants.
    let mut destinations = Vec::with_capacity(files.len());
    for (file, relative) in files.iter().zip(&validated) {
        let destination = secure_archive_destination(root, relative)?;
        if destination.exists() {
            return Err(format!("archive destination already exists: {}", file.rel));
        }
        destinations.push(destination);
    }

    let mut staged = Vec::with_capacity(files.len());
    for (file, destination) in files.iter().zip(&destinations) {
        let stage_result = (|| -> Result<std::path::PathBuf, String> {
            let parent = destination
                .parent()
                .ok_or_else(|| "archive destination has no parent directory".to_string())?;
            std::fs::create_dir_all(parent)
                .map_err(|error| format!("could not create archive directory: {error}"))?;
            let filename = destination
                .file_name()
                .and_then(|name| name.to_str())
                .ok_or_else(|| "archive filename is not valid UTF-8".to_string())?;
            let sequence = TEMP_SEQUENCE.fetch_add(1, Ordering::Relaxed);
            let temporary = parent.join(format!(
                "{TEMP_PREFIX}{}-{sequence}-{filename}",
                std::process::id()
            ));
            let mut handle = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&temporary)
                .map_err(|error| format!("could not create staged archive file: {error}"))?;
            if let Err(error) = handle
                .write_all(&file.bytes)
                .and_then(|_| handle.sync_all())
            {
                let _ = std::fs::remove_file(&temporary);
                return Err(format!("could not stage archive file: {error}"));
            }
            Ok(temporary)
        })();
        match stage_result {
            Ok(path) => staged.push(path),
            Err(error) => {
                cleanup_paths(&staged);
                return Err(error);
            }
        }
    }

    let mut committed = Vec::with_capacity(files.len());
    for (index, (temporary, destination)) in staged.iter().zip(&destinations).enumerate() {
        let result = if fail_after_commits == Some(index) {
            Err("injected archive batch interruption".to_string())
        } else {
            commit_new_file(temporary, destination)
        };
        if let Err(error) = result {
            cleanup_paths(&committed);
            cleanup_paths(&staged[index..]);
            return Err(format!("archive batch was rolled back: {error}"));
        }
        committed.push(destination.clone());
    }

    if let Err(error) = sync_parent_directories(&destinations) {
        cleanup_paths(&committed);
        return Err(format!("archive batch was rolled back: {error}"));
    }
    Ok(files.iter().map(|file| file.rel.clone()).collect())
}

fn validate_batch_total(sizes: impl IntoIterator<Item = usize>) -> Result<(), String> {
    let total = sizes.into_iter().try_fold(0usize, |sum, size| {
        sum.checked_add(size)
            .ok_or_else(|| "archive batch byte size overflowed".to_string())
    })?;
    if total > MAX_BATCH_BYTES {
        return Err(format!(
            "archive batch exceeds the {MAX_BATCH_BYTES} byte total limit"
        ));
    }
    Ok(())
}

fn secure_archive_destination(root: &Path, relative: &Path) -> Result<std::path::PathBuf, String> {
    std::fs::create_dir_all(root)
        .map_err(|error| format!("could not create application data directory: {error}"))?;
    let canonical_root = std::fs::canonicalize(root)
        .map_err(|error| format!("could not resolve application data directory: {error}"))?;
    let components = relative.components().collect::<Vec<_>>();
    let mut parent = root.to_path_buf();
    for component in components.iter().take(components.len().saturating_sub(1)) {
        let Component::Normal(name) = component else {
            return Err("archive path contains an unsafe component".to_string());
        };
        parent.push(name);
        match std::fs::symlink_metadata(&parent) {
            Ok(metadata) if metadata.file_type().is_symlink() => {
                return Err("archive path traverses a symbolic link or junction".to_string())
            }
            Ok(metadata) if !metadata.is_dir() => {
                return Err("archive path parent is not a directory".to_string())
            }
            Ok(_) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                std::fs::create_dir(&parent)
                    .map_err(|error| format!("could not create archive directory: {error}"))?;
                let metadata = std::fs::symlink_metadata(&parent)
                    .map_err(|error| format!("could not inspect archive directory: {error}"))?;
                if metadata.file_type().is_symlink() || !metadata.is_dir() {
                    return Err("archive directory was replaced by an unsafe entry".to_string());
                }
            }
            Err(error) => return Err(format!("could not inspect archive directory: {error}")),
        }
    }
    let canonical_parent = std::fs::canonicalize(&parent)
        .map_err(|error| format!("could not resolve archive directory: {error}"))?;
    if !canonical_parent.starts_with(&canonical_root) {
        return Err("archive path resolves outside application data".to_string());
    }
    let filename = relative
        .file_name()
        .ok_or_else(|| "archive path must name a file".to_string())?;
    let destination = parent.join(filename);
    match std::fs::symlink_metadata(&destination) {
        Ok(metadata) if metadata.file_type().is_symlink() => {
            Err("archive destination cannot be a symbolic link".to_string())
        }
        Ok(metadata) if !metadata.is_file() => {
            Err("archive destination is not a regular file".to_string())
        }
        Ok(_) => Ok(destination),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(destination),
        Err(error) => Err(format!("could not inspect archive destination: {error}")),
    }
}

fn cleanup_paths(paths: &[std::path::PathBuf]) {
    for path in paths {
        let _ = std::fs::remove_file(path);
    }
}

#[cfg(windows)]
fn commit_new_file(from: &Path, to: &Path) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{MoveFileExW, MOVEFILE_WRITE_THROUGH};

    let from_wide: Vec<u16> = from.as_os_str().encode_wide().chain(Some(0)).collect();
    let to_wide: Vec<u16> = to.as_os_str().encode_wide().chain(Some(0)).collect();
    let result =
        unsafe { MoveFileExW(from_wide.as_ptr(), to_wide.as_ptr(), MOVEFILE_WRITE_THROUGH) };
    if result == 0 {
        Err(format!(
            "could not commit archive file: {}",
            std::io::Error::last_os_error()
        ))
    } else {
        Ok(())
    }
}

#[cfg(not(windows))]
fn commit_new_file(from: &Path, to: &Path) -> Result<(), String> {
    std::fs::rename(from, to).map_err(|error| format!("could not commit archive file: {error}"))
}

#[cfg(unix)]
fn sync_parent_directories(destinations: &[std::path::PathBuf]) -> Result<(), String> {
    let mut synced = HashSet::new();
    for parent in destinations.iter().filter_map(|path| path.parent()) {
        if synced.insert(parent.to_path_buf()) {
            std::fs::File::open(parent)
                .and_then(|directory| directory.sync_all())
                .map_err(|error| format!("could not sync archive directory: {error}"))?;
        }
    }
    Ok(())
}

#[cfg(not(unix))]
fn sync_parent_directories(_destinations: &[std::path::PathBuf]) -> Result<(), String> {
    Ok(())
}

pub fn cleanup_abandoned_temps(app: &tauri::AppHandle) -> Result<usize, String> {
    let archive = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("could not resolve app data dir: {error}"))?
        .join("archive");
    cleanup_temps_at(&archive, 0)
}

fn cleanup_temps_at(directory: &Path, depth: usize) -> Result<usize, String> {
    if depth > MAX_ARCHIVE_DEPTH {
        return Ok(0);
    }
    match std::fs::symlink_metadata(directory) {
        Ok(metadata) if metadata.file_type().is_symlink() => return Ok(0),
        Ok(metadata) if !metadata.is_dir() => return Ok(0),
        Ok(_) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(0),
        Err(error) => return Err(format!("could not inspect archive temp root: {error}")),
    }
    let mut removed = 0;
    for entry in std::fs::read_dir(directory)
        .map_err(|error| format!("could not inspect archive temp files: {error}"))?
    {
        let entry =
            entry.map_err(|error| format!("could not inspect archive temp entry: {error}"))?;
        let file_type = entry
            .file_type()
            .map_err(|error| format!("could not inspect archive temp type: {error}"))?;
        if file_type.is_symlink() {
            continue;
        }
        if file_type.is_dir() {
            removed += cleanup_temps_at(&entry.path(), depth + 1)?;
        } else if file_type.is_file()
            && entry.file_name().to_string_lossy().starts_with(TEMP_PREFIX)
        {
            std::fs::remove_file(entry.path())
                .map_err(|error| format!("could not remove abandoned archive temp: {error}"))?;
            removed += 1;
        }
    }
    Ok(removed)
}

pub(crate) fn write_atomic(destination: &Path, bytes: &[u8]) -> Result<(), String> {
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
    let temporary = parent.join(format!(
        "{TEMP_PREFIX}{}-{sequence}-{filename}",
        std::process::id()
    ));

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
        assert!(validate_archive_path(
            "archive/today/certificates/sha512-5501e3d72bc42f3b96e16de4dcadcb16768e109662bd16d667d5fd9aee585af31.json"
        )
        .is_ok());
        assert!(validate_archive_path("archive").is_err());
        assert!(validate_archive_path("archive/entry.json").is_err());
        assert!(validate_archive_path("archive/../outside.txt").is_err());
        assert!(validate_archive_path("outside/file.txt").is_err());
        assert!(validate_archive_path("C:\\outside.txt").is_err());
        assert!(validate_archive_path("archive/a/b/c/d/e/f/g/file.json").is_err());
        assert!(validate_archive_path("archive/diary/file.exe").is_err());
        assert!(validate_archive_path("archive/oracle/file:stream.json").is_err());
        assert!(validate_archive_path("archive/oracle/CON.json").is_err());
        assert!(validate_archive_path("archive/oracle/trailing./entry.json").is_err());
        assert!(validate_archive_path(&format!("archive/diary/{}.json", "a".repeat(500))).is_err());
    }

    #[test]
    fn cache_names_are_confined_and_allowlisted() {
        assert!(validate_cache_name("archive-index-v1.json").is_ok());
        assert!(validate_cache_name("segments/fixture.json").is_ok());
        assert!(validate_cache_name("thumbnails/fixture.svg").is_err());
        assert!(validate_cache_name("../annotations.json").is_err());
        assert!(validate_cache_name("nested/too/deep.json").is_err());
        assert!(validate_cache_name("C:\\outside.json").is_err());
        assert!(validate_cache_name("payload.html").is_err());
        assert!(validate_cache_name("CON.json").is_err());
    }

    #[test]
    fn cache_clear_removes_only_the_disposable_subtree() {
        let root = test_root("cache-clear");
        let source = root.join("archive/oracle/source.json");
        let annotations = root.join("archive/_sortilune/annotations.json");
        let cache = root.join("archive/_sortilune/cache/thumbnails");
        std::fs::create_dir_all(source.parent().unwrap()).unwrap();
        std::fs::create_dir_all(&cache).unwrap();
        std::fs::write(&source, b"{}").unwrap();
        std::fs::write(&annotations, b"{}").unwrap();
        std::fs::write(cache.join("one.json"), b"{}").unwrap();
        std::fs::write(cache.join("two.json"), b"{}").unwrap();
        assert_eq!(clear_archive_cache_at(&root).unwrap(), 2);
        assert!(source.exists());
        assert!(annotations.exists());
        assert!(!root.join("archive/_sortilune/cache").exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn cache_clear_refuses_links() {
        use std::os::windows::fs::symlink_file;

        let root = test_root("cache-clear-link");
        let cache = root.join("archive/_sortilune/cache");
        let outside = test_root("cache-clear-outside").join("outside.svg");
        std::fs::create_dir_all(&cache).unwrap();
        std::fs::write(&outside, b"outside").unwrap();
        let link = cache.join("linked.svg");
        if symlink_file(&outside, &link).is_ok() {
            assert!(clear_archive_cache_at(&root)
                .unwrap_err()
                .contains("symbolic link"));
            assert!(outside.exists());
        }
        std::fs::remove_dir_all(root).unwrap();
        std::fs::remove_dir_all(outside.parent().unwrap()).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn cache_clear_refuses_a_linked_parent_even_when_it_points_inside_root() {
        use std::os::windows::fs::symlink_dir;

        let root = test_root("cache-clear-parent-link");
        let redirected = root.join("redirected");
        let archive_link = root.join("archive");
        std::fs::create_dir_all(redirected.join("_sortilune/cache")).unwrap();
        std::fs::write(redirected.join("_sortilune/cache/keep.json"), b"{}").unwrap();
        if symlink_dir(&redirected, &archive_link).is_ok() {
            assert!(clear_archive_cache_at(&root).is_err());
            assert!(redirected.join("_sortilune/cache/keep.json").exists());
        }
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn annotation_envelope_rejects_unknown_fields_and_malformed_entries() {
        let valid = serde_json::json!({
            "schema": "sortilune.archive-annotations",
            "schema_version": 1,
            "updated_at": "2026-07-13T12:00:00.000Z",
            "records": {
                "11111111-1111-4111-8111-111111111111": {
                    "tags": ["moon"],
                    "favorite": true,
                    "hidden": false,
                    "collections": [],
                    "updated_at": "2026-07-13T12:00:00.000Z"
                }
            },
            "collections": {}
        });
        assert!(validate_annotation_envelope(&valid).is_ok());

        let mut unknown = valid.clone();
        unknown
            .as_object_mut()
            .unwrap()
            .insert("unknown".into(), true.into());
        assert!(validate_annotation_envelope(&unknown).is_err());

        let mut malformed = valid;
        malformed["records"]["11111111-1111-4111-8111-111111111111"]["favorite"] = "yes".into();
        assert!(validate_annotation_envelope(&malformed).is_err());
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

    #[test]
    fn text_and_json_content_validation_is_strict() {
        assert!(validate_archive_content(Path::new("archive/diary/entry.md"), &[0xff]).is_err());
        assert!(validate_archive_content(
            Path::new("archive/oracle/entry.json"),
            br#"{"first":1,"first":2}"#
        )
        .unwrap_err()
        .contains("duplicate JSON key"));
        assert!(
            validate_archive_content(Path::new("archive/oracle/entry.json"), b"{broken").is_err()
        );
        assert!(validate_archive_content(Path::new("archive/canvas/art.svg"), b"<svg/>").is_ok());
        assert!(validate_archive_content(Path::new("archive/canvas/art.png"), &[0xff]).is_ok());
    }

    #[test]
    fn json_depth_is_bounded() {
        let at_limit = format!(
            "{}0{}",
            "[".repeat(MAX_JSON_DEPTH),
            "]".repeat(MAX_JSON_DEPTH)
        );
        let too_deep = format!(
            "{}0{}",
            "[".repeat(MAX_JSON_DEPTH + 2),
            "]".repeat(MAX_JSON_DEPTH + 2)
        );
        assert!(validate_json(&at_limit).is_ok());
        assert!(validate_json(&too_deep).is_err());
    }

    #[test]
    fn transactional_batch_commits_every_file() {
        let root = test_root("batch-commit");
        let files = vec![
            archive_write("archive/canvas/work.svg", b"<svg/>"),
            archive_write("archive/canvas/work.json", br#"{"schema_version":1}"#),
        ];
        let paths = write_batch_at(&root, &files, None).expect("batch should commit");
        assert_eq!(paths.len(), 2);
        assert_eq!(std::fs::read(root.join(&paths[0])).unwrap(), b"<svg/>");
        assert_eq!(
            std::fs::read(root.join(&paths[1])).unwrap(),
            br#"{"schema_version":1}"#
        );
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn transactional_batch_rolls_back_an_interruption() {
        let root = test_root("batch-interruption");
        let files = vec![
            archive_write("archive/canvas/work.svg", b"<svg/>"),
            archive_write("archive/canvas/work.json", br#"{"schema_version":1}"#),
        ];
        assert!(write_batch_at(&root, &files, Some(1))
            .unwrap_err()
            .contains("rolled back"));
        assert!(!root.join("archive/canvas/work.svg").exists());
        assert!(!root.join("archive/canvas/work.json").exists());
        let leftovers = std::fs::read_dir(root.join("archive/canvas"))
            .unwrap()
            .collect::<Result<Vec<_>, _>>()
            .unwrap();
        assert!(leftovers.is_empty());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn batch_rejects_duplicate_destinations_before_writing() {
        let root = test_root("batch-duplicate");
        let files = vec![
            archive_write("archive/oracle/Draw.json", b"{}"),
            archive_write("archive/oracle/draw.json", b"{}"),
        ];
        assert!(write_batch_at(&root, &files, None)
            .unwrap_err()
            .contains("duplicate destination"));
        assert!(!root.join("archive").exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn transactional_batch_has_a_total_size_limit() {
        assert!(validate_batch_total([MAX_BATCH_BYTES]).is_ok());
        assert!(validate_batch_total([MAX_BATCH_BYTES, 1])
            .unwrap_err()
            .contains("total limit"));
        assert!(validate_batch_total([usize::MAX, 1])
            .unwrap_err()
            .contains("overflowed"));
    }

    #[test]
    fn archive_destination_rejects_a_regular_file_as_parent() {
        let root = test_root("parent-file");
        std::fs::create_dir(root.join("archive")).unwrap();
        std::fs::write(root.join("archive/oracle"), b"not a directory").unwrap();
        let error =
            secure_archive_destination(&root, Path::new("archive/oracle/entry.json")).unwrap_err();
        assert!(error.contains("parent is not a directory"));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn archive_destination_rejects_a_directory_symlink() {
        use std::os::windows::fs::symlink_dir;

        let root = test_root("parent-symlink");
        let outside = test_root("outside-symlink");
        std::fs::create_dir(root.join("archive")).unwrap();
        let link = root.join("archive/oracle");
        if symlink_dir(&outside, &link).is_ok() {
            let error = secure_archive_destination(&root, Path::new("archive/oracle/entry.json"))
                .unwrap_err();
            assert!(error.contains("symbolic link or junction"));
        }
        std::fs::remove_dir_all(root).unwrap();
        std::fs::remove_dir_all(outside).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn archive_destination_rejects_a_file_symlink() {
        use std::os::windows::fs::symlink_file;

        let root = test_root("destination-symlink");
        let outside = test_root("outside-file-symlink").join("outside.json");
        std::fs::create_dir_all(root.join("archive/oracle")).unwrap();
        std::fs::write(&outside, b"{}").unwrap();
        let link = root.join("archive/oracle/entry.json");
        if symlink_file(&outside, &link).is_ok() {
            let error = secure_archive_destination(&root, Path::new("archive/oracle/entry.json"))
                .unwrap_err();
            assert!(error.contains("destination cannot be a symbolic link"));
        }
        std::fs::remove_dir_all(root).unwrap();
        std::fs::remove_dir_all(outside.parent().unwrap()).unwrap();
    }

    #[test]
    fn startup_cleanup_removes_only_owned_temps() {
        let root = test_root("temp-cleanup");
        let archive = root.join("archive/oracle");
        std::fs::create_dir_all(&archive).unwrap();
        std::fs::write(
            archive.join(format!("{TEMP_PREFIX}123-1-record.json")),
            b"partial",
        )
        .unwrap();
        std::fs::write(archive.join(".foreign.tmp"), b"keep").unwrap();
        std::fs::write(archive.join("record.json"), b"{}").unwrap();
        assert_eq!(cleanup_temps_at(&root.join("archive"), 0).unwrap(), 1);
        assert!(archive.join(".foreign.tmp").exists());
        assert!(archive.join("record.json").exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn startup_cleanup_never_follows_a_directory_symlink() {
        use std::os::windows::fs::symlink_dir;

        let root = test_root("cleanup-symlink");
        let outside = test_root("cleanup-outside");
        let owned_name = format!("{TEMP_PREFIX}123-1-record.json");
        std::fs::write(outside.join(&owned_name), b"outside").unwrap();
        let archive = root.join("archive");
        if symlink_dir(&outside, &archive).is_ok() {
            assert_eq!(cleanup_temps_at(&archive, 0).unwrap(), 0);
            assert!(outside.join(&owned_name).exists());
        }
        std::fs::remove_dir_all(root).unwrap();
        std::fs::remove_dir_all(outside).unwrap();
    }

    fn archive_write(rel: &str, bytes: &[u8]) -> ArchiveWrite {
        ArchiveWrite {
            rel: rel.to_string(),
            bytes: bytes.to_vec(),
        }
    }

    fn test_root(label: &str) -> std::path::PathBuf {
        let root = std::env::temp_dir().join(format!(
            "sortilune-archive-{label}-{}-{}",
            std::process::id(),
            TEMP_SEQUENCE.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::create_dir_all(&root).unwrap();
        root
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
