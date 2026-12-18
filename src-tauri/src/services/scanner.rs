use crate::models::photo::{DirectoryScanResult, PhotoItem, SubfolderInfo};
use std::fs;
use std::path::Path;
use std::time::UNIX_EPOCH;

const SUPPORTED_EXTS: &[&str] = &["jpg", "jpeg", "png", "webp", "bmp", "gif", "heic"];

pub fn check_folder_permissions(dir: &Path) -> (bool, bool) {
    let can_read = fs::read_dir(dir).is_ok();
    let probe = dir.join(".sortirin_perm_probe.tmp");
    let can_write = match fs::OpenOptions::new().write(true).create_new(true).open(&probe) {
        Ok(_) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    };
    (can_read, can_write)
}

pub fn scan_directory(root_path: &str, sort_by: &str) -> Result<DirectoryScanResult, String> {
    let dir = Path::new(root_path);
    if !dir.is_dir() {
        return Err("Selected path is not a valid folder.".to_string());
    }

    let (can_read, can_write) = check_folder_permissions(dir);
    let entries = fs::read_dir(dir).map_err(|e| format!("Failed to read folder: {}", e))?;

    let mut photos = Vec::new();
    let mut subfolders = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }

        if path.is_dir() {
            subfolders.push(SubfolderInfo {
                name,
                path: path.to_string_lossy().to_string(),
            });
        } else if path.is_file() && is_supported_image(&path) {
            let meta = entry.metadata().ok();
            let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
            let modified_epoch_ms = meta
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);

            photos.push(PhotoItem {
                path: path.to_string_lossy().to_string(),
                file_name: name,
                size_bytes,
                modified_epoch_ms,
                blur_score: -1.0,
                is_blurry: false,
                duplicate_group_id: 0,
            });
        }
    }

    // Subfolder selalu diurutkan sesuai abjad (A-Z) untuk pemetaan shortcut 1-9
    subfolders.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

    match sort_by {
        "oldest" => photos.sort_by_key(|p| p.modified_epoch_ms),
        "name" => photos.sort_by(|a, b| a.file_name.to_lowercase().cmp(&b.file_name.to_lowercase())),
        _ => photos.sort_by(|a, b| b.modified_epoch_ms.cmp(&a.modified_epoch_ms)),
    }

    Ok(DirectoryScanResult {
        root_path: root_path.to_string(),
        can_read,
        can_write,
        photos,
        subfolders,
    })
}

pub fn create_subfolder(root_path: &str, folder_name: &str) -> Result<SubfolderInfo, String> {
    let clean: String = folder_name
        .trim()
        .chars()
        .map(|c| match c {
            '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            _ => c,
        })
        .collect();

    if clean.is_empty() {
        return Err("Folder name cannot be empty.".to_string());
    }

    let target = Path::new(root_path).join(&clean);
    fs::create_dir_all(&target).map_err(|e| format!("Failed to create folder: {}", e))?;

    Ok(SubfolderInfo {
        name: clean,
        path: target.to_string_lossy().to_string(),
    })
}

fn is_supported_image(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|ext| SUPPORTED_EXTS.contains(&ext.to_lowercase().as_str()))
        .unwrap_or(false)
}
