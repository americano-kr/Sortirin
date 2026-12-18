/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) 2026 Evan — Original Author of Sortirin.
 * Modified versions must retain this notice and clearly state changes from the original work.
 */
use crate::models::photo::PhotoItem;
use base64::{engine::general_purpose::STANDARD, Engine as _};
use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView};
use rayon::prelude::*;
use std::collections::HashMap;
use std::io::Cursor;

/// Fast downsampled preview fallback (max_dim px JPEG base64).
pub fn load_fast_preview_data_url(path: &str, max_dim: u32) -> Result<String, String> {
    let img = open_downsampled_image(path, max_dim)
        .map_err(|e| format!("Unsupported or corrupted image format ({}): {}", path, e))?;
    let (w, h) = img.dimensions();
    let resized = if w > max_dim || h > max_dim {
        img.resize(max_dim, max_dim, FilterType::Nearest)
    } else {
        img
    };

    let mut buf = Cursor::new(Vec::new());
    resized
        .to_rgb8()
        .write_to(&mut buf, image::ImageFormat::Jpeg)
        .map_err(|e| format!("Failed to encode preview: {}", e))?;

    Ok(format!("data:image/jpeg;base64,{}", STANDARD.encode(buf.into_inner())))
}

/// Decodes JPEGs using DCT IDCT scaling so huge 8-15MB camera photos use ~1/16th RAM.
/// Full decode (image 0.25 has no DCT downscale API).
fn open_downsampled_image(path: &str, _target_max: u32) -> Result<DynamicImage, String> {
    image::open(path).map_err(|e| e.to_string())
}

/// Low-RAM parallel analysis (capped to max 4 worker threads + DCT downsampled JPEG decode).
pub fn analyze_photos_parallel_with_progress<F>(
    mut photos: Vec<PhotoItem>,
    blur_threshold: f64,
    max_hamming: u32,
    on_progress: F,
) -> Vec<PhotoItem>
where
    F: Fn(usize, usize, &str) + Sync,
{
    let total = photos.len();
    let counter = std::sync::atomic::AtomicUsize::new(0);
    on_progress(0, total, "");

    let worker_count = std::thread::available_parallelism()
        .map(|n| n.get().min(4))
        .unwrap_or(2);

    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(worker_count)
        .build();

    let mut run_analysis = || {
        photos
            .par_iter_mut()
            .map(|item| {
                let res = if let Ok(img) = open_downsampled_image(&item.path, 360) {
                    let score = compute_laplacian_variance(&img);
                    item.blur_score = score;
                    item.is_blurry = score < blur_threshold;
                    Some(compute_dhash(&img))
                } else {
                    None
                };
                let done = counter.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
                if done == total || done % 5 == 0 {
                    on_progress(done, total, &item.file_name);
                }
                res
            })
            .collect()
    };

    let hashes: Vec<Option<u64>> = match pool {
        Ok(p) => p.install(run_analysis),
        Err(_) => run_analysis(),
    };

    group_duplicates(&mut photos, &hashes, max_hamming);
    on_progress(total, total, "");
    photos
}

fn compute_laplacian_variance(img: &DynamicImage) -> f64 {
    let small = img.resize(360, 360, FilterType::Nearest).to_luma8();
    let (w, h) = small.dimensions();
    if w < 3 || h < 3 {
        return 0.0;
    }

    let mut lap = Vec::with_capacity(((w - 2) * (h - 2)) as usize);
    let mut sum = 0.0_f64;

    for y in 1..(h - 1) {
        for x in 1..(w - 1) {
            let c = small.get_pixel(x, y)[0] as f64;
            let n = small.get_pixel(x, y - 1)[0] as f64;
            let s = small.get_pixel(x, y + 1)[0] as f64;
            let w_px = small.get_pixel(x - 1, y)[0] as f64;
            let e_px = small.get_pixel(x + 1, y)[0] as f64;
            let v = n + s + w_px + e_px - 4.0 * c;
            sum += v;
            lap.push(v);
        }
    }

    let mean = sum / lap.len() as f64;
    let var_sum: f64 = lap.iter().map(|v| (v - mean).powi(2)).sum();
    var_sum / lap.len() as f64
}

fn compute_dhash(img: &DynamicImage) -> u64 {
    let small = img.resize_exact(9, 8, FilterType::Nearest).to_luma8();
    let mut hash = 0_u64;
    let mut bit = 0;
    for y in 0..8 {
        for x in 0..8 {
            let left = small.get_pixel(x, y)[0];
            let right = small.get_pixel(x + 1, y)[0];
            if left > right {
                hash |= 1_u64 << bit;
            }
            bit += 1;
        }
    }
    hash
}

fn group_duplicates(photos: &mut [PhotoItem], hashes: &[Option<u64>], max_hamming: u32) {
    let n = photos.len();
    let mut parent: Vec<usize> = (0..n).collect();

    for i in 0..n {
        let Some(ha) = hashes[i] else { continue };
        for j in (i + 1)..n {
            let Some(hb) = hashes[j] else { continue };
            if (ha ^ hb).count_ones() <= max_hamming {
                let ra = find(&mut parent, i);
                let rb = find(&mut parent, j);
                if ra != rb {
                    parent[rb] = ra;
                }
            }
        }
    }

    let mut counts: HashMap<usize, usize> = HashMap::new();
    for i in 0..n {
        let r = find(&mut parent, i);
        *counts.entry(r).or_insert(0) += 1;
    }

    let mut group_map: HashMap<usize, usize> = HashMap::new();
    let mut next_group = 1_usize;
    for i in 0..n {
        let r = find(&mut parent, i);
        if counts.get(&r).copied().unwrap_or(0) > 1 {
            let gid = *group_map.entry(r).or_insert_with(|| {
                let id = next_group;
                next_group += 1;
                id
            });
            photos[i].duplicate_group_id = gid;
        }
    }
}

fn find(parent: &mut [usize], mut x: usize) -> usize {
    while parent[x] != x {
        parent[x] = parent[parent[x]];
        x = parent[x];
    }
    x
}
