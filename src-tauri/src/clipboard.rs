//! Puts finished files on the clipboard, the way Explorer does with Ctrl+C.
//!
//! Discord, WhatsApp and Explorer itself then take them with Ctrl+V.

use std::path::PathBuf;

/// The bytes Windows calls `DROPFILES`: a header of 20, then every path in
/// UTF-16, each closed by a zero, and one more zero at the end.
#[cfg_attr(not(windows), allow(dead_code))]
fn drop_files(paths: &[PathBuf]) -> Vec<u8> {
    const HEADER: u32 = 20;
    let mut bytes = Vec::new();
    bytes.extend(HEADER.to_le_bytes());
    bytes.extend([0; 12]); // No point on the screen, and not in a window frame.
    bytes.extend(1u32.to_le_bytes()); // The paths are UTF-16.
    for path in paths {
        for unit in path.to_string_lossy().encode_utf16().chain([0]) {
            bytes.extend(unit.to_le_bytes());
        }
    }
    bytes.extend([0, 0]);
    bytes
}

/// The list of files, in memory that Windows can take over. Until it does, whoever
/// asked has to give it back with `GlobalFree`.
#[cfg(windows)]
pub fn file_list(paths: &[PathBuf]) -> std::io::Result<*mut core::ffi::c_void> {
    use std::io::Error;
    use windows_sys::Win32::Foundation::GlobalFree;
    use windows_sys::Win32::System::Memory::{
        GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE,
    };

    let bytes = drop_files(paths);
    // SAFETY: the memory is as long as `bytes`, checked before it is written and
    // unlocked before it is handed over.
    unsafe {
        let memory = GlobalAlloc(GMEM_MOVEABLE, bytes.len());
        if memory.is_null() {
            return Err(Error::last_os_error());
        }
        let target = GlobalLock(memory).cast::<u8>();
        if target.is_null() {
            let error = Error::last_os_error();
            GlobalFree(memory);
            return Err(error);
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), target, bytes.len());
        GlobalUnlock(memory);
        Ok(memory)
    }
}

#[cfg(windows)]
pub fn copy_files(paths: &[PathBuf]) -> std::io::Result<()> {
    use std::io::Error;
    use std::ptr::null_mut;
    use windows_sys::Win32::Foundation::GlobalFree;
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
    };
    const CF_HDROP: u32 = 15;

    struct Open;
    impl Open {
        /// Other programs look at the clipboard for a moment whenever it changes.
        fn new() -> std::io::Result<Self> {
            for _ in 0..20 {
                // SAFETY: no window has to own it. `Drop` closes it.
                if unsafe { OpenClipboard(null_mut()) } != 0 {
                    return Ok(Self);
                }
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
            Err(Error::last_os_error())
        }
    }
    impl Drop for Open {
        fn drop(&mut self) {
            // SAFETY: only exists while this thread has it open.
            unsafe { CloseClipboard() };
        }
    }

    if paths.is_empty() {
        return Ok(());
    }
    let _open = Open::new()?;
    let memory = file_list(paths)?;
    // SAFETY: Windows owns the memory once it accepts it, and only then.
    unsafe {
        if EmptyClipboard() == 0 || SetClipboardData(CF_HDROP, memory).is_null() {
            let error = Error::last_os_error();
            GlobalFree(memory);
            return Err(error);
        }
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn copy_files(_paths: &[PathBuf]) -> std::io::Result<()> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_list_ends_with_an_empty_path() {
        let bytes = drop_files(&[PathBuf::from("a"), PathBuf::from("ç")]);
        assert_eq!(bytes[..4], [20, 0, 0, 0]);
        assert_eq!(bytes[16..20], [1, 0, 0, 0]);
        assert_eq!(bytes[20..], [b'a', 0, 0, 0, 0xe7, 0, 0, 0, 0, 0]);
    }

    /// Replaces what the person had copied, so it only runs on the CI machine.
    #[cfg(windows)]
    #[test]
    fn windows_reads_back_the_same_files() {
        if std::env::var_os("CI").is_none() {
            return;
        }
        let paths = [
            std::env::temp_dir().join("dropcut férias 🎬.mp4"),
            std::env::temp_dir().join("dropcut two.mp4"),
        ];
        for path in &paths {
            std::fs::write(path, "video").expect("file");
        }
        copy_files(&paths).expect("copied");
        let output = std::process::Command::new("powershell")
            .args([
                "-NoProfile",
                "-STA",
                "-Command",
                "[Console]::OutputEncoding = [Text.Encoding]::UTF8; [void][Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms'); [Windows.Forms.Clipboard]::GetFileDropList()",
            ])
            .output()
            .expect("powershell");
        let text = String::from_utf8_lossy(&output.stdout).to_string();
        for path in &paths {
            assert!(
                text.contains(&*path.to_string_lossy()),
                "{text}{}",
                String::from_utf8_lossy(&output.stderr)
            );
            let _ = std::fs::remove_file(path);
        }
    }
}
