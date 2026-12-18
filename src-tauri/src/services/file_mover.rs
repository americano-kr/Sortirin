use crate::models::photo::MoveAction;
use std::fs;
use std::path::{Path, PathBuf};

pub fn move_file(source: &str, dest_folder: &str, category_name: &str) -> Result<MoveAction, String> {
    let src_path = Path::new(source);
    let file_name = src_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .ok_or_else(|| "Invalid file name.".to_string())?;

    let dest_dir = Path::new(dest_folder);
    fs::create_dir_all(dest_dir).map_err(|e| format!("Failed to prepare destination folder: {}", e))?;

    let target_path = resolve_unique_path(dest_dir, &file_name);
    move_with_fallback(src_path, &target_path)?;

    Ok(MoveAction {
        source_path: source.to_string(),
        destination_path: target_path.to_string_lossy().to_string(),
        category_name: category_name.to_string(),
        file_name,
    })
}

pub fn undo_move(action: &MoveAction) -> Result<(), String> {
    let dest = Path::new(&action.destination_path);
    let src = Path::new(&action.source_path);
    if dest.exists() {
        move_with_fallback(dest, src)?;
    }
    Ok(())
}

fn move_with_fallback(src: &Path, dst: &Path) -> Result<(), String> {
    if fs::rename(src, dst).is_ok() {
        return Ok(());
    }
    fs::copy(src, dst).map_err(|e| format!("Failed to copy file while moving: {}", e))?;
    fs::remove_file(src).map_err(|e| format!("Failed to remove source file: {}", e))?;
    Ok(())
}

fn resolve_unique_path(dir: &Path, file_name: &str) -> PathBuf {
    let candidate = dir.join(file_name);
    if !candidate.exists() {
        return candidate;
    }
    let path_obj = Path::new(file_name);
    let stem = path_obj.file_stem().and_then(|s| s.to_str()).unwrap_or(file_name);
    let ext = path_obj.extension().and_then(|e| e.to_str()).unwrap_or("");

    let mut idx = 1;
    loop {
        let next_name = if ext.is_empty() {
            format!("{} ({})", stem, idx)
        } else {
            format!("{} ({}).{}", stem, idx, ext)
        };
        let next_path = dir.join(next_name);
        if !next_path.exists() {
            return next_path;
        }
        idx += 1;
    }
}
