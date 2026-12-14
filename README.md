<p align="right">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a>
</p>

<p align="center">
  <img src="src-tauri/icons/128x128.png" width="96" height="96" alt="TwiGrabber icon">
</p>

<h1 align="center">TwiGrabber</h1>

<p align="center"><strong>A portable batch downloader for X photos, videos, and GIFs.</strong></p>

On Windows 11 x64, scan author timelines, bookmarks, or likes, then filter results by year, month, and media type before downloading.

## Quick start

1. From [Releases](https://github.com/aug5th117/TwiGrabber/releases), download the Windows x64 asset ending in `-portable.zip`. Extract it into a new writable folder and double-click `TwiGrabber.exe`. The ZIP includes aria2 and FFmpeg and uses the WebView2 Runtime included with Windows 11. GitHub's **Source code (zip)** contains the files used to [build the app from source](#build-the-portable-app-from-source).
2. The interface starts in English. Choose **Settings → Language** to switch to Simplified Chinese or Japanese.
3. In the sidebar, select **Import cookies**, enter `auth_token` and `ct0` from your own X session, and select **Verify sign-in**. Each new portable folder starts signed out.
4. Files are saved under `downloads` next to `TwiGrabber.exe`. On first launch, both proxy switches are off and the manual address is blank. Configure a proxy under **Settings → Proxy** if needed.

## Scan and download

| Source | How it works |
| --- | --- |
| Media and Posts | Enter an `@handle` or an author profile URL on `x.com` or `twitter.com`, look up the author, then start scanning. Results include the author's own uploads in posts, replies, and quote posts. Reposts and media inside quoted posts are excluded. |
| Bookmarks and Likes | Sign in to scan the current account's bookmarks or likes. |

- Filter results by year, month, and media type. Months with media are selected by default and year groups start collapsed. The app keeps results already found if you stop scanning or if it encounters a rate limit, an expired session, or a request error.
- Use a thumbnail to open the original post or download an individual item. Preview the first filename before starting a batch. Set subfolder and filename templates under **Settings → Downloads**. Leave the subfolder template blank to save directly under `downloads`.
- The app prefers original photos and high-quality MP4 variants with their available audio. X animations convert to GIF by default. The original MP4 is kept if you turn conversion off or if conversion fails.
- Open **Downloads** in the sidebar for progress and history. Each batch records the number and size of files saved, the date range, and the outcome. Deleting a history entry keeps the downloaded files.

Protected posts are available when the signed-in account already has permission to view them. Scan coverage depends on X endpoints, rate limits, and accessible history. The app shows the date range it actually reached.

## Portable storage and upgrades

| Location | Contents |
| --- | --- |
| `downloads/` | Downloaded media and partial downloads. |
| `data/` | Settings, search history, SQLite download history, and sign-in credentials encrypted with Windows DPAPI. |
| `data/runtime-cache/` | WebView2 user data, thumbnail cache, and runtime temporary files. The cache is cleared on normal exit and leftovers are cleaned up on the next launch. |

Each extracted folder stores its own data and starts with empty search and download histories. To upgrade, close the app, replace the program files, and keep the existing `data/` and `downloads/` folders. You can move the whole folder under the same Windows account. Import your cookies again after switching computers or Windows accounts.

Share the original portable ZIP or a freshly extracted copy. A folder that has already been used may contain account credentials and history.

## Local development

You need Windows 11 x64, Node.js 22.13 or later, pnpm 11.25.0, Rust 1.94 or later with the x64 MSVC toolchain, Visual Studio C++ Build Tools, the Windows SDK, and the WebView2 Runtime.

To work on the code, clone the repository in Command Prompt and install the locked dependencies. If you downloaded a source archive, open the extracted folder and start with `pnpm.cmd install --frozen-lockfile`. The install step sets up Git hooks when the folder has Git metadata.

```cmd
git clone https://github.com/aug5th117/TwiGrabber.git
cd TwiGrabber
pnpm.cmd install --frozen-lockfile
dev.cmd
```

`dev.cmd` looks for Visual Studio C++ Build Tools and can use the pnpm bundled with Codex if needed. Starting or building the desktop app prepares pinned builds of aria2 and FFmpeg and verifies their SHA-256 hashes. The first run of these preparation scripts needs access to GitHub. To build the frontend by itself, run `pnpm.cmd run build`.

### Build the portable app from source

After installing the dependencies, open **x64 Native Tools Command Prompt for VS** in the project directory.

```cmd
pnpm.cmd tauri build --no-bundle
```

If downloading the build inputs fails or times out, retry the build or download the matching `-sources.zip` from [Releases](https://github.com/aug5th117/TwiGrabber/releases). Place the intact ZIP in `target/sidecars/` under the project root and rerun the build. The script checks each bundled executable and license against its pinned SHA-256 before installing it.

Copy the following files from the build output into an empty `TwiGrabber` folder, then zip that folder. The default build output is `src-tauri/target/release/`. If you set `CARGO_TARGET_DIR`, use the executable path printed by the build command.

```text
TwiGrabber/
├── TwiGrabber.exe
├── aria2c.exe
├── ffmpeg.exe
└── licenses/
```

The app creates `data/` and `downloads/` as needed. The source repository uses lockfiles and preparation scripts to reproduce builds. The portable ZIP and downloaded third-party binaries are local build artifacts.

To check a first-time build, repeat the install and build steps in a fresh clone or freshly extracted source archive. Extract the resulting portable ZIP into a separate folder and launch `TwiGrabber.exe` from there.

## Source and licenses

TwiGrabber is based on MiningCattiva's x-spider v2.2.2 at commit `f880740439fcd215248854cddb185583c543b35b`. Changes made in December 2026 include the migration to Tauri 2 and updates to scanning, download history, and portable storage. The project is licensed under GPL-3.0-only. [Project license and upstream copyright](LICENSE) · [Upstream v2.2.2](https://github.com/MiningCattiva/x-spider/releases/tag/v2.2.2)

- TwiGrabber builds aria2 `1.37.0` for Windows x64 with Windows TLS and JSON-RPC over WebSocket. [aria2 source](https://github.com/aria2/aria2/releases/tag/release-1.37.0) · [aria2 notice](docs/aria2-notice.txt)
- TwiGrabber builds FFmpeg from revision `0cad0744d7` under LGPL v3 or later for local MP4-to-GIF conversion. [FFmpeg source](https://github.com/FFmpeg/FFmpeg/tree/0cad0744d7) · [FFmpeg notice](docs/ffmpeg-notice.txt)
- The app icon adapts the Twitter bird artwork. [Icon license](docs/twitter-bird-license.txt)

The matching `-sources.zip` on [Releases](https://github.com/aug5th117/TwiGrabber/releases) contains the application source, sidecar source and build recipe, and dependency materials. The portable ZIP includes the notices under `licenses/`. [aria2 license](https://github.com/aria2/aria2/blob/release-1.37.0/COPYING) · [FFmpeg licensing](https://ffmpeg.org/legal.html)

## Developer documentation

- [Architecture and file index (Simplified Chinese)](docs/architecture.md)
- [UI guidelines (Simplified Chinese)](docs/ui-guidelines.md)
