//! Writes the small JSON files that keep the choices of the user.
//!
//! Every right-click is a process of its own, and all of them read these files.
//! Writing in place left a moment with an empty file: whoever read it then got
//! the defaults, and could save them over the real choices.

use crate::errors::{DropCutError, Result};
use serde::Serialize;
use std::fs;
use std::path::Path;
use std::time::Duration;

pub fn save_json<T: Serialize + ?Sized>(path: &Path, value: &T) -> Result<()> {
    let failed = |error: std::io::Error| DropCutError::from_write(&error, path);
    let content = serde_json::to_string_pretty(value)
        .map_err(|error| DropCutError::Message(error.to_string()))?;

    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder).map_err(failed)?;
    }
    let draft = path.with_extension(format!("{}.tmp", std::process::id()));
    fs::write(&draft, content).map_err(failed)?;

    // Windows refuses for as long as another process has the old file open.
    let mut attempt = 0;
    while let Err(error) = fs::rename(&draft, path) {
        attempt += 1;
        if attempt > 10 {
            let _ = fs::remove_file(&draft);
            return Err(failed(error));
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};

    #[test]
    fn a_reader_never_sees_half_a_file() {
        let folder = std::env::temp_dir().join(format!("dropcut-store-{}", std::process::id()));
        let path = folder.join("nested").join("settings.json");
        let value = vec!["a long enough list to take more than one write"; 400];
        save_json(&path, &value).expect("first save");

        let done = AtomicBool::new(false);
        std::thread::scope(|scope| {
            scope.spawn(|| {
                while !done.load(Ordering::SeqCst) {
                    let text = fs::read_to_string(&path).expect("read");
                    let read: Vec<String> = serde_json::from_str(&text).expect("whole file");
                    assert_eq!(read.len(), 400);
                }
            });
            for _ in 0..100 {
                save_json(&path, &value).expect("save");
            }
            done.store(true, Ordering::SeqCst);
        });
        let left = fs::read_dir(path.parent().expect("folder"))
            .expect("folder")
            .count();
        assert_eq!(left, 1, "no draft may stay behind");
        let _ = fs::remove_dir_all(folder);
    }
}
