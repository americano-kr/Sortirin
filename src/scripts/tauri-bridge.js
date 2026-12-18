/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) 2026 Evan — Original Author of Sortirin.
 * Modified versions must retain this notice and clearly state changes from the original work.
 */
(() => {
  const hasTauriRuntime = Boolean(window.__TAURI__ && window.__TAURI__.core);

  const mockState = {
    rootPath: "C:\\Users\\Project\\PICO\\Foto Volunteers 2026",
    subfolders: [
      { name: "Hospitality", path: "Hospitality" },
      { name: "KUI PENS", path: "KUI PENS" },
      { name: "Medinfo", path: "Medinfo" },
      { name: "Workshop", path: "Workshop" }
    ],
    photos: Array.from({ length: 12 }, (_, i) => ({
      path: `MRF0260${i + 2}.JPG`,
      fileName: `MRF0260${i + 2}.JPG`,
      sizeBytes: (2_100_000 + i * 350_000),
      modifiedEpochMs: Date.now() - i * 60_000,
      blurScore: i === 3 ? 45.0 : 210.0,
      isBlurry: i === 3,
      duplicateGroupId: (i === 1 || i === 2) ? 1 : 0
    })),
    undoStack: []
  };

  window.SortirinBridge = {
    isDesktop: hasTauriRuntime,

    async pickFolder() {
      if (hasTauriRuntime) {
        return await window.__TAURI__.core.invoke("pick_folder");
      }
      return mockState.rootPath;
    },

    async scanDirectory(rootPath, sortBy = "newest") {
      if (hasTauriRuntime) {
        return await window.__TAURI__.core.invoke("scan_directory", { rootPath, sortBy });
      }
      return {
        rootPath,
        canRead: true,
        canWrite: true,
        photos: [...mockState.photos],
        subfolders: [...mockState.subfolders].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
      };
    },

    async createSubfolder(rootPath, folderName) {
      if (hasTauriRuntime) {
        return await window.__TAURI__.core.invoke("create_subfolder", { rootPath, folderName });
      }
      const created = { name: folderName.trim(), path: folderName.trim() };
      mockState.subfolders.push(created);
      return created;
    },

    getAssetUrl(path) {
      if (hasTauriRuntime && typeof window.__TAURI__.core.convertFileSrc === "function") {
        return window.__TAURI__.core.convertFileSrc(path);
      }
      return null;
    },

    async getPhotoPreview(path, maxDim = 1200) {
      if (hasTauriRuntime) {
        return await window.__TAURI__.core.invoke("get_photo_preview", { path, maxDim });
      }
      return null;
    },

    async onWindowCloseRequest(callback) {
      if (hasTauriRuntime && window.__TAURI__.event) {
        return await window.__TAURI__.event.listen("request-window-close", () => callback());
      }
      return () => {};
    },

    async onAnalyzeProgress(callback) {
      if (hasTauriRuntime && window.__TAURI__.event) {
        return await window.__TAURI__.event.listen("analyze-progress", (e) => callback(e.payload));
      }
      return () => {};
    },

    async analyzePhotos(photos, blurThreshold = 120.0) {
      if (hasTauriRuntime) {
        return await window.__TAURI__.core.invoke("analyze_photos", { photos, blurThreshold });
      }
      return photos;
    },

    async movePhoto(sourcePath, destFolder, categoryName) {
      if (hasTauriRuntime) {
        return await window.__TAURI__.core.invoke("move_photo", { sourcePath, destFolder, categoryName });
      }
      const action = { sourcePath, destinationPath: `${destFolder}/${sourcePath}`, categoryName, fileName: sourcePath };
      mockState.undoStack.push(action);
      return action;
    },

    async exitApp() {
      if (hasTauriRuntime) {
        try {
          await window.__TAURI__.core.invoke("exit_app");
          return;
        } catch (e) {
          if (window.__TAURI__.window && typeof window.__TAURI__.window.getCurrentWindow === "function") {
            await window.__TAURI__.window.getCurrentWindow().close();
            return;
          }
        }
      }
      window.close();
    },

    async undoLastMove() {
      if (hasTauriRuntime) {
        return await window.__TAURI__.core.invoke("undo_last_move");
      }
      return mockState.undoStack.pop() || null;
    }
  };
})();
