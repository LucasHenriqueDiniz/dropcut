//! The windows of Windows that ask for a file: which video to open, where to save.
//!
//! The dialog plugin of Tauri answers "the person gave up" when Windows fails to
//! open one, and the button seems to do nothing. Here that is an error, and the
//! interface can offer another way. Outside Windows the plugin still does it.

use crate::errors::DropCutError;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::WebviewWindow;

pub enum Ask {
    Video { extensions: Vec<String> },
    WhereToSave { suggested: PathBuf },
}

/// Only one of these windows at a time: with two quick clicks the second one came
/// before the first window was up, and both opened, one over the other.
static OPEN: AtomicBool = AtomicBool::new(false);

struct Turn;

impl Turn {
    fn take() -> Option<Self> {
        if OPEN.swap(true, Ordering::AcqRel) {
            return None;
        }
        Some(Self)
    }
}

impl Drop for Turn {
    fn drop(&mut self) {
        OPEN.store(false, Ordering::Release);
    }
}

/// Nothing when the person gives up, or when a window like this is already open.
pub async fn ask(
    window: WebviewWindow,
    ask: Ask,
    filter_name: String,
) -> Result<Option<String>, DropCutError> {
    let Some(turn) = Turn::take() else {
        return Ok(None);
    };
    let failed = |reason: String| {
        log::warn!("The window that asks for a file did not open: {reason}");
        DropCutError::FileWindow(reason)
    };

    #[cfg(windows)]
    let owner = window.hwnd().map_err(|error| failed(error.to_string()))?.0 as isize;
    #[cfg(not(windows))]
    let owner = window;

    let (tell, told) = tokio::sync::oneshot::channel();
    // A thread of its own: Windows wants one that nobody else has set up.
    std::thread::spawn(move || {
        let _turn = turn;
        let _ = tell.send(show(owner, &ask, &filter_name));
    });
    told.await
        .map_err(|error| failed(error.to_string()))?
        .map(|path| path.map(|path| path.to_string_lossy().into_owned()))
        .map_err(|error| failed(error.to_string()))
}

#[cfg(windows)]
fn show(owner: isize, ask: &Ask, filter_name: &str) -> windows::core::Result<Option<PathBuf>> {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use windows::core::{HSTRING, PCWSTR};
    use windows::Win32::Foundation::{ERROR_CANCELLED, HWND};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, IBindCtx,
        CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
    };
    use windows::Win32::UI::Shell::Common::COMDLG_FILTERSPEC;
    use windows::Win32::UI::Shell::{
        FileOpenDialog, FileSaveDialog, IFileDialog, IShellItem, SHCreateItemFromParsingName,
        SIGDN_FILESYSPATH,
    };

    struct Com;
    impl Drop for Com {
        fn drop(&mut self) {
            // SAFETY: only made after the matching call worked, on this same thread.
            unsafe { CoUninitialize() }
        }
    }

    let (class, patterns) = match ask {
        Ask::Video { extensions } => {
            let patterns: Vec<_> = extensions.iter().map(|end| format!("*.{end}")).collect();
            (&FileOpenDialog, patterns.join(";"))
        }
        Ask::WhereToSave { .. } => (&FileSaveDialog, "*.mp4".to_string()),
    };
    let (filter_name, patterns) = (HSTRING::from(filter_name), HSTRING::from(patterns));

    // SAFETY: the texts live until the end, the dialog goes away before `_com`, and
    // the path Windows allocates is copied before it is given back.
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE).ok()?;
        let _com = Com;
        let dialog: IFileDialog = CoCreateInstance(class, None, CLSCTX_INPROC_SERVER)?;
        // What only makes the window handier. Programs that put their own window in
        // the place of this one may not take all of it, and it opens without.
        let _ = dialog.SetFileTypes(&[COMDLG_FILTERSPEC {
            pszName: PCWSTR(filter_name.as_ptr()),
            pszSpec: PCWSTR(patterns.as_ptr()),
        }]);
        if let Ask::WhereToSave { suggested } = ask {
            let _ = dialog.SetDefaultExtension(&HSTRING::from("mp4"));
            if let Some(name) = suggested.file_name() {
                let _ = dialog.SetFileName(&HSTRING::from(name));
            }
            if let Some(folder) = suggested.parent() {
                let folder = HSTRING::from(folder.as_os_str());
                let _ = SHCreateItemFromParsingName::<_, _, IShellItem>(&folder, None::<&IBindCtx>)
                    .and_then(|folder| dialog.SetFolder(&folder));
            }
        }
        match dialog.Show(Some(HWND(owner as *mut _))) {
            Err(error) if error.code() == ERROR_CANCELLED.to_hresult() => return Ok(None),
            shown => shown?,
        }
        let picked = dialog.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
        let path = PathBuf::from(OsString::from_wide(picked.as_wide()));
        CoTaskMemFree(Some(picked.0.cast_const().cast()));
        Ok(Some(path))
    }
}

#[cfg(not(windows))]
fn show(
    window: WebviewWindow,
    ask: &Ask,
    filter_name: &str,
) -> Result<Option<PathBuf>, tauri_plugin_dialog::Error> {
    use tauri_plugin_dialog::DialogExt;

    let dialog = window.dialog().file();
    let picked = match ask {
        Ask::Video { extensions } => {
            let extensions: Vec<_> = extensions.iter().map(String::as_str).collect();
            let dialog = dialog.add_filter(filter_name, &extensions);
            dialog.blocking_pick_file()
        }
        Ask::WhereToSave { suggested } => {
            let mut dialog = dialog.add_filter(filter_name, &["mp4"]);
            if let Some(folder) = suggested.parent() {
                dialog = dialog.set_directory(folder);
            }
            if let Some(name) = suggested.file_name() {
                dialog = dialog.set_file_name(name.to_string_lossy());
            }
            dialog.blocking_save_file()
        }
    };
    Ok(picked.map(|path| path.into_path()).transpose()?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_second_window_waits_for_the_first_to_close() {
        let first = Turn::take();
        assert!(first.is_some());
        assert!(Turn::take().is_none());
        // Being refused does not free the place of the one that is open.
        assert!(Turn::take().is_none());
        drop(first);
        assert!(Turn::take().is_some());
    }
}
