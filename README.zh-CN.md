<p align="right">
  <a href="README.md">English</a> · <strong>简体中文</strong> · <a href="README.ja.md">日本語</a>
</p>

<p align="center">
  <img src="src-tauri/icons/128x128.png" width="96" height="96" alt="TwiGrabber 应用图标">
</p>

<h1 align="center">TwiGrabber</h1>

<p align="center"><strong>便携批量下载 X 上的图片、视频和动图。</strong></p>

在 Windows 11 x64 上扫描作者主页、书签或喜欢列表，按发帖年月和媒体类型筛选后下载。

## 快速开始

1. 打开 [Releases 发布页](https://github.com/aug5th117/TwiGrabber/releases)，下载文件名以 `-portable.zip` 结尾的 Windows x64 便携包。解压到一个可写的新目录，双击 `TwiGrabber.exe`。便携包自带 aria2 和 FFmpeg，并使用 Windows 11 自带的 WebView2 Runtime。GitHub 自动列出的 **Source code (zip)** 用于[从源码构建](#从源码构建便携版)。
2. 界面默认使用英语。在「Settings → Language」可以切换为简体中文或日语。
3. 在侧栏选择「导入 Cookie」，填入本人 X 会话的 `auth_token` 和 `ct0`，再点「验证登录」。每个新解压目录首次使用时都从未登录开始。
4. 下载根目录为 `TwiGrabber.exe` 旁的 `downloads`。首次启动时，代理和系统代理均关闭，手动地址留空。需要代理时，在「设置 → 代理」配置。

## 扫描与下载

| 来源             | 使用方式                                                                                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Media、Posts     | 输入 `@用户名`、`x.com` 或 `twitter.com` 的作者主页链接，查询后开始扫描。收录作者自己上传到普通帖、回复和引用帖的媒体，排除纯转发与引用卡片内他人的媒体。 |
| Bookmarks、Likes | 登录后直接扫描当前账号的书签或喜欢列表。                                                                                                                  |

- 扫描完成后按年月和类型筛选。所有有媒体的年月默认选中，年份默认折叠。遇到限流、登录失效、请求失败或手动停止时，界面会保留已扫描到的结果并提示原因。
- 在缩略图上打开原帖，或下载单项媒体。批量下载前可查看首个文件名预览。子目录和文件名模板可在「设置 → 下载」调整，子目录模板留空时直接保存到 `downloads`。
- 图片优先保存原图，普通视频优先保存平台提供的高质量 MP4 并保留已有音轨。X 动图默认转换为 GIF，关闭转换或转换失败时保留 MP4。
- 在侧栏「下载」查看进度和历史。历史按批次记录实际保存数量、大小、日期范围和结果。删除历史记录会保留已下载的媒体。

受保护作者的内容取决于当前账号已有的查看权限。扫描覆盖范围受 X 接口、限流和可访问历史影响，界面会显示实际读取到的日期范围。

## 便携存储与升级

| 位置                  | 内容                                                                                            |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| `downloads/`          | 下载媒体和断点续传临时文件                                                                      |
| `data/`               | 设置、搜索记录、SQLite 下载历史和 Windows DPAPI 加密的登录凭据                                  |
| `data/runtime-cache/` | WebView2 用户数据、缩略图缓存和运行时临时文件。正常退出后清理，异常退出的残留在下次启动时清理。 |

每个解压目录独立存储数据。新目录的搜索记录和下载历史为空。升级现有便携目录时，先退出应用，再替换程序文件并保留该目录的 `data/` 和 `downloads/`。移动到同一个 Windows 用户的其他目录时，可复制整个文件夹。换电脑或 Windows 用户后，需要重新导入 Cookie。

分享程序时，请使用原始便携 ZIP 或全新解压的副本。已经运行过的文件夹可能带有账号凭据和历史。

## 本地开发

需要 Windows 11 x64、Node.js 22.13 或更高版本、pnpm 11.25.0、Rust 1.94 或更高版本（x64 MSVC）、Visual Studio C++ Build Tools、Windows SDK 和 WebView2 Runtime。

要修改源码，请在命令提示符中克隆仓库并安装锁定的依赖。如果已经下载源码 ZIP，在解压后的项目目录里从 `pnpm.cmd install --frozen-lockfile` 开始执行即可。安装依赖时，有 Git 元数据的目录会自动设置提交前检查。

```cmd
git clone https://github.com/aug5th117/TwiGrabber.git
cd TwiGrabber
pnpm.cmd install --frozen-lockfile
dev.cmd
```

`dev.cmd` 会查找 Visual Studio C++ Build Tools，并在需要时查找 Codex 自带的 pnpm。启动或构建桌面版时会准备固定版本的 aria2 和 FFmpeg，并校验 SHA-256。首次准备需要访问 GitHub。可以运行 `pnpm.cmd run build` 单独构建前端。

### 从源码构建便携版

安装依赖后，打开 **x64 Native Tools Command Prompt for VS**，进入项目目录。

```cmd
pnpm.cmd tauri build --no-bundle
```

如果随包程序的构建材料下载失败或超时，可以重试构建，或从 [Releases 发布页](https://github.com/aug5th117/TwiGrabber/releases) 下载同版本的 `-sources.zip`。将完整 ZIP 放到项目根目录下的 `target/sidecars/`，再运行构建。脚本会校验每个可执行文件和许可文件的 SHA-256。

从构建输出目录复制以下文件到一个空文件夹，再压缩这个文件夹。默认输出目录是 `src-tauri/target/release/`。设置了 `CARGO_TARGET_DIR` 时，以终端输出的可执行文件路径为准。

```text
TwiGrabber/
├── TwiGrabber.exe
├── aria2c.exe
├── ffmpeg.exe
└── licenses/
```

`data/` 和 `downloads/` 由应用按需创建。源码仓库使用锁文件和准备脚本复现构建，便携 ZIP 和自动下载的第三方二进制属于本地构建产物。

要复验首次构建，请在全新克隆或刚解压的源码目录里重复安装依赖和构建步骤。将生成的便携 ZIP 解压到另一个空目录，再从那里启动 `TwiGrabber.exe`。

## 源码来源与许可

TwiGrabber 基于 MiningCattiva 的 x-spider v2.2.2，衍生自提交 `f880740439fcd215248854cddb185583c543b35b`。2026 年 12 月的修改包括迁移到 Tauri 2，以及扫描、下载历史和便携存储的调整。项目使用 GPL-3.0-only，原项目版权声明和许可全文见 [LICENSE](LICENSE)。 [上游 v2.2.2](https://github.com/MiningCattiva/x-spider/releases/tag/v2.2.2)

- TwiGrabber 为 Windows x64 构建 aria2 `1.37.0`，使用 Windows TLS 和基于 WebSocket 的 JSON-RPC。 [aria2 源码](https://github.com/aria2/aria2/releases/tag/release-1.37.0) · [aria2 声明](docs/aria2-notice.txt)
- TwiGrabber 从修订 `0cad0744d7` 构建 LGPL v3 或后续版本许可的 FFmpeg，用于本地 MP4 转 GIF。 [FFmpeg 源码](https://github.com/FFmpeg/FFmpeg/tree/0cad0744d7) · [FFmpeg 声明](docs/ffmpeg-notice.txt)
- 应用图标使用经调整的 Twitter 鸟图形。 [图标许可](docs/twitter-bird-license.txt)

[Releases 发布页](https://github.com/aug5th117/TwiGrabber/releases) 提供同版本的 `-sources.zip`，内含应用源码、随包程序的对应源码和构建脚本，以及依赖材料。许可与版权声明随便携 ZIP 放在 `licenses/`。 [aria2 许可](https://github.com/aria2/aria2/blob/release-1.37.0/COPYING) · [FFmpeg 许可](https://ffmpeg.org/legal.html)

## 开发文档

- [技术栈与架构](docs/architecture.md)
- [界面设计规范](docs/ui-guidelines.md)
