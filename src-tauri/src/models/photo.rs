use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhotoItem {
    pub path: String,
    pub file_name: String,
    pub size_bytes: u64,
    pub modified_epoch_ms: u64,
    pub blur_score: f64,
    pub is_blurry: bool,
    pub duplicate_group_id: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubfolderInfo {
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectoryScanResult {
    pub root_path: String,
    pub can_read: bool,
    pub can_write: bool,
    pub photos: Vec<PhotoItem>,
    pub subfolders: Vec<SubfolderInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveAction {
    pub source_path: String,
    pub destination_path: String,
    pub category_name: String,
    pub file_name: String,
}
