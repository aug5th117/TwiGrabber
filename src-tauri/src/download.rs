use std::{fs, io, path::{Path, PathBuf}};

use serde::Serialize;
use tauri::{async_runtime::Mutex, AppHandle, State};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_shell::ShellExt;

use crate::history::{FileKey, History};
use crate::portable::{download_metadata, ensure_local_directory, restore_download_path, PortableStorage};

#[derive(Default)]
pub struct GifConversion(Mutex<()>);

fn check_name(name: &str) -> Result<(), String> {
    let stem = name.split('.').next().unwrap_or_default().trim_end_matches(' ');
    let stem = stem.to_ascii_uppercase();
    let device = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$")
        || ["COM", "LPT"].iter().any(|prefix| {
            matches!(stem.strip_prefix(*prefix), Some("1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³"))
        });
    if name.is_empty()
        || name.ends_with([' ', '.'])
        || name.contains(['<', '>', ':', '"', '/', '\\', '|', '?', '*'])
        || name.chars().any(char::is_control)
        || device
    {
        return Err("下载模板生成了无效的 Windows 文件名或文件夹名".into());
    }
    Ok(())
}

fn destination(portable: &PortableStorage, base: &Path, folder: &str, create: bool) -> Result<PathBuf, String> {
    if !base.is_absolute() {
        return Err("请先选择保存目录".into());
    }
    let base = base.canonicalize().map_err(|e| format!("无法打开保存目录：{e}"))?;
    ensure_local_directory(&portable.downloads).map_err(|e| format!("无法打开便携下载目录：{e}"))?;
    let allowed = portable.downloads.canonicalize().map_err(|e| format!("无法定位便携下载目录：{e}"))?;
    if base != allowed {
        return Err("下载文件必须保存在 TwiGrabber 的 downloads 目录内".into());
    }
    if folder.is_empty() {
        return Ok(base);
    }

    check_name(folder)?;
    let dir = base.join(folder);
    if create {
        ensure_local_directory(&dir).map_err(|e| format!("无法创建下载文件夹：{e}"))?;
    }
    let dir = dir.canonicalize().map_err(|e| format!("无法打开下载文件夹：{e}"))?;
    if !dir.starts_with(&base) || !dir.is_dir() {
        return Err("下载文件夹必须位于所选保存目录内".into());
    }
    Ok(dir)
}

fn staging_path(dir: &Path, gid: &str) -> Result<PathBuf, String> {
    if gid.len() != 16 || !gid.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("下载任务编号无效".into());
    }
    Ok(dir.join(format!(".twigrabber-{gid}.part")))
}

#[tauri::command]
pub async fn open_download_location(
    app: AppHandle,
    portable: State<'_, PortableStorage>,
    path: String,
    is_file: bool,
) -> Result<bool, String> {
    let path = restore_download_path(&portable.downloads, &path)
        .ok_or("路径必须在便携下载目录内")?;
    let metadata = match download_metadata(&portable.downloads, &path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(error.to_string()),
    };
    if is_file && metadata.is_file() {
        app.opener().reveal_item_in_dir(path)
    } else if !is_file && metadata.is_dir() {
        app.opener().open_path(path.to_string_lossy(), None::<&str>)
    } else {
        return Ok(false);
    }
    .map_err(|error| error.to_string())?;
    Ok(true)
}

#[tauri::command]
pub async fn prepare_download(
    portable: State<'_, PortableStorage>,
    base: PathBuf,
    folder: String,
    file_name: String,
    skip_existing: bool,
) -> Result<bool, String> {
    check_name(&file_name)?;
    let dir = destination(&portable, &base, &folder, true)?;
    Ok(skip_existing && fs::symlink_metadata(dir.join(file_name)).is_ok_and(|m| m.is_file()))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishedDownload {
    file_name: String,
    size: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    warning: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    history_error: Option<String>,
}

struct Publication<'a> {
    app: &'a AppHandle,
    history: &'a History,
    key: &'a FileKey,
}

#[tauri::command]
pub fn pick_aria2_port() -> Result<u16, String> {
    std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0))
        .and_then(|listener| listener.local_addr())
        .map(|address| address.port())
        .map_err(|error| format!("无法为下载引擎选择本机端口：{error}"))
}

#[tauri::command]
pub async fn publish_download(
    app: AppHandle,
    conversion: State<'_, GifConversion>,
    history: State<'_, History>,
    portable: State<'_, PortableStorage>,
    base: PathBuf,
    folder: String,
    file_name: String,
    gid: String,
    fallback_file_name: Option<String>,
    history_key: FileKey,
) -> Result<PublishedDownload, String> {
    check_name(&file_name)?;
    let dir = destination(&portable, &base, &folder, false)?;
    let source = staging_path(&dir, &gid)?;
    let size = staged_size(&source)?;
    let publication = Publication {
        app: &app,
        history: &history,
        key: &history_key,
    };
    let Some(fallback_file_name) = fallback_file_name else {
        return publish_file(&publication, &dir, &source, &file_name, size, None);
    };

    check_name(&fallback_file_name)?;
    if !file_name.ends_with(".gif") || !fallback_file_name.ends_with(".mp4") {
        return Err("动图下载的输出文件名无效".into());
    }

    let gif = source.with_extension("gif.part");
    let _conversion_slot = conversion.0.lock().await;
    let result = convert_gif(&app, &source, &gif)
        .await
        .and_then(|()| staged_size(&gif))
        .and_then(|gif_size| publish_file(&publication, &dir, &gif, &file_name, gif_size, None));
    match result {
        Ok(saved) => {
            let _ = fs::remove_file(&source);
            Ok(saved)
        }
        Err(reason) => {
            history.clear_publish(&app, &history_key)?;
            let _ = fs::remove_file(&gif);
            let warning = format!("GIF 转换失败，已保留原 MP4（{reason}）");
            publish_file(
                &publication,
                &dir,
                &source,
                &fallback_file_name,
                size,
                Some(warning),
            )
        }
    }
}

async fn convert_gif(app: &AppHandle, source: &Path, gif: &Path) -> Result<(), String> {
    let output = app
        .shell()
        .sidecar("ffmpeg")
        .map_err(|_| "找不到随应用提供的 FFmpeg")?
        .kill_on_drop(true)
        .env_clear()
        .envs(std::env::vars_os().filter(|(key, _)| {
            !key.to_string_lossy().eq_ignore_ascii_case("FFREPORT")
        }))
        .args([
            "-hide_banner",
            "-loglevel", "error",
            "-nostdin",
            "-n",
            "-xerror",
            "-abort_on", "empty_output",
            "-protocol_whitelist", "file",
            "-f", "mp4",
            "-enable_drefs", "0",
            "-i",
        ])
        .arg(source)
        .args([
            "-map", "0:v:0",
            "-an",
            "-filter_threads", "1",
            "-vf", "split[frames][colors];[colors]palettegen[palette];[frames][palette]paletteuse",
            "-loop", "0",
            "-f", "gif",
        ])
        .arg(gif)
        .output()
        .await
        .map_err(|_| "无法启动或运行 FFmpeg")?;

    if !output.status.success() {
        return Err("FFmpeg 未能生成可用的 GIF".into());
    }
    Ok(())
}

fn staged_size(source: &Path) -> Result<u64, String> {
    let file = fs::symlink_metadata(source).map_err(|e| format!("无法打开临时文件：{e}"))?;
    if !file.is_file() || file.len() == 0 {
        return Err("临时文件为空或不可用".into());
    }
    Ok(file.len())
}

fn publish_file(
    publication: &Publication<'_>,
    dir: &Path,
    source: &Path,
    file_name: &str,
    size: u64,
    warning: Option<String>,
) -> Result<PublishedDownload, String> {
    let Publication { app, history, key } = publication;
    let (stem, extension) = file_name.rsplit_once('.').unwrap_or((file_name, ""));
    for index in 1..=10_000 {
        let name = match (index, extension) {
            (1, _) => file_name.to_owned(),
            (_, "") => format!("{stem} ({index})"),
            _ => format!("{stem} ({index}).{extension}"),
        };
        let target = dir.join(&name);
        if target.symlink_metadata().is_ok() {
            continue;
        }
        history.prepare_publish(app, key, source, &target, size, warning.as_deref())?;
        match move_without_replace(source, &target) {
            Ok(()) => {
                let history_error = history.saved(app, key).err();
                return Ok(PublishedDownload {
                    file_name: name,
                    size,
                    warning,
                    history_error,
                });
            }
            Err(e) => {
                history.clear_publish(app, key)?;
                if e.kind() != io::ErrorKind::AlreadyExists && target.symlink_metadata().is_err() {
                    return Err(format!("无法保存下载文件：{e}"));
                }
            }
        }
    }
    Err("同名文件过多，无法为下载分配文件名".into())
}

#[cfg(windows)]
fn move_without_replace(source: &Path, target: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::MoveFileW;

    let source: Vec<u16> = source.as_os_str().encode_wide().chain([0]).collect();
    let target: Vec<u16> = target.as_os_str().encode_wide().chain([0]).collect();
    if unsafe { MoveFileW(source.as_ptr(), target.as_ptr()) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

#[cfg(not(windows))]
fn move_without_replace(source: &Path, target: &Path) -> io::Result<()> {
    fs::hard_link(source, target)?;
    fs::remove_file(source)
}

#[tauri::command]
pub async fn discard_download(
    portable: State<'_, PortableStorage>,
    base: PathBuf,
    folder: String,
    gid: String,
) -> Result<(), String> {
    let dir = destination(&portable, &base, &folder, false)?;
    let source = staging_path(&dir, &gid)?;
    for file in [
        &source,
        &source.with_extension("part.aria2"),
        &source.with_extension("gif.part"),
    ] {
        match fs::remove_file(file) {
            Ok(()) => (),
            Err(e) if e.kind() == io::ErrorKind::NotFound => (),
            Err(e) => return Err(format!("无法清理临时下载文件：{e}")),
        }
    }
    Ok(())
}
