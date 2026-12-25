//! Drags finished videos out of the small window, into a chat or a folder.
//!
//! A web page cannot hand over a real file, so the shell of Windows does it, the
//! same way Explorer does when a file is dragged from a folder.

use std::path::{Path, PathBuf};
use windows::core::{Result, HSTRING};
use windows::Win32::Foundation::HWND;
use windows::Win32::System::Com::IDataObject;
use windows::Win32::System::Ole::{
    IDropSource, OleInitialize, OleUninitialize, DROPEFFECT_COPY, DROPEFFECT_NONE,
};
use windows::Win32::UI::Shell::Common::ITEMIDLIST;
use windows::Win32::UI::Shell::{ILCreateFromPathW, ILFree, SHCreateDataObject, SHDoDragDrop};

/// What Windows calls a file inside the shell. Freed when it goes away.
struct Item(*const ITEMIDLIST);

impl Item {
    fn new(path: &Path) -> Option<Self> {
        // SAFETY: the text lives for the whole call. Null means there is no such file.
        let id = unsafe { ILCreateFromPathW(&HSTRING::from(path.as_os_str())) };
        (!id.is_null()).then_some(Self(id))
    }
}

impl Drop for Item {
    fn drop(&mut self) {
        // SAFETY: it came from `ILCreateFromPathW` and nobody else frees it.
        unsafe { ILFree(Some(self.0)) };
    }
}

/// Follows the mouse until the button is let go. Only on the thread of the window,
/// and with the button already down. Returns whether somebody took the files.
///
/// They are always copied: a folder that moved them would leave the history of
/// DropCut pointing at nothing.
pub fn drag(window: HWND, paths: &[PathBuf]) -> Result<bool> {
    let items: Vec<Item> = paths.iter().filter_map(|path| Item::new(path)).collect();
    if items.is_empty() {
        return Ok(false);
    }
    let ids: Vec<*const ITEMIDLIST> = items.iter().map(|item| item.0).collect();
    // SAFETY: `items` outlives the data object, and every initialization is undone.
    unsafe {
        OleInitialize(None)?;
        let effect =
            SHCreateDataObject::<_, IDataObject>(None, Some(&ids), None).and_then(|data| {
                SHDoDragDrop(Some(window), &data, None::<&IDropSource>, DROPEFFECT_COPY)
            });
        OleUninitialize();
        Ok(effect? != DROPEFFECT_NONE)
    }
}
