/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) 2026 Evan — Original Author of Sortirin.
 * Modified versions must retain this notice and clearly state changes from the original work.
 */
mod models;
mod services;

use models::photo::{DirectoryScanResult, MoveAction, PhotoItem, SubfolderInfo};
use services::{file_mover, image_engine, scanner};
use std::sync::{mpsc, Mutex};
use tauri::{Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

struct AppState {
    undo_stack: Mutex<Vec<MoveAction>>,
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct AnalyzeProgressPayload {
    processed: usize,
    total: usize,
    current_file: String
}

use std::sync::atomic::{AtomicBool, Ordering};
static PICKER_OPEN: AtomicBool = AtomicBool::new(false);

#[tauri::command]
async fn pick_folder(app: tauri::AppHandle) -> Option<String> {
    if PICKER_OPEN.swap(true, Ordering::SeqCst) {
        return None;
    }
    let (tx, rx) = mpsc::sync_channel(1);
    let mut dialog = app.dialog().file().set_title("Choose Photo Folder");
    if let Some(win) = app.get_webview_window("main") {
        dialog = dialog.set_parent(&win);
    }
    dialog.pick_folder(move |folder| {
        let _ = tx.send(folder.map(|p| p.to_string()));
    });
    let res = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten())
        .await
        .ok()
        .flatten();
    PICKER_OPEN.store(false, Ordering::SeqCst);
    res
}

#[tauri::command]
async fn scan_directory(root_path: String, sort_by: String) -> Result<DirectoryScanResult, String> {
    tauri::async_runtime::spawn_blocking(move || scanner::scan_directory(&root_path, &sort_by))
        .await
        .map_err(|e| format!("Task failed: {}", e))?
}

#[tauri::command]
fn create_subfolder(root_path: String, folder_name: String) -> Result<SubfolderInfo, String> {
    scanner::create_subfolder(&root_path, &folder_name)
}

#[tauri::command]
async fn get_photo_preview(path: String, max_dim: Option<u32>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        image_engine::load_fast_preview_data_url(&path, max_dim.unwrap_or(1400))
    })
    .await
    .map_err(|e| format!("Task failed: {}", e))?
}

#[tauri::command]
async fn analyze_photos(
    app: tauri::AppHandle,
    photos: Vec<PhotoItem>,
    blur_threshold: f64,
) -> Result<Vec<PhotoItem>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        image_engine::analyze_photos_parallel_with_progress(
            photos,
            blur_threshold,
            5,
            |processed, total, current: &str| {
                let _ = app.emit(
                    "analyze-progress",
                    AnalyzeProgressPayload { processed, total, current_file: current.to_string() },
                );
            },
        )
    })
    .await
    .map_err(|e| format!("Task failed: {}", e))
}

#[tauri::command]
fn move_photo(
    state: State<AppState>,
    source_path: String,
    dest_folder: String,
    category_name: String,
) -> Result<MoveAction, String> {
    let action = file_mover::move_file(&source_path, &dest_folder, &category_name)?;
    state.undo_stack.lock().unwrap().push(action.clone());
    Ok(action)
}

#[tauri::command]
fn undo_last_move(state: State<AppState>) -> Result<Option<MoveAction>, String> {
    let mut stack = state.undo_stack.lock().unwrap();
    if let Some(last) = stack.pop() {
        file_mover::undo_move(&last)?;
        return Ok(Some(last));
    }
    Ok(None)
}

#[tauri::command]
fn exit_app(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(40));
        app.exit(0);
        std::process::exit(0);
    });
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://") || url.starts_with("mailto:")) {
        return Err("Unsupported URL scheme".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let escaped_url = url.replace('&', "^&");
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &escaped_url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open link: {}", e))?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState {
            undo_stack: Mutex::new(Vec::new()),
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.emit("request-window-close", ());
            }
        })
        .invoke_handler(tauri::generate_handler![
            pick_folder,
            scan_directory,
            create_subfolder,
            get_photo_preview,
            analyze_photos,
            move_photo,
            undo_last_move,
            exit_app,
            open_external_url
        ])
        .run(tauri::generate_context!())
        .expect("Failed to start Sortirin.");
}
