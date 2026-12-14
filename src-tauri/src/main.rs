// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod download;
mod history;
mod network;
mod portable;
mod x;

fn main() {
    let code = match run() {
        Ok(code) => code,
        Err(error) => {
            show_storage_error(&error);
            1
        }
    };
    std::process::exit(code);
}

fn run() -> Result<i32, String> {
    let storage = portable::PortableStorage::open()?;
    let mut context = tauri::generate_context!();
    storage.configure(&mut context);

    let result = tauri::Builder::default()
        .manage(storage.clone())
        .manage(x::Session::default())
        .manage(download::GifConversion::default())
        .manage(history::History::default())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            #[cfg(windows)]
            style_title_bar(app);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
          download::prepare_download,
          download::open_download_location,
          download::pick_aria2_port,
          download::publish_download,
          download::discard_download,
          history::start_download_history,
          history::record_download_outcomes,
          history::list_download_history,
          history::list_download_history_files,
          history::delete_download_history,
          network::network_get_system_proxy_url,
          x::prepare_x_storage,
          x::restore_x_session,
          x::import_x_session,
          x::clear_x_session,
          x::fetch_x_data,
        ])
        .build(context)
        .map(|app| app.run_return(|_, _| {}))
        .map_err(|error| {
            let message = portable::startup_message(Some(&storage.data), "无法启动 TwiGrabber。");
            format!("{message}\n{error}")
        });
    let cleanup = storage.clear_cache();
    let code = result?;
    cleanup.map_err(|error| {
        let message =
            portable::startup_message(Some(&storage.data), "无法完全清理缓存，下次启动会重试。");
        format!("{message}\n{error}")
    })?;
    Ok(code)
}

#[cfg(windows)]
fn style_title_bar(app: &tauri::App) {
    use tauri::Manager;
    use windows_sys::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_CAPTION_COLOR, DWMWA_TEXT_COLOR,
    };

    let Some(hwnd) = app.get_webview_window("main").and_then(|w| w.hwnd().ok()) else {
        return;
    };
    // Windows 11 accepts explicit caption colors. Older Windows uses its default colors.
    for (attribute, color) in [
        (DWMWA_CAPTION_COLOR, 0_u32),
        (DWMWA_TEXT_COLOR, 0x00FF_FFFF),
    ] {
        let result = unsafe {
            DwmSetWindowAttribute(
                hwnd.0,
                attribute as u32,
                (&color as *const u32).cast(),
                size_of::<u32>() as u32,
            )
        };
        if result < 0 {
            eprintln!("无法设置 Windows 标题栏颜色：{result:#010x}");
            return;
        }
    }
}

#[cfg(windows)]
fn show_storage_error(error: &str) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR};
    let message: Vec<u16> = error.encode_utf16().chain([0]).collect();
    let title: Vec<u16> = "TwiGrabber".encode_utf16().chain([0]).collect();
    unsafe {
        MessageBoxW(std::ptr::null_mut(), message.as_ptr(), title.as_ptr(), MB_ICONERROR);
    }
}

#[cfg(not(windows))]
fn show_storage_error(error: &str) {
    eprintln!("{error}");
}
