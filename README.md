# Sortirin.
**Sort your photos at your fingertips.**


**sor·tir·in** `/sɔːrˈtɪr.ɪn/` • *v.* & *n.* *(Indonesian, colloquial: **sortir** "to sort" + **-in** "to do for you")*

> **1.** *v.* To quickly sort, filter, and organize items into their proper place.  
> **2.** *n.* A lightweight, offline Windows desktop application built with **Tauri v2 (Rust + HTML/CSS/JS)** for sorting large photo folders at your fingertips—using single-key shortcuts (`1`–`9`), instant Undo, and local blur/duplicate detection.

## Features

- **Instant Keyboard Sorting:** Assign folders to keys `1` through `9` and sort hundreds of photos rapidly with zero lag and full `Ctrl + Z` Undo support.
- **Smart Blur & Duplicate Filter:** Scan folders locally (100% offline, zero cloud uploads) to isolate blurry shots or duplicate bursts before sorting.
- **Smooth Photo Inspection:** Full-resolution preview with sticky `Fit` / `Fill` toggle, zoom slider, trackpad pinch-to-zoom, and drag-to-pan.
- **Clean Workspace:** Resizable & collapsible file panel (`Grid` and `List` views), natural sorting, live progress tracking, and a session summary report.

## Download & Installation

1. Go to the [Latest Release](https://www.google.com/search?q=https%3A%2F%2Fgithub.com%2Famericano-kr%2FSortirin%2Freleases%2Flatest) page.
2. Download `Sortirin._1.0.0_x64-setup.exe`.
3. Run the installer and launch **Sortirin.** from your Desktop or Start Menu.

> **Note on Windows SmartScreen / Controlled Folder Access:** Because Sortirin. is an independent open-source release without a commercial EV code-signing certificate, Windows SmartScreen may show *"Windows protected your PC"* on first run—click **More info → Run anyway**. If sorting inside `Pictures`, ensure Windows Security Controlled Folder Access allows `sortirin.exe`.

## Development

```bash
npm install
npm run dev
```

To build the Windows installer:

```bash
npm run build
```

## License

Copyright (c) 2026 Evan.  
Licensed under the **Mozilla Public License 2.0 (MPL-2.0)** — see [NOTICE](https://www.google.com/search?q=NOTICE) for details.
