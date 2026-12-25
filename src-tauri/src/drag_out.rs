//! Drags finished videos out of the small window, into a chat or a folder.
//!
//! A web page cannot hand over a real file, so the shell of Windows does it, the
//! same way Explorer does when a file is dragged from a folder.

use crate::clipboard;
use std::mem::ManuallyDrop;
use std::path::{Path, PathBuf};
use std::ptr::null_mut;
use windows::core::{Result, HSTRING};
use windows::Win32::Foundation::{GlobalFree, HGLOBAL, HWND};
use windows::Win32::System::Com::{
    IDataObject, DVASPECT_CONTENT, FORMATETC, STGMEDIUM, STGMEDIUM_0, TYMED_HGLOBAL,
};
use windows::Win32::System::Ole::{
    IDropSource, OleInitialize, OleUninitialize, CF_HDROP, DROPEFFECT_COPY, DROPEFFECT_NONE,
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

/// How a program asks for a list of files.
const FILES: FORMATETC = FORMATETC {
    cfFormat: CF_HDROP.0,
    ptd: null_mut(),
    dwAspect: DVASPECT_CONTENT.0,
    lindex: -1,
    tymed: TYMED_HGLOBAL.0 as u32,
};

/// The files as the shell hands them over, which is what draws them under the
/// mouse, and also as a plain list, the only one that browsers and chats read.
///
/// SAFETY: needs `OleInitialize` on this thread.
unsafe fn data_of(items: &[Item], paths: &[PathBuf]) -> Result<IDataObject> {
    let ids: Vec<*const ITEMIDLIST> = items.iter().map(|item| item.0).collect();
    let data: IDataObject = SHCreateDataObject(None, Some(&ids), None)?;
    let list = HGLOBAL(clipboard::file_list(paths)?);
    let medium = STGMEDIUM {
        tymed: TYMED_HGLOBAL.0 as u32,
        u: STGMEDIUM_0 { hGlobal: list },
        pUnkForRelease: ManuallyDrop::new(None),
    };
    // It owns the list once it accepts it, and only then.
    if let Err(error) = data.SetData(&FILES, &medium, true) {
        let _ = GlobalFree(Some(list));
        return Err(error);
    }
    Ok(data)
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
    // SAFETY: `items` outlives the data object, and the initialization is undone
    // after the object is gone.
    unsafe {
        OleInitialize(None)?;
        let effect = data_of(&items, paths).and_then(|data| {
            SHDoDragDrop(Some(window), &data, None::<&IDropSource>, DROPEFFECT_COPY)
        });
        OleUninitialize();
        Ok(effect? != DROPEFFECT_NONE)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_browser_finds_the_list_of_files() {
        let path = std::env::temp_dir().join(format!("dropcut-drag-{}.mp4", std::process::id()));
        std::fs::write(&path, "x").unwrap();
        let paths = [path.clone()];
        let items = [Item::new(&path).unwrap()];
        // SAFETY: the same steps as `drag`, without the mouse.
        unsafe {
            OleInitialize(None).unwrap();
            let data = data_of(&items, &paths).unwrap();
            let asked = data.QueryGetData(&FILES);
            drop(data);
            OleUninitialize();
            assert!(asked.is_ok(), "{asked:?}");
        }
        let _ = std::fs::remove_file(path);
    }
}
