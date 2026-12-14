use std::{
    fs::{self, File, OpenOptions},
    io::{self, ErrorKind},
    path::{Component, Path, PathBuf},
    sync::Arc,
    thread,
    time::Duration,
};

use tauri::{
    utils::config::{AppDirectoriesOverride, AppDirectoryOverrides},
    Context, Wry,
};

#[derive(Clone)]
pub struct PortableStorage {
    pub data: PathBuf,
    pub downloads: PathBuf,
    cache: PathBuf,
    logs: PathBuf,
    _instance_lock: Arc<File>,
}

impl PortableStorage {
    pub fn open() -> Result<Self, String> {
        let location = if tauri::is_dev() {
            PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        } else {
            std::env::current_exe().map_err(|error| {
                let message = startup_message(None, "无法定位 TwiGrabber 程序。");
                format!("{message}\n{error}")
            })?
        };
        let root = location
            .parent()
            .ok_or_else(|| startup_message(None, "无法定位 TwiGrabber 目录。"))?;
        Self::at(root).map_err(|error| {
            let message = startup_message(
                Some(&root.join("data")),
                "无法准备 TwiGrabber 便携目录，请确认目录可写且只有一个实例正在运行。",
            );
            format!("{message}\n{error}")
        })
    }

    fn at(root: &Path) -> io::Result<Self> {
        let data = root.join("data");
        ensure_local_directory(&data)?;
        let lock_path = data.join(".instance.lock");
        check_local_file(&lock_path)?;
        let instance_lock = OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(false)
            .open(lock_path)?;
        instance_lock.try_lock().map_err(io::Error::other)?;

        let downloads = root.join("downloads");
        let logs = data.join("logs");
        ensure_local_directory(&downloads)?;
        ensure_local_directory(&logs)?;
        let storage = Self {
            cache: data.join("runtime-cache"),
            data,
            downloads,
            logs,
            _instance_lock: Arc::new(instance_lock),
        };
        // Only remove the dedicated cache created by this application.
        let owner = storage.data.join(".runtime-cache-owner");
        if !storage.cache.try_exists()? && !owner.try_exists()? {
            File::create_new(&owner)?;
        }
        storage.clear_cache()?;
        ensure_local_directory(&storage.cache)?;
        ensure_local_directory(&storage.cache.join("webview"))?;
        ensure_local_directory(&storage.cache.join("tmp"))?;
        for name in ["settings.json", "app-state.json"] {
            check_local_file(&storage.data.join(name))?;
        }
        Ok(storage)
    }

    pub fn configure(&self, context: &mut Context<Wry>) {
        let webview = self.cache.join("webview");
        #[cfg(windows)]
        {
            std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &webview);
            let temporary = self.cache.join("tmp");
            std::env::set_var("TEMP", &temporary);
            std::env::set_var("TMP", &temporary);
            if !tauri::is_dev() {
                let disk_cache = self.cache.join("disk");
                std::env::set_var(
                    "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
                    format!("--disk-cache-dir=\"{}\"", disk_cache.display()),
                );
            }
        }
        let app = &mut context.config_mut().app;
        app.app_directories_override =
            Some(AppDirectoriesOverride::Directories(AppDirectoryOverrides {
                data: Some(self.data.clone()),
                config: Some(self.data.clone()),
                local_data: Some(webview.clone()),
                cache: Some(self.cache.clone()),
                log: Some(self.logs.clone()),
            }));
        for window in &mut app.windows {
            window.data_directory = Some(webview.clone());
        }
    }

    pub fn clear_cache(&self) -> io::Result<()> {
        let owner = fs::symlink_metadata(self.data.join(".runtime-cache-owner"))?;
        ensure_local_entry(&owner)?;
        if !owner.is_file() {
            return Err(io::Error::other("缓存标记无效"));
        }
        for attempt in 0..=25 {
            let metadata = match fs::symlink_metadata(&self.cache) {
                Ok(metadata) => metadata,
                Err(error) if error.kind() == ErrorKind::NotFound => return Ok(()),
                Err(error) => return Err(error),
            };
            ensure_local_entry(&fs::symlink_metadata(&self.data)?)?;
            ensure_local_entry(&metadata)?;
            if !metadata.is_dir()
                || !self
                    .cache
                    .canonicalize()?
                    .starts_with(self.data.canonicalize()?)
            {
                return Err(io::Error::other("缓存目录不在 TwiGrabber 的 data 目录内"));
            }
            match fs::remove_dir_all(&self.cache) {
                Ok(()) => return Ok(()),
                Err(error) if attempt == 25 => return Err(error),
                Err(_) => thread::sleep(Duration::from_millis(100)),
            }
        }
        unreachable!()
    }

    pub fn stored_download_path(&self, path: &Path) -> Option<String> {
        let canonical = self.downloads.canonicalize().ok()?;
        let relative = path
            .strip_prefix(&self.downloads)
            .or_else(|_| path.strip_prefix(canonical))
            .ok()?;
        if !relative
            .components()
            .all(|part| matches!(part, Component::Normal(_)))
        {
            return None;
        }
        Some(
            Path::new("downloads")
                .join(relative)
                .to_string_lossy()
                .into_owned(),
        )
    }
}

// These errors can occur before the WebView and its settings store are available.
pub fn startup_message(data: Option<&Path>, key: &str) -> String {
    let saved = data.and_then(|data| {
        ensure_local_entry(&fs::symlink_metadata(data).ok()?).ok()?;
        let path = data.join("settings.json");
        let metadata = fs::symlink_metadata(&path).ok()?;
        ensure_local_entry(&metadata).ok()?;
        if !metadata.is_file() {
            return None;
        }
        serde_json::from_str::<serde_json::Value>(&fs::read_to_string(path).ok()?).ok()
    });
    let index = match saved
        .as_ref()
        .and_then(|settings| settings.pointer("/state/language"))
        .and_then(serde_json::Value::as_str)
    {
        Some("zh-CN") => return key.to_owned(),
        Some("ja") => 1,
        _ => 0,
    };
    let catalog: serde_json::Value =
        serde_json::from_str(include_str!("../../src/locales/messages.json"))
            .expect("bundled translation catalog must be JSON");
    catalog[key][index].as_str().unwrap_or(key).to_owned()
}

pub fn restore_download_path(downloads: &Path, stored: &str) -> Option<PathBuf> {
    let path = Path::new(stored);
    let relative = if path.is_absolute() {
        path.strip_prefix(downloads).ok()?
    } else {
        path.strip_prefix("downloads").ok()?
    };
    if !relative.components().all(|part| matches!(part, Component::Normal(_))) {
        return None;
    }
    Some(downloads.join(relative))
}

pub fn download_metadata(downloads: &Path, path: &Path) -> io::Result<fs::Metadata> {
    let relative = path
        .strip_prefix(downloads)
        .map_err(|_| io::Error::new(ErrorKind::InvalidInput, "路径必须在便携下载目录内"))?;
    let mut current = downloads.to_owned();
    let mut metadata = fs::symlink_metadata(&current)?;
    ensure_local_entry(&metadata)?;
    for part in relative.components() {
        let Component::Normal(name) = part else {
            return Err(io::Error::new(ErrorKind::InvalidInput, "路径必须在便携下载目录内"));
        };
        current.push(name);
        metadata = fs::symlink_metadata(&current)?;
        ensure_local_entry(&metadata)?;
    }
    Ok(metadata)
}

pub fn check_local_file(path: &Path) -> io::Result<()> {
    match fs::symlink_metadata(path) {
        Ok(metadata) => {
            ensure_local_entry(&metadata)?;
            if !metadata.is_file() {
                return Err(io::Error::new(ErrorKind::InvalidInput, "路径必须指向普通文件"));
            }
            Ok(())
        }
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error),
    }
}

pub fn ensure_local_directory(path: &Path) -> io::Result<()> {
    match fs::create_dir(path) {
        Ok(()) => (),
        Err(error) if error.kind() == ErrorKind::AlreadyExists => (),
        Err(error) => return Err(error),
    }
    let metadata = fs::symlink_metadata(path)?;
    ensure_local_entry(&metadata)?;
    if !metadata.is_dir() {
        return Err(io::Error::other(format!("{} 不是文件夹", path.display())));
    }
    Ok(())
}

fn ensure_local_entry(metadata: &fs::Metadata) -> io::Result<()> {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        use windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;
        if metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return Err(io::Error::other("便携目录不能使用符号链接或目录联接"));
        }
    }
    if metadata.file_type().is_symlink() {
        return Err(io::Error::other("便携目录不能使用符号链接"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clears_owned_caches_and_rebases_only_portable_media() {
        let root = std::env::temp_dir().join(format!("twigrabber-portable-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        let storage = PortableStorage::at(&root).unwrap();
        let image = storage.downloads.join("image.jpg");
        let settings = storage.data.join("settings.json");
        fs::write(&image, b"image").unwrap();
        fs::write(&settings, b"settings").unwrap();
        fs::write(storage.cache.join("webview").join("cached"), b"cache").unwrap();
        assert!(PortableStorage::at(&root).is_err());
        assert_eq!(
            storage
                .stored_download_path(&image)
                .as_deref()
                .map(Path::new),
            Some(Path::new("downloads").join("image.jpg").as_path()),
        );
        assert!(storage.stored_download_path(&settings).is_none());
        let moved = root.join("another copy").join("downloads");
        assert_eq!(
            restore_download_path(&moved, &storage.stored_download_path(&image).unwrap()),
            Some(moved.join("image.jpg")),
        );
        assert_eq!(
            restore_download_path(&moved, settings.to_str().unwrap()),
            None
        );
        assert_eq!(restore_download_path(&moved, "downloads/../settings.json"), None);
        assert!(download_metadata(&storage.downloads, &settings).is_err());
        storage.clear_cache().unwrap();
        assert!(!storage.cache.exists());
        assert_eq!(fs::read(&image).unwrap(), b"image");
        assert_eq!(fs::read(&settings).unwrap(), b"settings");

        fs::create_dir(&storage.cache).unwrap();
        fs::write(storage.cache.join("stale"), b"left by interrupted run").unwrap();
        drop(storage);
        let reopened = PortableStorage::at(&root).unwrap();
        assert!(!reopened.cache.join("stale").exists());
        assert!(reopened.cache.join("webview").is_dir());
        drop(reopened);
        fs::remove_dir_all(root).unwrap();
    }
}
