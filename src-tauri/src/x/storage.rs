use std::{
    fs::{self, OpenOptions},
    io::{ErrorKind, Write},
    path::Path,
};

use serde_json::Value;

use super::{Cookie, XError};
use crate::portable::check_local_file;

const SESSION_FILE: &str = "x-session.dpapi";

pub fn read(data: &Path) -> Result<Option<Cookie>, XError> {
    let Some(mut encrypted) = read_file(&data.join(SESSION_FILE))? else {
        return Ok(None);
    };
    let bytes = dpapi(&mut encrypted, false)?;
    let header = std::str::from_utf8(&bytes).map_err(|_| XError::Expired)?;
    Cookie::parse(header).map(Some).map_err(|_| XError::Expired)
}

pub fn save(data: &Path, cookie: &Cookie) -> Result<(), XError> {
    let mut bytes = cookie.header().into_bytes();
    let encrypted = dpapi(&mut bytes, true)?;
    atomic_write(&data.join(SESSION_FILE), &encrypted)
}

pub fn remove(data: &Path) -> Result<(), XError> {
    match fs::remove_file(data.join(SESSION_FILE)) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
        Err(_) => Err(XError::Storage),
    }
}

pub fn remove_legacy_cookie(path: &Path) -> Result<(), XError> {
    let Some(bytes) = read_file(path)? else {
        return Ok(());
    };
    let mut file: Value = serde_json::from_slice(&bytes).map_err(|_| XError::Storage)?;
    if let Some(state) = file.get_mut("state").and_then(Value::as_object_mut) {
        if state.remove("cookieString").is_some() {
            let clean = serde_json::to_vec_pretty(&file).map_err(|_| XError::Storage)?;
            atomic_write(path, &clean)?;
        }
    }
    Ok(())
}

fn read_file(path: &Path) -> Result<Option<Vec<u8>>, XError> {
    check_local_file(path).map_err(|_| XError::Storage)?;
    match fs::read(path) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(_) => Err(XError::Storage),
    }
}

fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), XError> {
    fs::create_dir_all(path.parent().ok_or(XError::Storage)?).map_err(|_| XError::Storage)?;
    check_local_file(path).map_err(|_| XError::Storage)?;
    let temporary = path.with_extension(format!("{}.tmp", std::process::id()));
    let mut file = OpenOptions::new().create_new(true).write(true).open(&temporary)
        .map_err(|_| XError::Storage)?;
    let result = file.write_all(bytes);
    drop(file);
    let result = result.and_then(|()| fs::rename(&temporary, path));
    if result.is_err() {
        let _ = fs::remove_file(temporary);
    }
    result.map_err(|_| XError::Storage)
}

#[cfg(windows)]
fn dpapi(bytes: &mut [u8], encrypt: bool) -> Result<Vec<u8>, XError> {
    use std::{ptr, slice};
    use windows_sys::Win32::{
        Foundation::LocalFree,
        Security::Cryptography::{
            CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
        },
    };

    let input = CRYPT_INTEGER_BLOB {
        cbData: bytes.len().try_into().map_err(|_| XError::Storage)?,
        pbData: bytes.as_mut_ptr(),
    };
    let mut output = CRYPT_INTEGER_BLOB::default();
    // DPAPI borrows the input for the call and allocates the output with LocalAlloc.
    unsafe {
        let ok = if encrypt {
            CryptProtectData(
                &input,
                ptr::null(),
                ptr::null(),
                ptr::null(),
                ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        } else {
            CryptUnprotectData(
                &input,
                ptr::null_mut(),
                ptr::null(),
                ptr::null(),
                ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        };
        if ok == 0 {
            return Err(if encrypt {
                XError::Storage
            } else {
                XError::Expired
            });
        }
        let result = if output.cbData == 0 {
            Vec::new()
        } else {
            let data = slice::from_raw_parts_mut(output.pbData, output.cbData as usize);
            let result = data.to_vec();
            if !encrypt {
                data.fill(0);
            }
            result
        };
        LocalFree(output.pbData.cast());
        Ok(result)
    }
}

#[cfg(not(windows))]
fn dpapi(_: &mut [u8], _: bool) -> Result<Vec<u8>, XError> {
    Err(XError::Storage)
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn fresh_portable_directory_does_not_reuse_another_directories_session() -> Result<(), XError> {
        let root = std::env::temp_dir().join(format!("twigrabber-settings-{}", std::process::id()));
        let previous = root.join("previous");
        let fresh = root.join("fresh");
        fs::create_dir_all(&previous).unwrap();
        fs::create_dir(&fresh).unwrap();
        let cookie = Cookie::new("synthetic_account", "synthetic_csrf")?;
        save(&previous, &cookie)?;
        assert!(read(&fresh)?.is_none());
        remove(&fresh)?;
        assert!(!fresh.join(SESSION_FILE).exists());
        assert!(read(&previous)?.is_some_and(|stored| stored.header() == cookie.header()));
        remove(&previous)?;
        fs::remove_dir(previous).unwrap();
        fs::remove_dir(fresh).unwrap();
        fs::remove_dir(root).unwrap();
        Ok(())
    }

    #[test]
    fn protects_restores_replaces_and_clears_credentials() -> Result<(), XError> {
        let directory = std::env::current_dir()
            .map_err(|_| XError::Storage)?
            .join("target")
            .join(format!("x-session-test-{}", std::process::id()));
        let path = directory.join(SESSION_FILE);
        let cookie = Cookie::new("synthetic_auth_value", "synthetic_csrf_value")?;
        let outcome = (|| {
            save(&directory, &cookie)?;
            let encrypted = read_file(&path)?.ok_or(XError::Storage)?;
            assert!(!encrypted
                .windows(cookie.auth_token.len())
                .any(|part| part == cookie.auth_token.as_bytes()));
            assert!(!encrypted
                .windows(cookie.ct0.len())
                .any(|part| part == cookie.ct0.as_bytes()));
            assert!(read(&directory)?.is_some_and(|actual| actual.header() == cookie.header()));
            let replacement = Cookie::new("other_auth", "other_csrf")?;
            save(&directory, &replacement)?;
            assert!(read(&directory)?.is_some_and(|actual| actual.header() == replacement.header()));
            atomic_write(&path, b"corrupt ciphertext")?;
            assert_eq!(read(&directory).err(), Some(XError::Expired));
            Ok(())
        })();
        remove(&directory)?;
        assert!(read(&directory)?.is_none());
        fs::remove_dir(directory).map_err(|_| XError::Storage)?;
        outcome
    }

    #[test]
    fn removes_only_the_legacy_credential_field() -> Result<(), XError> {
        let path = std::env::current_dir()
            .map_err(|_| XError::Storage)?
            .join("target")
            .join(format!("x-legacy-test-{}.json", std::process::id()));
        let sample = br#"{"state":{"cookieString":"synthetic-value","searchHistory":["fixture"]},"version":1}"#;
        let outcome = (|| {
            atomic_write(&path, sample)?;
            remove_legacy_cookie(&path)?;
            remove_legacy_cookie(&path)?;
            let clean = read_file(&path)?.ok_or(XError::Storage)?;
            assert_eq!(
                serde_json::from_slice::<Value>(&clean).ok(),
                Some(serde_json::json!({"state": {"searchHistory": ["fixture"]}, "version": 1}))
            );
            Ok(())
        })();
        remove(&path)?;
        outcome
    }
}
