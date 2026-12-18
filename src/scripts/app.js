/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) 2026 Evan — Original Author of Sortirin.
 * Modified versions must retain this notice and clearly state changes from the original work.
 */
const state = {
  screen: "landing",
  rootPath: "",
  allSubfolders: [],
  checkedFolderNames: new Set(),
  selectedCategories: [], // Sorted alphabetically, mapped 1..9
  photos: [],
  initialTotal: 0,
  movedCounts: {},
  undoCount: 0,
  currentIndex: 0,
  viewMode: "grid",       // "grid" | "list"
  fitMode: "fit",
  sortBy: "newest",
  filterMode: "ALL",      // "ALL" | "BLURRY" | "DUPLICATE"
  zoom: 1,
  panX: 0,
  panY: 0,
  previewCache: new Map() // Pre-fetched preview data URLs
};
let isAnalyzingNow = false;
const bubbleStage = document.getElementById("bubble-stage");
const screens = {
  landing: document.getElementById("screen-landing"),
  loading: document.getElementById("screen-loading"),
  page1: document.getElementById("screen-page1"),
  page2: document.getElementById("screen-page2"),
  workspace: document.getElementById("screen-workspace"),
  ending: document.getElementById("screen-ending")
};

function switchScreen(name) {
  state.screen = name;
  Object.entries(screens).forEach(([k, el]) => el.classList.toggle("active", k === name));
  bubbleStage.classList.remove("mode-landing", "mode-loading", "mode-bokeh", "mode-hidden");
  if (name === "landing") bubbleStage.classList.add("mode-landing");
  else if (name === "loading") bubbleStage.classList.add("mode-loading");
  else if (name === "page1" || name === "page2" || name === "ending") bubbleStage.classList.add("mode-bokeh");
  else bubbleStage.classList.add("mode-hidden");
}

// 1. Landing -> Loading -> Page 1
screens.landing.addEventListener("click", () => {
  switchScreen("loading");
  const stripeBar = document.getElementById("loading-stripe-bar");
  const loadingText = document.getElementById("loading-status-text");
  stripeBar.style.width = "0%";

  let dotStep = 1;
  const dotTimer = setInterval(() => {
    dotStep = (dotStep % 3) + 1;
    loadingText.textContent = "Loading" + ".".repeat(dotStep);
  }, 320);

  let pct = 0;
  const timer = setInterval(() => {
    pct += 20;
    stripeBar.style.width = `${pct}%`;
    if (pct >= 100) {
      clearInterval(timer);
      clearInterval(dotTimer);
      setTimeout(() => switchScreen("page1"), 400);
    }
  }, 360);
});

// 2. Page 1: Pick Folder & Check Permissions
let isPickingFolder = false;

async function handlePickFolder() {
  if (isPickingFolder) return;
  isPickingFolder = true;
  const pickBtn = document.getElementById("btn-pick-folder");
  pickBtn.disabled = true;

  const permBadge = document.getElementById("permission-badge");
  try {
    const picked = await window.SortirinBridge.pickFolder();
    if (!picked) return;
    const scan = await window.SortirinBridge.scanDirectory(picked, state.sortBy);

    state.rootPath = scan.rootPath;
    state.photos = scan.photos;
    state.initialTotal = scan.photos.length;
    state.allSubfolders = scan.subfolders;
    state.checkedFolderNames = new Set(scan.subfolders.map(s => s.name));
    state.movedCounts = {};
    state.previewCache.clear();
    const fc = document.getElementById("ws-files-container");
    if (fc) fc.dataset.windowKey = "";

    document.getElementById("page1-folder-text").textContent = scan.rootPath;
    permBadge.classList.remove("hidden", "ok", "err");
    if (scan.canRead && scan.canWrite) {
      permBadge.classList.add("ok");
      permBadge.textContent = `Folder permissions OK (Read & Move) • ${scan.photos.length.toLocaleString()} photos found`;
      document.getElementById("btn-page1-next").disabled = false;
    } else {
      permBadge.classList.add("err");
      permBadge.textContent = "Write access blocked (check Windows Controlled Folder Access or choose another folder).";
      document.getElementById("btn-page1-next").disabled = true;
    }
  } catch (err) {
    console.error("Error pilih folder:", err);
    permBadge.classList.remove("hidden", "ok");
    permBadge.classList.add("err");
    permBadge.textContent = "Failed to open folder: " + (err?.message || String(err));
  } finally {
    isPickingFolder = false;
    pickBtn.disabled = false;
  }
}

document.getElementById("btn-pick-folder").addEventListener("click", handlePickFolder);
document.getElementById("btn-page1-next").addEventListener("click", () => {
  renderWizardSubfolders();
  switchScreen("page2");
});

// 3. Page 2 / Page 3: Alphabetical Subfolders & Dynamic 1-9 Shortcuts
function renderWizardSubfolders() {
  const container = document.getElementById("subfolder-list-container");
  const emptyMsg = document.getElementById("subfolder-empty-msg");
  const startBtn = document.getElementById("btn-start-sorting");

  container.querySelectorAll(".subfolder-row").forEach(el => el.remove());

  const sorted = [...state.allSubfolders].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  state.allSubfolders = sorted;

  if (sorted.length === 0) {
    emptyMsg.classList.remove("hidden");
    startBtn.disabled = true;
    return;
  }

  emptyMsg.classList.add("hidden");
  let shortcutCounter = 1;

  sorted.forEach(sub => {
    const isChecked = state.checkedFolderNames.has(sub.name);
    const assignedShortcut = (isChecked && shortcutCounter <= 9) ? shortcutCounter++ : null;

    const row = document.createElement("label");
    row.className = "subfolder-row";
    row.innerHTML = `
      <input type="checkbox" ${isChecked ? "checked" : ""} />
      <span class="text-sm">${sub.name}</span>
      ${assignedShortcut ? `<span class="subfolder-shortcut-tag">${assignedShortcut}</span>` : ""}
    `;
    row.querySelector("input").addEventListener("change", (e) => {
      if (e.target.checked) state.checkedFolderNames.add(sub.name);
      else state.checkedFolderNames.delete(sub.name);
      renderWizardSubfolders();
    });
    container.appendChild(row);
  });

  startBtn.disabled = state.checkedFolderNames.size === 0;
}

document.getElementById("btn-select-all").addEventListener("click", () => {
  state.checkedFolderNames = new Set(state.allSubfolders.map(s => s.name));
  renderWizardSubfolders();
});
document.getElementById("btn-unselect-all").addEventListener("click", () => {
  state.checkedFolderNames.clear();
  renderWizardSubfolders();
});
document.getElementById("btn-page2-back").addEventListener("click", () => switchScreen("page1"));
document.getElementById("btn-start-sorting").addEventListener("click", () => {
  state.selectedCategories = state.allSubfolders
    .filter(s => state.checkedFolderNames.has(s.name))
    .map((s, idx) => ({ ...s, shortcut: idx < 9 ? idx + 1 : 0 }));
  state.currentIndex = 0;
  switchScreen("workspace");
  renderWorkspace();
  maybeStartGuideTour();
});

// Modal New Folder (used by Wizard & Workspace)
const modal = document.getElementById("modal-new-folder");
const modalInput = document.getElementById("input-new-folder");
function openNewFolderModal() {
  modalInput.value = "";
  modal.classList.remove("hidden");
  modalInput.focus();
}
document.getElementById("btn-wizard-new-folder").addEventListener("click", openNewFolderModal);
document.getElementById("btn-ws-new-folder").addEventListener("click", openNewFolderModal);
document.getElementById("btn-modal-cancel").addEventListener("click", () => modal.classList.add("hidden"));
document.getElementById("btn-modal-confirm").addEventListener("click", async () => {
  const name = modalInput.value.trim();
  if (!name) return;
  const created = await window.SortirinBridge.createSubfolder(state.rootPath, name);
  if (!state.allSubfolders.some(s => s.name.toLowerCase() === created.name.toLowerCase())) {
    state.allSubfolders.push(created);
    state.allSubfolders.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  }
  state.checkedFolderNames.add(created.name);
  modal.classList.add("hidden");

  if (state.screen === "page2") {
    renderWizardSubfolders();
  } else if (state.screen === "workspace") {
    state.selectedCategories = state.allSubfolders
      .filter(s => state.checkedFolderNames.has(s.name))
      .map((s, idx) => ({ ...s, shortcut: idx < 9 ? idx + 1 : 0 }));
    renderWorkspace();
  }
});

// 4. Workspace Rendering, Pre-fetching, Zoom/Pan & Circular Navigation
function getFilteredPhotos() {
  if (state.filterMode === "BLURRY") return state.photos.filter(p => p.isBlurry);
  if (state.filterMode === "DUPLICATE") return state.photos.filter(p => p.duplicateGroupId > 0);
  return state.photos;
}

function renderWorkspace() {
  document.getElementById("ws-folder-path").textContent = state.rootPath;

  // Folders
  const fContainer = document.getElementById("ws-folders-container");
  fContainer.className = state.viewMode === "grid" ? "ws-folders-grid" : "ws-folders-list";
  fContainer.innerHTML = "";
  state.selectedCategories.forEach(cat => {
    const count = state.movedCounts[cat.name] || 0;
    const btn = document.createElement("button");
    btn.type = "button";
    if (state.viewMode === "grid") {
      btn.className = "folder-tile";
      btn.innerHTML = `<div class="folder-icon-box"><img src="assets/icons/folder-icon.png" class="folder-icon-img" alt="" /><span class="folder-icon-count">${count}</span></div><span class="folder-tile-name">${cat.name}</span>`;
    } else {
      btn.className = "folder-row-list";
      btn.innerHTML = `<img src="assets/icons/folder-icon.png" class="inline-folder-icon" alt="" /><span class="folder-row-name">${cat.name}</span><span class="folder-row-pill">${count} Items</span>`;
    }
    btn.addEventListener("click", () => moveActivePhoto(cat));
    fContainer.appendChild(btn);
  });

  // Files (true virtual scroll across all 1..N items so scrollbar covers entire folder)
  const list = getFilteredPhotos();
  if (state.currentIndex >= list.length) state.currentIndex = 0;
  renderVirtualFileList(list, true);

  // Stats & Shortcuts
  const sortedCount = Math.max(0, state.initialTotal - state.photos.length);
  const remaining = state.photos.length;
  document.getElementById("ws-progress-text").textContent = `Sorted: ${sortedCount}/${state.initialTotal} (Remaining ${remaining})`;
  const pct = state.initialTotal > 0 ? Math.round((sortedCount / state.initialTotal) * 100) : 0;
  document.getElementById("ws-progress-fill").style.width = `${pct}%`;
  document.getElementById("ws-sidebar-footer").textContent = `${state.selectedCategories.length} Folders | ${remaining} Items`;

  const scContainer = document.getElementById("shortcut-items");
  scContainer.innerHTML = "";
  state.selectedCategories.filter(c => c.shortcut >= 1 && c.shortcut <= 9).forEach(cat => {
    const span = document.createElement("span");
    span.className = "shortcut-item";
    span.innerHTML = `<span class="kbd-dark">${cat.shortcut}</span><span>${cat.name}</span>`;
    scContainer.appendChild(span);
  });

  document.getElementById("btn-undo").disabled = state.undoCount === 0;
  document.getElementById("btn-prev-photo").disabled = list.length === 0;
  document.getElementById("btn-next-photo").disabled = list.length === 0;
  renderActivePreview(list);
}

async function renderActivePreview(list) {
  const imgEl = document.getElementById("preview-img");
  const placeholderEl = document.getElementById("preview-placeholder");
  const badgesEl = document.getElementById("preview-quality-badges");
  const metaEl = document.getElementById("ws-photo-meta");

  badgesEl.innerHTML = "";
  if (list.length === 0) {
    imgEl.classList.add("hidden");
    placeholderEl.textContent = "All photos in this filter have been sorted.";
    metaEl.textContent = "0 out of 0";
    return;
  }

  if (state.currentIndex >= list.length) state.currentIndex = 0;

  if (state.currentIndex >= list.length) state.currentIndex = list.length - 1;
  const item = list[state.currentIndex];
  const sizeMb = (item.sizeBytes / (1024 * 1024)).toFixed(1);
  metaEl.textContent = `${item.fileName} • ${sizeMb} MB • ${state.currentIndex + 1} out of ${list.length}`;

  if (item.isBlurry) {
    badgesEl.innerHTML += `<span class="q-badge q-blur">BLURRY (${Math.round(item.blurScore)})</span>`;
  }
  if (item.duplicateGroupId > 0) {
    badgesEl.innerHTML += `<span class="q-badge q-dupe">DUPLICATE #${item.duplicateGroupId}</span>`;
  }

  // Load preview via native Tauri asset protocol first (zero Rust decode/base64 overhead)
  const nativeUrl = window.SortirinBridge.getAssetUrl(item.path);
  if (nativeUrl) {
    imgEl.onerror = async () => {
      imgEl.onerror = null;
      let fallback = state.previewCache.get(item.path);
      if (!fallback) {
        fallback = await window.SortirinBridge.getPhotoPreview(item.path, 1200);
        if (fallback) cachePreviewUrl(item.path, fallback);
      }
      if (fallback) {
        imgEl.src = fallback;
        imgEl.classList.remove("hidden");
        placeholderEl.textContent = "";
      } else {
        imgEl.classList.add("hidden");
        placeholderEl.textContent = `Preview unavailable: ${item.fileName}`;
      }
    };
    imgEl.src = nativeUrl;
    imgEl.classList.remove("hidden");
    placeholderEl.textContent = "";
  } else {
    let dataUrl = state.previewCache.get(item.path);
    if (!dataUrl) {
      dataUrl = await window.SortirinBridge.getPhotoPreview(item.path, 1200);
      if (dataUrl) cachePreviewUrl(item.path, dataUrl);
    }
    if (dataUrl) {
      imgEl.src = dataUrl;
      imgEl.classList.remove("hidden");
      placeholderEl.textContent = "";
    } else {
      imgEl.classList.add("hidden");
      placeholderEl.textContent = `Preview unavailable: ${item.fileName}`;
    }
  }

  // Preload next 1 and previous 1 photos to keep WebView2 RAM low
  const preloadIndices = [
    (state.currentIndex + 1) % list.length,
    (state.currentIndex - 1 + list.length) % list.length
  ];
  preloadIndices.forEach((idx) => {
    const target = list[idx];
    if (!target) return;
    const url = window.SortirinBridge.getAssetUrl(target.path);
    if (url && !state.previewCache.has(target.path)) {
      const pre = new Image();
      pre.src = url;
      cachePreviewUrl(target.path, url);
    }
  });
}

function cachePreviewUrl(key, val) {
  if (state.previewCache.size >= 10) {
    const oldestKey = state.previewCache.keys().next().value;
    state.previewCache.delete(oldestKey);
  }
  state.previewCache.set(key, val);
}

function getVirtualGridMetrics(scrollEl) {
  const isGrid = state.viewMode === "grid";
  const innerW = Math.max(120, scrollEl.clientWidth - 6);
  const cols = isGrid ? Math.max(1, Math.floor((innerW + 8) / (64 + 8))) : 2;
  const rowHeight = isGrid ? 79 : 34; // tile/row height + gap
  return { isGrid, cols, rowHeight };
}

function renderVirtualFileList(list, scrollToActive = false) {
  const scrollEl = document.getElementById("ws-files-scroll");
  const spacerEl = document.getElementById("ws-files-spacer");
  const filesContainer = document.getElementById("ws-files-container");
  if (!scrollEl || !spacerEl || !filesContainer) return;

  const { isGrid, cols, rowHeight } = getVirtualGridMetrics(scrollEl);
  filesContainer.className = isGrid ? "ws-files-grid" : "ws-files-list";

  const totalRows = Math.ceil(list.length / cols);
  spacerEl.style.height = `${Math.max(0, totalRows * rowHeight)}px`;

  if (scrollToActive && list.length > 0) {
    const activeRow = Math.floor(state.currentIndex / cols);
    const activeTop = activeRow * rowHeight;
    const activeBottom = activeTop + rowHeight;
    const viewTop = scrollEl.scrollTop;
    const viewBottom = viewTop + scrollEl.clientHeight;
    if (activeTop < viewTop) {
      scrollEl.scrollTop = activeTop;
    } else if (activeBottom > viewBottom) {
      scrollEl.scrollTop = Math.max(0, activeBottom - scrollEl.clientHeight);
    }
  }

  const viewportH = scrollEl.clientHeight || 420;
  const firstVisibleRow = Math.floor(scrollEl.scrollTop / rowHeight);
  const visibleRowCount = Math.ceil(viewportH / rowHeight);
  const bufferRows = 6;
  const startRow = Math.max(0, firstVisibleRow - bufferRows);
  const endRow = Math.min(totalRows, firstVisibleRow + visibleRowCount + bufferRows);

  const startIdx = startRow * cols;
  const endIdx = Math.min(list.length, endRow * cols);
  const windowKey = `${state.viewMode}|${state.filterMode}|${state.sortBy}|${cols}|${list.length}|${startIdx}|${endIdx}`;

  filesContainer.style.top = `${startRow * rowHeight}px`;

  if (filesContainer.dataset.windowKey !== windowKey) {
    filesContainer.dataset.windowKey = windowKey;
    filesContainer.innerHTML = "";
    const frag = document.createDocumentFragment();
    for (let i = startIdx; i < endIdx; i++) {
      const p = list[i];
      const el = document.createElement("div");
      el.dataset.idx = String(i);
      el.className = (isGrid ? "file-tile" : "file-row-list") + (i === state.currentIndex ? " active" : "");
      el.innerHTML = isGrid
        ? `<div class="file-tile-icon"><img src="assets/icons/file-icon.svg" alt="" /></div><span class="file-tile-name">${p.fileName}</span>`
        : `<img src="assets/icons/file-icon.svg" class="inline-file-icon" alt="" /><span class="file-row-list-name">${p.fileName}</span>`;
      el.addEventListener("click", () => {
        state.currentIndex = i;
        resetZoomPan();
        updateActiveSelectionOnly(false);
      });
      frag.appendChild(el);
    }
    filesContainer.appendChild(frag);
  } else {
    filesContainer.querySelectorAll(".active").forEach(el => el.classList.remove("active"));
    const activeEl = filesContainer.querySelector(`[data-idx="${state.currentIndex}"]`);
    if (activeEl) activeEl.classList.add("active");
  }
}

document.getElementById("ws-files-scroll").addEventListener("scroll", () => {
  renderVirtualFileList(getFilteredPhotos(), false);
}, { passive: true });

function updateActiveSelectionOnly(scrollToActive = true) {
  const list = getFilteredPhotos();
  renderVirtualFileList(list, scrollToActive);
  renderActivePreview(list);
}

// Circular Back & Next!
function goPrevPhoto() {
  const list = getFilteredPhotos();
  if (list.length === 0) return;
  state.currentIndex = (state.currentIndex - 1 + list.length) % list.length;
  resetZoomPan();
  updateActiveSelectionOnly();
}
function goNextPhoto() {
  const list = getFilteredPhotos();
  if (list.length === 0) return;
  state.currentIndex = (state.currentIndex + 1) % list.length;
  resetZoomPan();
  updateActiveSelectionOnly();
}

document.getElementById("btn-prev-photo").addEventListener("click", goPrevPhoto);
document.getElementById("btn-next-photo").addEventListener("click", goNextPhoto);

// Move & Undo with Toast
let toastTimer = null;
function showToast(msg, type) {
  const toast = document.getElementById("ws-toast");
  toast.textContent = msg;
  toast.className = `ws-toast ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add("hidden"), 2400);
}

let fileOpQueue = Promise.resolve();

function moveActivePhoto(category) {
  const list = getFilteredPhotos();
  if (list.length === 0) return;

  const item = list[state.currentIndex];
  const origIndex = state.photos.findIndex(p => p.path === item.path);
  if (origIndex === -1) return;

  // 1. Update UI at that time (<1 ms)
  state.photos.splice(origIndex, 1);
  state.movedCounts[category.name] = (state.movedCounts[category.name] || 0) + 1;
  state.undoCount += 1;
  applyCurrentFitModeZoom();
  showToast(`Moved: ${item.fileName} to ${category.name}`, "moved");

  if (state.photos.length === 0) {
    openEndingScreen();
  } else {
    renderWorkspace();
  }

  // 2. Run moved file in the background sequentially
  fileOpQueue = fileOpQueue.then(async () => {
    try {
      await window.SortirinBridge.movePhoto(item.path, category.path, category.name);
    } catch (err) {
      state.photos.splice(Math.min(origIndex, state.photos.length), 0, item);
      state.movedCounts[category.name] = Math.max(0, (state.movedCounts[category.name] || 1) - 1);
      state.undoCount = Math.max(0, state.undoCount - 1);
      showToast("Failed to move photo: " + (err?.message || String(err)), "error");
      if (state.screen === "ending") switchScreen("workspace");
      renderWorkspace();
    }
  });
}

function handleUndo() {
  fileOpQueue = fileOpQueue.then(async () => {
    let undone;
    try {
      undone = await window.SortirinBridge.undoLastMove();
    } catch (err) {
      showToast("Failed to undo move: " + (err?.message || String(err)), "error");
      return;
    }
    if (!undone) return;

    state.undoCount = Math.max(0, state.undoCount - 1);
    state.movedCounts[undone.categoryName] = Math.max(0, (state.movedCounts[undone.categoryName] || 1) - 1);
    state.photos.splice(Math.min(state.currentIndex, state.photos.length), 0, {
      path: undone.sourcePath,
      fileName: undone.fileName,
      sizeBytes: 2_000_000,
      modifiedEpochMs: Date.now(),
      blurScore: -1,
      isBlurry: false,
      duplicateGroupId: 0
    });
    applyCurrentFitModeZoom();
    showToast(`Undo: ${undone.fileName} to ${undone.categoryName}`, "undo");
    renderWorkspace();
  });
}
document.getElementById("btn-undo").addEventListener("click", handleUndo);

// Zoom & Drag-to-Pan
const transformLayer = document.getElementById("preview-transform-layer");
const viewport = document.getElementById("preview-viewport");
const zoomSlider = document.getElementById("zoom-slider");

function applyZoomPan() {
  transformLayer.style.transform = `translate3d(${state.panX}px, ${state.panY}px, 0) scale(${state.zoom})`;
}
const btnFitContain = document.getElementById("btn-fit-contain");
const btnFitCover = document.getElementById("btn-fit-cover");
const previewImgEl = document.getElementById("preview-img");

function computeFillScale() {
  const vw = viewport.clientWidth;
  const vh = viewport.clientHeight;
  const nw = previewImgEl.naturalWidth;
  const nh = previewImgEl.naturalHeight;
  if (!vw || !vh || !nw || !nh) return 1;
  // In Fit mode (object-fit: contain), the rendered box has scale = min(vw/nw, vh/nh).
  // To fill the entire viewport (object-fit: cover), we zoom in by max(vw/nw, vh/nh) / min(vw/nw, vh/nh).
  const containScale = Math.min(vw / nw, vh / nh);
  const coverScale = Math.max(vw / nw, vh / nh);
  const ratio = coverScale / containScale;
  return Math.max(1, Math.min(4, ratio));
}

function applyCurrentFitModeZoom() {
  state.panX = 0;
  state.panY = 0;
  if (state.fitMode === "fill") {
    state.zoom = computeFillScale();
    if (Number(zoomSlider.max) < Math.ceil(state.zoom * 100)) {
      zoomSlider.max = String(Math.ceil(state.zoom * 100));
    }
  } else {
    state.zoom = 1;
    zoomSlider.max = "300";
  }
  zoomSlider.value = String(Math.round(state.zoom * 100));
  applyZoomPan();
}

function resetZoomPan() {
  btnFitContain.classList.toggle("active", state.fitMode === "fit");
  btnFitCover.classList.toggle("active", state.fitMode === "fill");
  applyCurrentFitModeZoom();
}

zoomSlider.addEventListener("input", () => {
  state.zoom = Number(zoomSlider.value) / 100;
  applyZoomPan();
});
document.getElementById("btn-zoom-in").addEventListener("click", () => {
  const maxZ = Math.max(3, Number(zoomSlider.max) / 100);
  state.zoom = Math.min(maxZ, state.zoom + 0.25);
  zoomSlider.value = String(Math.round(state.zoom * 100));
  applyZoomPan();
});
document.getElementById("btn-zoom-out").addEventListener("click", () => {
  state.zoom = Math.max(0.5, state.zoom - 0.25);
  zoomSlider.value = String(Math.round(state.zoom * 100));
  applyZoomPan();
});
viewport.addEventListener("dblclick", resetZoomPan);

function setFitMode(mode) {
  state.fitMode = mode;
  btnFitContain.classList.toggle("active", mode === "fit");
  btnFitCover.classList.toggle("active", mode === "fill");
  applyCurrentFitModeZoom();
}
btnFitContain.addEventListener("click", () => setFitMode("fit"));
btnFitCover.addEventListener("click", () => setFitMode("fill"));

previewImgEl.addEventListener("load", () => {
  if (state.fitMode === "fill") {
    applyCurrentFitModeZoom();
  }
});

// Trackpad pinch-to-zoom (Wheel ctrlKey + Pointer Events 2-finger pinch) & drag-to-pan
function setZoomValue(nextZoom) {
  const maxZ = Math.max(3, Number(zoomSlider.max) / 100);
  state.zoom = Math.max(0.5, Math.min(maxZ, nextZoom));
  zoomSlider.value = String(Math.round(state.zoom * 100));
  applyZoomPan();
}

// Normalize wheel deltaMode (0=px, 1=line, 2=page) + high sensitivity for Windows Precision Touchpad pinch
function normalizeWheelDelta(e) {
  let d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
  if (e.deltaMode === 1) d *= 24;
  else if (e.deltaMode === 2) d *= 300;
  return d;
}

window.addEventListener("wheel", (e) => {
  const insidePreview = viewport.contains(e.target);
  if (!e.ctrlKey && !insidePreview) return;
  e.preventDefault();
  const rawDelta = normalizeWheelDelta(e);
  if (rawDelta === 0) return;
  const sensitivity = e.ctrlKey ? 0.038 : 0.006;
  const factor = Math.exp(-rawDelta * sensitivity);
  setZoomValue(state.zoom * factor);
}, { passive: false, capture: true });

// Safari/WebKit gesture events fallback
let gestureBaseZoom = 1;
viewport.addEventListener("gesturestart", (e) => {
  e.preventDefault();
  gestureBaseZoom = state.zoom;
});
viewport.addEventListener("gesturechange", (e) => {
  e.preventDefault();
  setZoomValue(gestureBaseZoom * e.scale);
});

// Pointer Events: 2-finger touchscreen/precision-touchpad pinch + 1-finger/mouse drag-to-pan
const activePointers = new Map();
let isDragging = false, startX = 0, startY = 0;
let initialPinchDist = 0, initialPinchZoom = 1;

function getPinchDistance() {
  const pts = Array.from(activePointers.values());
  if (pts.length < 2) return 0;
  return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
}

viewport.addEventListener("pointerdown", (e) => {
  viewport.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (activePointers.size === 1) {
    isDragging = true;
    startX = e.clientX - state.panX;
    startY = e.clientY - state.panY;
  } else if (activePointers.size === 2) {
    isDragging = false;
    initialPinchDist = getPinchDistance();
    initialPinchZoom = state.zoom;
  }
});

viewport.addEventListener("pointermove", (e) => {
  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (activePointers.size >= 2) {
    const dist = getPinchDistance();
    if (initialPinchDist > 0 && dist > 0) {
      setZoomValue(initialPinchZoom * (dist / initialPinchDist));
    }
  } else if (isDragging) {
    state.panX = e.clientX - startX;
    state.panY = e.clientY - startY;
    applyZoomPan();
  }
});

function releasePointer(e) {
  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) {
    initialPinchDist = 0;
  }
  if (activePointers.size === 1) {
    const rem = Array.from(activePointers.values())[0];
    isDragging = true;
    startX = rem.x - state.panX;
    startY = rem.y - state.panY;
  } else if (activePointers.size === 0) {
    isDragging = false;
  }
}
viewport.addEventListener("pointerup", releasePointer);
viewport.addEventListener("pointercancel", releasePointer);

// Grid/List toggle, Filter, Sort, & Analyze
document.getElementById("btn-view-grid").addEventListener("click", () => {
  state.viewMode = "grid";
  document.getElementById("btn-view-grid").classList.add("active");
  document.getElementById("btn-view-list").classList.remove("active");
  renderWorkspace();
});
document.getElementById("btn-view-list").addEventListener("click", () => {
  state.viewMode = "list";
  document.getElementById("btn-view-list").classList.add("active");
  document.getElementById("btn-view-grid").classList.remove("active");
  renderWorkspace();
});
document.getElementById("sort-select").addEventListener("change", async (e) => {
  state.sortBy = e.target.value;
  if (state.rootPath) {
    const scan = await window.SortirinBridge.scanDirectory(state.rootPath, state.sortBy);
    state.photos = scan.photos;
    state.currentIndex = 0;
    renderWorkspace();
  }
});
document.querySelectorAll(".mini-filter").forEach(btn => {
  btn.addEventListener("click", () => {
    state.filterMode = btn.dataset.filter;
    state.currentIndex = 0;
    document.querySelectorAll(".mini-filter").forEach(b => b.classList.toggle("active", b === btn));
    renderWorkspace();
  });
});
const processingModal = document.getElementById("modal-processing");
const processingTitle = document.getElementById("processing-title");
const processingSubtitle = document.getElementById("processing-subtitle");
const processingStripeBar = document.getElementById("processing-stripe-bar");
const processingCounter = document.getElementById("processing-counter");

function showProcessingModal(title, subtitle, processed = 0, total = 0) {
  processingTitle.textContent = title;
  processingSubtitle.textContent = subtitle;
  const pct = total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 25;
  processingStripeBar.style.width = `${pct}%`;
  processingCounter.textContent = total > 0
    ? `${processed.toLocaleString()} / ${total.toLocaleString()} (${pct}%)`
    : "Working...";
  processingModal.classList.remove("hidden");
}

function hideProcessingModal() {
  processingModal.classList.add("hidden");
}

const confirmAnalyzeModal = document.getElementById("modal-confirm-analyze");
let analyzeStart = 0, analyzeTick = null, analyzeProcessed = 0, analyzeTotal = 0, analyzeFile = "";
function fmtTime(sec) {
  sec = Math.max(0, Math.round(sec));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}
function renderProcessingDetail() {
  const elapsed = (performance.now() - analyzeStart) / 1000;
  const eta = (analyzeProcessed >= 10 && elapsed > 1.5)
    ? fmtTime((elapsed / analyzeProcessed) * (analyzeTotal - analyzeProcessed))
    : "calculating...";
  document.getElementById("processing-time").textContent = `Elapsed ${fmtTime(elapsed)} • ETA ${eta}`;
  document.getElementById("processing-file").textContent = analyzeFile ? `Analyzing: ${analyzeFile}` : "Preparing...";
}

const ANALYZE_PPS_KEY = "sortirin_analyze_pps";
function estimateAnalysisResources(photoList) {
  const count = photoList.length;
  const totalBytes = photoList.reduce((acc, p) => acc + (p.sizeBytes || 3_000_000), 0);
  const totalMb = totalBytes / (1024 * 1024);
  // ~18-25 photos/sec with DCT downsampling, scaled by file weight
  // const estSeconds = Math.max(2, Math.round(count / 18 + totalMb / 450));
  let pps = 0;
  try { pps = Number(localStorage.getItem(ANALYZE_PPS_KEY)) || 0; } catch (_) {}
  const estSeconds = pps > 0
    ? Math.max(2, Math.round(count / pps))
    : Math.max(2, Math.round(count / 18 + totalMb / 450));
  let timeLabel;
  if (estSeconds < 60) {
    timeLabel = `~${estSeconds} seconds`;
  } else {
    const mins = Math.max(1, Math.round(estSeconds / 60));
    timeLabel = mins === 1 ? "~1 minute" : `~${mins}–${mins + 1} minutes`;
  }

  let ramLabel = "Low (~120–220 MB)";
  let warningText = "Tip: You can sort photos immediately without running analysis, or run it now to filter blurry and duplicate shots.";
  if (count >= 800 || totalMb >= 3000) {
    ramLabel = "High (~350–700 MB peak)";
    warningText = `Warning: Your folder has ${count.toLocaleString()} photos (${(totalMb / 1024).toFixed(1)} GB). Analysis will use extra CPU and RAM for ${timeLabel}. Close heavy apps if your laptop has limited memory.`;
  } else if (count >= 250 || totalMb >= 1000) {
    ramLabel = "Moderate (~200–400 MB)";
    warningText = `Note: Scanning ${count.toLocaleString()} photos will temporarily increase CPU and RAM usage for ${timeLabel}.`;
  }
  return { count, timeLabel, ramLabel, warningText };
}

document.getElementById("btn-analyze").addEventListener("click", () => {
  if (state.photos.length === 0) return;
  const est = estimateAnalysisResources(state.photos);
  document.getElementById("analyze-est-count").textContent = `${est.count.toLocaleString()} photos`;
  document.getElementById("analyze-est-time").textContent = est.timeLabel;
  document.getElementById("analyze-est-ram").textContent = est.ramLabel;
  document.getElementById("analyze-ram-warning").textContent = est.warningText;
  confirmAnalyzeModal.classList.remove("hidden");
});

document.getElementById("btn-analyze-cancel").addEventListener("click", () => {
  confirmAnalyzeModal.classList.add("hidden");
});

document.getElementById("btn-analyze-proceed").addEventListener("click", async () => {
  confirmAnalyzeModal.classList.add("hidden");
  const btn = document.getElementById("btn-analyze");
  const total = state.photos.length;
  btn.textContent = "Analyzing...";
  isAnalyzingNow = true;
  btn.disabled = true;
  showProcessingModal(
    "Processing Photos...",
    "Detecting blurry shots and duplicate groups across your folder.",
    0,
    total
  );

  analyzeStart = performance.now();
  analyzeProcessed = 0;
  analyzeTotal = total;
  analyzeFile = "";
  renderProcessingDetail();

  analyzeTick = setInterval(renderProcessingDetail, 250);

  let unlisten = () => {};
  try {
    unlisten = await window.SortirinBridge.onAnalyzeProgress(({ processed, total: t, currentFile }) => {
      analyzeProcessed = processed; analyzeTotal = t;
      if (currentFile) analyzeFile = currentFile;
      showProcessingModal(
        "Processing Photos...",
        "Detecting blurry shots and duplicate groups across your folder.",
        processed,
        t
      );
    });
    state.photos = await window.SortirinBridge.analyzePhotos(state.photos, 120.0);
  } catch (err) {
    showToast("Analysis failed: " + (err?.message || String(err)), "error");
  } finally {
    clearInterval(analyzeTick);
    const secs = (performance.now() - analyzeStart) / 1000;
    if (total >= 20 && secs > 0.5)
      {
        try {
          localStorage.setItem(ANALYZE_PPS_KEY, String(total / secs));
        }
        catch (_) {}
      }
    isAnalyzingNow = false;
    if (typeof unlisten === "function") unlisten();
    hideProcessingModal();
    btn.textContent = "Analyze";
    btn.disabled = false;
  }
  renderWorkspace();
});

// Resizable & Collapsible Sidebar
const wsSidebar = document.getElementById("ws-sidebar");
const wsResizer = document.getElementById("ws-resizer");
const btnToggleSidebar = document.getElementById("btn-toggle-sidebar");
const toggleIcon = document.getElementById("sidebar-toggle-icon");
const toggleLabel = document.getElementById("sidebar-toggle-label");

btnToggleSidebar.addEventListener("click", () => {
  const collapsed = wsSidebar.classList.toggle("collapsed");
  wsResizer.classList.toggle("hidden", collapsed);
  toggleIcon.textContent = collapsed ? "▶" : "◀";
  toggleLabel.textContent = collapsed ? "Show Panel" : "Hide Panel";
});

let isResizingSidebar = false;
wsResizer.addEventListener("mousedown", (e) => {
  e.preventDefault();
  isResizingSidebar = true;
  wsResizer.classList.add("dragging");
  document.body.style.cursor = "col-resize";
});
window.addEventListener("mousemove", (e) => {
  if (!isResizingSidebar) return;
  const minW = 305;
  const maxW = Math.max(minW, Math.min(560, window.innerWidth - 420));
  const nextW = Math.max(minW, Math.min(maxW, e.clientX));
  wsSidebar.style.width = `${nextW}px`;
});
window.addEventListener("mouseup", () => {
  if (!isResizingSidebar) return;
  isResizingSidebar = false;
  wsResizer.classList.remove("dragging");
  document.body.style.cursor = "";
  renderVirtualFileList(getFilteredPhotos(), false);
});
document.getElementById("btn-ws-change-folder").addEventListener("click", () => switchScreen("page1"));

// Block browser inspect, view-source, and save shortcuts in production
const isDevBuild = ["localhost", "127.0.0.1"].includes(window.location.hostname) && window.location.port !== "";

document.addEventListener("keydown", (e) => {
  if (isDevBuild) return; // Allow F5, Ctrl+R, and F12 during npm run dev!
  const key = e.key.toLowerCase();
  if (
    e.key === "F5" ||
    e.key === "F12" ||
    ((e.ctrlKey || e.metaKey) && e.shiftKey && ["i", "j", "c", "r"].includes(key)) ||
    ((e.ctrlKey || e.metaKey) && ["r", "u", "s", "p"].includes(key))
  ) {
    e.preventDefault();
    e.stopPropagation();
  }
}, true);

window.addEventListener("beforeunload", (e) => {
  if (state.screen === "workspace" && state.photos.length > 0) {
    e.preventDefault();
    e.returnValue = "";
  }
});

// Global Keyboard Shortcuts in Workspace
document.addEventListener("keydown", (e) => {
  if (state.screen !== "workspace" || !modal.classList.contains("hidden")) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    handleUndo();
  } else if (e.key === "ArrowLeft") {
    goPrevPhoto();
  } else if (e.key === "ArrowRight") {
    goNextPhoto();
  } else if (/^[1-9]$/.test(e.key)) {
    e.preventDefault();
    const cat = state.selectedCategories.find(c => c.shortcut === Number(e.key));
    if (cat) moveActivePhoto(cat);
  }
});

// Ending Screen Logic
function openEndingScreen() {
  const sortedCount = Math.max(0, state.initialTotal - state.photos.length);
  const remainingCount = state.photos.length;
  document.getElementById("ending-sorted-count").textContent = sortedCount.toLocaleString();
  document.getElementById("ending-remaining-count").textContent = remainingCount.toLocaleString();

  const breakdown = document.getElementById("ending-folder-breakdown");
  breakdown.innerHTML = "";
  const entries = state.selectedCategories.map(c => ({
    name: c.name,
    count: state.movedCounts[c.name] || 0
  }));

  if (entries.length === 0) {
    breakdown.innerHTML = '<div class="ending-folder-row"><span>No folders selected</span></div>';
  } else {
    entries.forEach(item => {
      const row = document.createElement("div");
      row.className = "ending-folder-row";
      row.innerHTML = `<span>${item.name}</span><span class="ending-folder-badge">${item.count} photos</span>`;
      breakdown.appendChild(row);
    });
  }
  switchScreen("ending");
}

document.getElementById("btn-finish-sorting").addEventListener("click", openEndingScreen);
document.getElementById("btn-ending-resume").addEventListener("click", () => {
  switchScreen("workspace");
  renderWorkspace();
});
document.getElementById("btn-ending-new-folder").addEventListener("click", () => switchScreen("page1"));
document.getElementById("btn-ending-exit").addEventListener("click", () => {
  window.SortirinBridge.exitApp();
});

// Disable default browser right-click menu (keep copy/paste in text inputs)
document.addEventListener("contextmenu", (e) => {
  if (e.target.tagName !== "INPUT" && e.target.tagName !== "TEXTAREA") {
    e.preventDefault();
  }
});

// Interactive Spotlight Onboarding Guide
const GUIDE_STORAGE_KEY = "sortirin_hide_workspace_guide_v1";
const guideOverlay = document.getElementById("guide-overlay");
const guideTooltip = document.getElementById("guide-tooltip");
let guideStepIndex = 0;

const guideOutlines = document.getElementById("guide-outlines");
function addOutline(rect, pad = 6) {
  const top = Math.max(0, rect.top - pad);
  const left = Math.max(0, rect.left - pad);
  const width = Math.min(window.innerWidth - left, rect.width + pad * 2);
  const height = Math.min(window.innerHeight - top, rect.height + pad * 2);
  const el = document.createElement("div");
  el.className = "guide-outline";
  el.style.cssText = `top:${top}px;left:${left}px;width:${width}px;height:${height}px`;
  guideOutlines.appendChild(el);
  return { top, left, width, height };
}

const guideSteps = [
  {
    selector: "#ws-sidebar",
    title: "1. Folder & Photo Sidebar",
    body: "View your destination folders (with live moved counts) and scroll through all photos in your folder. Drag the divider edge to resize, or click Hide Panel for a wider view."
  },
  {
    selector: ".ws-tools-row",
    title: "2. Filter & Smart Analyze",
    body: "Click Analyze to detect blurry shots and duplicate groups (with a time & RAM estimate first), then filter between All, Blurry, or Duplicates."
  },
  {
    selector: "#preview-viewport",
    title: "3. Fast Photo Preview Stage",
    body: "Every photo opens fit-to-screen. Switch Fit / Fill next to the zoom slider, pinch or use the slider to zoom, drag to pan, and double-click to reset."
  },
  {
    selector: ".shortcut-strip",
    extra: "#ws-folders-container",
    title: "4. Instant 1–9 Keyboard Sorting & Undo",
    body: "Press keys 1 through 9, or click any folder tile in the folder panel, to move the current photo and jump to the next one. Made a mistake? Press Ctrl + Z to undo."
  },
  {
    selector: ".ws-bottom-nav",
    title: "5. Circular Back & Next Navigation",
    body: "Use < Back and Next > (or Left/Right arrow keys) to skip photos. Pressing < Back on the first photo jumps straight to the last photo."
  },
  {
    selector: "#btn-finish-sorting",
    title: "6. Progress & Finish Session",
    body: "Track how many photos you have sorted in the top bar, and click Finish anytime to see your session summary or exit Sortirin."
  }
];

const guideDim = document.getElementById("guide-dim");

function placeSpotlight(el, rect) {
  const pad = 6;
  const top = Math.max(4, rect.top - pad);
  const left = Math.max(4, rect.left - pad);
  const width = Math.min(window.innerWidth - left - 4, rect.width + pad * 2);
  const height = Math.min(window.innerHeight - top - 4, rect.height + pad * 2);
  el.style.top = `${top}px`; el.style.left = `${left}px`;
  el.style.width = `${width}px`; el.style.height = `${height}px`;
  return { top, left, width, height };
}

function positionGuideStep(idx) {
  const step = guideSteps[idx];
  const target = document.querySelector(step.selector);
  document.getElementById("guide-step-badge").textContent = `Step ${idx + 1} of ${guideSteps.length}`;
  document.getElementById("guide-title").textContent = step.title;
  document.getElementById("guide-body").textContent = step.body;
  document.getElementById("btn-guide-prev").disabled = idx === 0;
  document.getElementById("btn-guide-next").textContent = idx === guideSteps.length - 1 ? "Done" : "Next >";
  guideOutlines.innerHTML = "";

  if (!target || target.offsetParent === null) {
    guideDim.style.clipPath = "none";
    guideTooltip.style.top = "calc(50% - 110px)";
    guideTooltip.style.left = "calc(50% - 170px)";
    return;
  }

  const rect = target.getBoundingClientRect();
  const pad = step.selector === "#ws-sidebar" ? 0 : 6;
  const holes = [addOutline(rect, pad)];

  const extraEl = step.extra ? document.querySelector(step.extra) : null;
  if (extraEl && extraEl.offsetParent !== null) {
    holes.push(addOutline(extraEl.getBoundingClientRect()));
  }

  let d = `M0 0H${window.innerWidth}V${window.innerHeight}H0Z`;
  holes.forEach(h => {
    const r = Math.min(10, h.width / 2, h.height / 2);
    d += `M${h.left + r} ${h.top}` +
         `H${h.left + h.width - r}` +
         `A${r} ${r} 0 0 1 ${h.left + h.width} ${h.top + r}` +
         `V${h.top + h.height - r}` +
         `A${r} ${r} 0 0 1 ${h.left + h.width - r} ${h.top + h.height}` +
         `H${h.left + r}` +
         `A${r} ${r} 0 0 1 ${h.left} ${h.top + h.height - r}` +
         `V${h.top + r}` +
         `A${r} ${r} 0 0 1 ${h.left + r} ${h.top}Z`;
  });
  guideDim.style.clipPath = `path(evenodd, "${d}")`;

  const tipW = 340;
  const tipH = 215;
  let tLeft = rect.right + 16;
  let tTop = rect.top;

  if (tLeft + tipW > window.innerWidth - 16) {
    tLeft = Math.max(16, rect.left - tipW - 16);
  }
  if (rect.width > window.innerWidth * 0.55) {
    tLeft = Math.max(16, Math.min(window.innerWidth - tipW - 16, rect.left + 20));
    tTop = rect.top > window.innerHeight * 0.5 ? Math.max(16, rect.top - tipH - 16) : Math.min(window.innerHeight - tipH - 16, rect.bottom + 14);
  } else {
    tTop = Math.max(16, Math.min(window.innerHeight - tipH - 16, rect.top));
  }

  guideTooltip.style.left = `${tLeft}px`;
  guideTooltip.style.top = `${tTop}px`;
}

function startGuideTour() {
  if (wsSidebar.classList.contains("collapsed")) {
    wsSidebar.classList.remove("collapsed");
    wsResizer.classList.remove("hidden");
    toggleIcon.textContent = "◀";
    toggleLabel.textContent = "Hide Panel";
  }
  guideStepIndex = 0;
  document.getElementById("chk-guide-dont-show").checked = localStorage.getItem(GUIDE_STORAGE_KEY) === "1";
  guideOverlay.classList.remove("hidden");
  positionGuideStep(0);
}

function closeGuideTour() {
  guideOutlines.innerHTML = "";
  if (document.getElementById("chk-guide-dont-show").checked) {
    localStorage.setItem(GUIDE_STORAGE_KEY, "1");
  } else {
    localStorage.removeItem(GUIDE_STORAGE_KEY);
  }
  guideOverlay.classList.add("hidden");
}

function maybeStartGuideTour() {
  if (localStorage.getItem(GUIDE_STORAGE_KEY) !== "1") {
    setTimeout(startGuideTour, 260);
  }
}

document.getElementById("btn-guide-skip").addEventListener("click", closeGuideTour);
document.getElementById("btn-guide-prev").addEventListener("click", () => {
  if (guideStepIndex > 0) {
    guideStepIndex -= 1;
    positionGuideStep(guideStepIndex);
  }
});
document.getElementById("btn-guide-next").addEventListener("click", () => {
  if (guideStepIndex < guideSteps.length - 1) {
    guideStepIndex += 1;
    positionGuideStep(guideStepIndex);
  } else {
    closeGuideTour();
  }
});
window.addEventListener("resize", () => {
  if (!guideOverlay.classList.contains("hidden")) {
    positionGuideStep(guideStepIndex);
  }
});

// Window Close Protection
const confirmCloseModal = document.getElementById("modal-confirm-close");
const closeConfirmDesc = document.getElementById("close-confirm-desc");

window.SortirinBridge.onWindowCloseRequest(() => {
  const btnCloseFinish = document.getElementById("btn-close-finish");
  if (state.screen === "workspace" || isAnalyzingNow) {
    if (isAnalyzingNow) {
      closeConfirmDesc.innerHTML =
        "Are you sure you want to close Sortirin before photo analysis finishes?<br><br>" +
        "<strong>Important:</strong> Analysis progress is <strong>not saved</strong>—closing now will cancel the scan and restart from the beginning next time.";
      if (btnCloseFinish) btnCloseFinish.classList.add("hidden");
    } else {
      if (btnCloseFinish) btnCloseFinish.classList.remove("hidden");
      if (state.undoCount > 0) {
        const totalMoved = Object.values(state.movedCounts).reduce((a, b) => a + b, 0);
        closeConfirmDesc.textContent = `You have moved ${totalMoved} photos (already saved in their destination folders), and ${state.undoCount} Undo step(s) will be cleared if you close now.`;
      } else {
        closeConfirmDesc.textContent = "Are you sure you want to close Sortirin? Your moved photos are safely saved in their folders.";
      }
    }
    confirmCloseModal.classList.remove("hidden");
  } else {
    window.SortirinBridge.exitApp();
  }
});

document.getElementById("btn-close-cancel").addEventListener("click", () => {
  confirmCloseModal.classList.add("hidden");
});
document.getElementById("btn-close-finish").addEventListener("click", () => {
  confirmCloseModal.classList.add("hidden");
  openEndingScreen();
});
document.getElementById("btn-close-confirm").addEventListener("click", () => {
  window.SortirinBridge.exitApp();
});

// App Info / About / Updates / Feedback Modal & Auto Update Checker
const CURRENT_APP_VERSION = "1.0.0";
const UPDATE_MANIFEST_URL = "https://raw.githubusercontent.com/americano-kr/Sortirin/main/version.json";
const RELEASES_FALLBACK_URL = "https://github.com/americano-kr/Sortirin/releases/latest";
const SKIP_UPDATE_KEY = "sortirin_skip_update_version";
let latestUpdateInfo = null;

// Compares semantic versions like "1.1.0" > "1.0.0" safely without string bugs ("1.10.0" > "1.2.0")
function isNewerVersion(remote, local) {
  const r = String(remote).replace(/^v/i, "").split(".").map(Number);
  const l = String(local).replace(/^v/i, "").split(".").map(Number);
  for (let i = 0; i < Math.max(r.length, l.length); i++) {
    if ((r[i] || 0) > (l[i] || 0)) return true;
    if ((r[i] || 0) < (l[i] || 0)) return false;
  }
  return false;
}

function openExternalLink(url) {
  if (window.__TAURI__ && window.__TAURI__.core) {
    window.__TAURI__.core.invoke("open_external_url", { url }).catch(() => window.open(url, "_blank"));
  } else {
    window.open(url, "_blank");
  }
}

function clearUpdateAvailableUI() {
  latestUpdateInfo = null;
  document.getElementById("btn-open-info")?.classList.remove("btn-info-has-update");
  document.getElementById("info-update-dot")?.classList.add("hidden");
  document.getElementById("update-pill")?.classList.add("hidden");
  document.getElementById("update-btn-badge")?.classList.add("hidden");
  document.getElementById("update-release-notes-box")?.classList.add("hidden");
}

function applyUpdateAvailableUI(info, { fromStartup = false, forcePopup = false } = {}) {
  latestUpdateInfo = info;

  // 1. Highlight topbar "i" button, show dot badge, and reveal app-bar pill
  const infoBtn = document.getElementById("btn-open-info");
  const infoDot = document.getElementById("info-update-dot");
  const topPill = document.getElementById("update-pill");
  const btnBadge = document.getElementById("update-btn-badge");
  const statusEl = document.getElementById("info-update-status");

  if (infoBtn) infoBtn.classList.add("btn-info-has-update");
  if (infoDot) infoDot.classList.remove("hidden");
  if (topPill) {
    topPill.textContent = `Update v${info.version}`;
    topPill.classList.remove("hidden");
  }
  if (btnBadge) {
    btnBadge.textContent = `v${info.version}`;
    btnBadge.classList.remove("hidden");
  }
  if (statusEl) {
    statusEl.textContent = `Update available (v${info.version})`;
    statusEl.style.color = "#ff541c";
  }

  // 2. Populate release description card inside Info -> About & Updates tab
  const notesBox = document.getElementById("update-release-notes-box");
  if (notesBox) {
    document.getElementById("update-release-title").textContent = info.title || `Sortirin v${info.version} is Available`;
    document.getElementById("update-release-tag").textContent = `v${info.version}`;
    document.getElementById("update-release-notes").textContent = info.notes || "A new version of Sortirin is ready to download.";
    notesBox.classList.remove("hidden");
  }

  // 3. Pop out on startup/landing page unless the user opted out for this specific version
  if (fromStartup) {
    const skippedVersion = localStorage.getItem(SKIP_UPDATE_KEY);
    if (!forcePopup && skippedVersion === String(info.version)) return;
  
    document.getElementById("update-popup-title").textContent = info.title || `Sortirin v${info.version} is Available`;
    document.getElementById("update-popup-notes").textContent = info.notes || "A new version of Sortirin is ready to download.";
    document.getElementById("chk-skip-update-popup").checked = false;
    document.getElementById("modal-update-available").classList.remove("hidden");
  }
}

async function checkForAppUpdates({ fromStartup = false, simulate = false } = {}) {
  const statusEl = document.getElementById("info-update-status");
  if (!fromStartup && statusEl) {
    statusEl.textContent = "Checking for updates...";
    statusEl.style.color = "";
  }

  try {
    const data = simulate
      ? {
          version: "1.1.0",
          title: "Sortirin v1.1.0 is Available!",
          notes: "• Faster rapid-fire shortcut sorting\n• Frosted glass app icon\n• Startup update notifications & release highlights",
          downloadUrl: RELEASES_FALLBACK_URL
        }
      : await fetch(`${UPDATE_MANIFEST_URL}?t=${Date.now()}`, { cache: "no-store" }).then(r => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        });

    if (data && isNewerVersion(data.version, CURRENT_APP_VERSION)) {
      applyUpdateAvailableUI(data, { fromStartup, forcePopup: simulate });
      return true;
    } else {
      clearUpdateAvailableUI();
      if (!fromStartup && statusEl) {
        statusEl.textContent = `You are on the latest version (v${CURRENT_APP_VERSION})`;
        statusEl.style.color = "#047857";
      }
    }
    return false;
  } catch (_) {
    if (!fromStartup && statusEl) {
      statusEl.textContent = `Up to date (v${CURRENT_APP_VERSION}) — offline or no newer release`;
      statusEl.style.color = "";
    }
    return false;
  }
}

const infoModal = document.getElementById("modal-app-info");
function openInfoOverviewTab() {
  document.querySelectorAll(".info-tab").forEach(t => t.classList.toggle("active", t.dataset.infoTab === "overview"));
  ["overview", "license", "deps", "feedback"].forEach(name => {
    document.getElementById(`info-pane-${name}`).classList.toggle("hidden", name !== "overview");
  });
  infoModal.classList.remove("hidden");
}

document.getElementById("btn-open-info").addEventListener("click", () => {
  infoModal.classList.remove("hidden");
});
document.getElementById("update-pill").addEventListener("click", openInfoOverviewTab);
document.getElementById("btn-info-close").addEventListener("click", () => {
  infoModal.classList.add("hidden");
});
document.getElementById("btn-open-guide").addEventListener("click", () => {
  infoModal.classList.add("hidden");
  startGuideTour();
});

document.querySelectorAll(".info-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".info-tab").forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    const target = tab.dataset.infoTab;
    ["overview", "license", "deps", "feedback"].forEach(name => {
      document.getElementById(`info-pane-${name}`).classList.toggle("hidden", name !== target);
    });
  });
});

document.getElementById("btn-info-check-update").addEventListener("click", () => {
  checkForAppUpdates({ fromStartup: false });
});

document.getElementById("btn-info-download-update").addEventListener("click", () => {
  openExternalLink(latestUpdateInfo?.downloadUrl || RELEASES_FALLBACK_URL);
});

// Startup Update Modal Buttons
const updatePopupModal = document.getElementById("modal-update-available");
updatePopupModal.addEventListener("click", (e) => {
  e.stopPropagation(); // Prevents clicks on the popup from triggering the landing screen behind it
});

document.getElementById("btn-update-later").addEventListener("click", (e) => {
  e.stopPropagation();
  if (document.getElementById("chk-skip-update-popup").checked && latestUpdateInfo) {
    localStorage.setItem(SKIP_UPDATE_KEY, String(latestUpdateInfo.version));
  }
  updatePopupModal.classList.add("hidden");
});

document.getElementById("btn-update-now").addEventListener("click", (e) => {
  e.stopPropagation();
  if (document.getElementById("chk-skip-update-popup").checked && latestUpdateInfo) {
    localStorage.setItem(SKIP_UPDATE_KEY, String(latestUpdateInfo.version));
  }
  updatePopupModal.classList.add("hidden");
  openExternalLink(latestUpdateInfo?.downloadUrl || RELEASES_FALLBACK_URL);
});

// Capture runtime errors & unhandled rejections for crash diagnostics
const runtimeErrorLog = [];
window.addEventListener("error", (e) => {
  runtimeErrorLog.push(`[${new Date().toISOString()}] ERROR: ${e.message} (${e.filename}:${e.lineno})`);
  if (runtimeErrorLog.length > 20) runtimeErrorLog.shift();
});
window.addEventListener("unhandledrejection", (e) => {
  runtimeErrorLog.push(`[${new Date().toISOString()}] PROMISE: ${e.reason?.message || String(e.reason)}`);
  if (runtimeErrorLog.length > 20) runtimeErrorLog.shift();
});

function buildDiagnosticReport() {
  const sorted = Math.max(0, state.initialTotal - state.photos.length);
  const errorsText = runtimeErrorLog.length > 0
    ? runtimeErrorLog.join("\n")
    : "No runtime errors or crashes recorded in this session.";
  return [
    "=== Sortirin. Diagnostic Report ===",
    `App Version: v1.0.0`,
    `Platform: ${navigator.platform} | Screen: ${window.innerWidth}x${window.innerHeight}`,
    `Session: Sorted ${sorted}/${state.initialTotal} | Remaining: ${state.photos.length} | Folders: ${state.selectedCategories.length}`,
    `Sort/Filter/View: ${state.sortBy} | ${state.filterMode} | ${state.viewMode} | ${state.fitMode}`,
    `Recent Logs:\n${errorsText}`
  ].join("\n");
}

document.getElementById("btn-copy-diag").addEventListener("click", async () => {
  const report = buildDiagnosticReport();
  try {
    await navigator.clipboard.writeText(report);
    showToast("Crash & system log copied to clipboard", "moved");
  } catch {
    showToast("Failed to copy diagnostics", "error");
  }
});

  document.getElementById("btn-send-feedback").addEventListener("click", async () => {
    const report = buildDiagnosticReport();

  // Backup copy to clipboard as well
  try {
    await navigator.clipboard.writeText(report);
  } catch {}

  // Paste your pre-filled Google Form URL here:
  const formUrl =
    "https://docs.google.com/forms/d/e/1FAIpQLSd9fgzYVqdIOuHS9H1i5enueQnQO81y3fZi8EqJqQg9fDhc-w/viewform?usp=pp_url&entry.888930126=" +
    encodeURIComponent(report);

  try {
    if (window.__TAURI__ && window.__TAURI__.core) {
      await window.__TAURI__.core.invoke("open_external_url", { url: formUrl });
    } else {
      window.open(formUrl, "_blank");
    }
    infoModal.classList.add("hidden");
    showToast("Opening Google Form (diagnostics copied)!", "moved");
  } catch {
    showToast("Diagnostics copied to clipboard!", "undo");
  }
});

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => checkForAppUpdates({ fromStartup: true }));
} else {
  checkForAppUpdates({ fromStartup: true });
}