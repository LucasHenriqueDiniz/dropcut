//! Makes exports of different DropCut processes take turns.
//!
//! The files of a right-click already come out one by one, see `line`. The editor
//! is a process of its own, and two FFmpeg would each ask for every core.

use crate::errors::Result;
use crate::export_slot::ExportSlot;
use std::fs::{File, OpenOptions};
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Holding this is holding the turn. Windows closes the file, and so passes the
/// turn on, even when the process crashes.
#[derive(Debug)]
pub struct Turn {
    _lock: Option<File>,
}

fn lock_path() -> PathBuf {
    std::env::temp_dir().join("dropcut-export.lock")
}

/// Waits for the exports that came first. `on_wait` runs once if there are any.
pub fn wait_for_turn(slot: &ExportSlot, on_wait: impl FnOnce()) -> Result<Turn> {
    wait_for_lock(&lock_path(), slot, on_wait)
}

fn wait_for_lock(path: &Path, slot: &ExportSlot, on_wait: impl FnOnce()) -> Result<Turn> {
    let mut on_wait = Some(on_wait);
    loop {
        slot.check_cancelled()?;
        match open_exclusive(path) {
            Ok(lock) => return Ok(Turn { _lock: Some(lock) }),
            Err(error) if is_taken(&error) => {
                if let Some(notify) = on_wait.take() {
                    notify();
                }
                std::thread::sleep(Duration::from_millis(300));
            }
            // Taking turns is a courtesy. Not being able to must not stop the export.
            Err(error) => {
                log::warn!("Exports cannot take turns: {error}");
                return Ok(Turn { _lock: None });
            }
        }
    }
}

pub(crate) fn open_exclusive(path: &Path) -> std::io::Result<File> {
    let mut options = OpenOptions::new();
    options.write(true).create(true).truncate(false);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        options.share_mode(0);
    }
    options.open(path)
}

pub(crate) fn is_taken(error: &std::io::Error) -> bool {
    const ERROR_SHARING_VIOLATION: i32 = 32;
    cfg!(windows) && error.raw_os_error() == Some(ERROR_SHARING_VIOLATION)
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;

    #[test]
    fn the_second_export_waits_for_the_first() {
        let path = std::env::temp_dir().join(format!("dropcut-turn-{}.lock", std::process::id()));
        let slot = ExportSlot::default();
        let first = wait_for_lock(&path, &slot, || panic!("nobody is ahead")).expect("turn");

        let waited = Arc::new(AtomicBool::new(false));
        let second = std::thread::spawn({
            let (path, slot, waited) = (path.clone(), slot.clone(), Arc::clone(&waited));
            move || wait_for_lock(&path, &slot, || waited.store(true, Ordering::SeqCst)).is_ok()
        });
        std::thread::sleep(Duration::from_millis(500));
        assert!(waited.load(Ordering::SeqCst));
        assert!(!second.is_finished());

        drop(first);
        assert!(second.join().expect("thread"));
        let _ = std::fs::remove_file(path);
    }
}
