//! Where an export goes: its name, and how the file gets there safely.
//!
//! FFmpeg used to write straight to the final name. A full disk, a cancel or a
//! crash left a broken video there, and it had already destroyed whatever file
//! the user chose to replace. Now it writes next to the target and the finished
//! file is moved into place.

use crate::errors::{DropCutError, Result};
use std::fs::{self, OpenOptions};
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const DEFAULT_TEMPLATE: &str = "{target}mb_{name}";
/// Windows allows 255 characters in a name. This leaves room for a counter and
/// the extension, so a long source name does not make the export impossible.
const MAX_STEM_CHARS: usize = 240;

/// File name, without extension, for an export of `input` at `target_mib`.
pub fn output_stem(input: &Path, target_mib: f64, template: &str) -> String {
    let source = input
        .file_stem()
        .map(|stem| stem.to_string_lossy().to_string())
        .unwrap_or_else(|| "video".to_string());
    let template = match template.trim() {
        "" => DEFAULT_TEMPLATE,
        custom => custom,
    };
    let name = template
        .replace("{target}", &format!("{}", target_mib.round() as u64))
        .replace("{name}", &source);
    let name = clean_name(&name);
    if name.is_empty() {
        "video".to_string()
    } else {
        name
    }
}

/// The template is typed by hand, so it may hold characters Windows refuses.
fn clean_name(name: &str) -> String {
    let allowed: String = name
        .chars()
        .map(|c| {
            if c.is_control() || r#"<>:"/\|?*"#.contains(c) {
                '_'
            } else {
                c
            }
        })
        .collect();

    // The limit counts UTF-16 units, and an emoji takes two.
    let mut units = 0;
    let short: String = allowed
        .chars()
        .take_while(|c| {
            units += c.len_utf16();
            units <= MAX_STEM_CHARS
        })
        .collect();
    short.trim().trim_end_matches(['.', ' ']).to_string()
}

fn numbered(folder: &Path, stem: &str, index: u32) -> PathBuf {
    folder.join(match index {
        0 => format!("{stem}.mp4"),
        _ => format!("{stem}_{index}.mp4"),
    })
}

/// First free name for an export next to its source.
pub fn free_output_path(input: &Path, target_mib: f64, template: &str) -> PathBuf {
    let folder = input.parent().unwrap_or_else(|| Path::new("."));
    let stem = output_stem(input, target_mib, template);
    (0..)
        .map(|index| numbered(folder, &stem, index))
        .find(|path| !path.exists())
        .unwrap_or_else(|| numbered(folder, &stem, 0))
}

pub fn is_same_file(a: &Path, b: &Path) -> bool {
    match (fs::canonicalize(a), fs::canonicalize(b)) {
        (Ok(a), Ok(b)) => a == b,
        _ => false,
    }
}

const TEMPORARY_PREFIX: &str = "dropcut-exporting-";
/// FFmpeg writes all the time, so a file untouched for this long has no owner.
const ABANDONED_AFTER: Duration = Duration::from_secs(60 * 60);

/// An export killed halfway cannot clean up after itself. The next one does.
fn remove_abandoned(folder: &Path) {
    let entries = fs::read_dir(folder).into_iter().flatten().flatten();
    for entry in entries {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let ours = name.starts_with(TEMPORARY_PREFIX) && name.ends_with(".mp4");
        let untouched = || {
            let modified = entry.metadata().and_then(|metadata| metadata.modified());
            modified.is_ok_and(|time| time.elapsed().is_ok_and(|age| age > ABANDONED_AFTER))
        };
        if ours && untouched() {
            let _ = fs::remove_file(entry.path());
        }
    }
}

/// An export being written. Dropping it without `commit` leaves nothing behind.
#[derive(Debug)]
pub struct StagedOutput {
    temporary: PathBuf,
    target: PathBuf,
    committed: bool,
}

impl StagedOutput {
    pub fn create(target: PathBuf) -> Result<Self> {
        let folder = target.parent().unwrap_or_else(|| Path::new("."));
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|time| time.as_millis())
            .unwrap_or_default();
        let temporary = folder.join(format!(
            "{TEMPORARY_PREFIX}{}-{stamp}.mp4",
            std::process::id()
        ));
        remove_abandoned(folder);

        // Fails now, with a clear reason, instead of after FFmpeg has started.
        OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|error| DropCutError::from_write(&error, folder))?;

        Ok(Self {
            temporary,
            target,
            committed: false,
        })
    }

    pub fn temporary(&self) -> &Path {
        &self.temporary
    }

    /// Moves the finished file into place and returns where it ended up.
    ///
    /// `replace` says that the user agreed to lose a file with this name. The
    /// target can also be open in a player by now. The export is already paid
    /// for, so it goes to the next free name instead of being thrown away.
    pub fn commit(mut self, replace: bool) -> Result<PathBuf> {
        let mut failure = std::io::Error::from(ErrorKind::AlreadyExists);
        if replace || !self.target.exists() {
            match self.move_to(&self.target.clone()) {
                Ok(()) => return Ok(self.finish(self.target.clone())),
                Err(error) => failure = error,
            }
        }

        let folder = self.target.parent().unwrap_or_else(|| Path::new("."));
        let stem = self
            .target
            .file_stem()
            .map(|stem| stem.to_string_lossy().to_string())
            .unwrap_or_else(|| "video".to_string());
        let spare = (1..1000)
            .map(|index| numbered(folder, &stem, index))
            .find(|path| !path.exists());
        if let Some(spare) = spare {
            match self.move_to(&spare) {
                Ok(()) => return Ok(self.finish(spare)),
                Err(error) => failure = error,
            }
        }
        Err(DropCutError::from_write(&failure, &self.target))
    }

    /// An antivirus often holds a new file for a moment, so one refusal is not
    /// an answer yet.
    fn move_to(&self, path: &Path) -> std::io::Result<()> {
        let mut attempt = 0;
        loop {
            match fs::rename(&self.temporary, path) {
                Ok(()) => return Ok(()),
                Err(_) if attempt < 5 => {
                    attempt += 1;
                    std::thread::sleep(Duration::from_millis(200));
                }
                Err(error) => return Err(error),
            }
        }
    }

    fn finish(&mut self, path: PathBuf) -> PathBuf {
        self.committed = true;
        path
    }
}

impl Drop for StagedOutput {
    fn drop(&mut self) {
        if self.committed {
            return;
        }
        // Windows keeps the file locked for a moment after FFmpeg is stopped.
        for _ in 0..10 {
            match fs::remove_file(&self.temporary) {
                Ok(()) => return,
                Err(error) if error.kind() == ErrorKind::NotFound => return,
                Err(_) => std::thread::sleep(Duration::from_millis(100)),
            }
        }
        log::warn!("Could not remove {}", self.temporary.display());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Folder(PathBuf);

    impl Folder {
        fn new(name: &str) -> Self {
            let path = std::env::temp_dir().join(format!("dropcut-{name}-{}", std::process::id()));
            fs::create_dir_all(&path).expect("temp folder");
            Self(path)
        }

        fn files(&self) -> Vec<String> {
            let mut names: Vec<String> = fs::read_dir(&self.0)
                .expect("folder")
                .flatten()
                .map(|entry| entry.file_name().to_string_lossy().to_string())
                .collect();
            names.sort();
            names
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn names_follow_the_template() {
        let input = Path::new("clip final.v2.mov");
        assert_eq!(output_stem(input, 20.0, ""), "20mb_clip final.v2");
        assert_eq!(
            output_stem(input, 9.75, "{name} {target}"),
            "clip final.v2 10"
        );
    }

    #[test]
    fn a_template_cannot_break_the_path() {
        let input = Path::new("clip.mp4");
        assert_eq!(output_stem(input, 20.0, r"..\{name}/a:b?"), ".._clip_a_b_");
        assert_eq!(output_stem(input, 20.0, "... "), "video");
    }

    #[test]
    fn a_very_long_name_still_fits_in_windows() {
        let input = PathBuf::from(format!("{}.mp4", "🎬".repeat(120)));
        let name = format!("{}_999.mp4", output_stem(&input, 20.0, ""));
        assert!(name.encode_utf16().count() <= 255);
    }

    #[test]
    fn a_failed_export_keeps_the_file_it_would_replace() {
        let folder = Folder::new("keep");
        let target = folder.0.join("out.mp4");
        fs::write(&target, "previous export").expect("write");

        let staged = StagedOutput::create(target.clone()).expect("staged");
        fs::write(staged.temporary(), "half a vid").expect("write");
        drop(staged);

        assert_eq!(folder.files(), ["out.mp4"]);
        assert_eq!(
            fs::read_to_string(&target).expect("read"),
            "previous export"
        );
    }

    #[test]
    fn a_finished_export_replaces_the_target() {
        let folder = Folder::new("replace");
        let target = folder.0.join("out.mp4");
        fs::write(&target, "previous export").expect("write");

        let staged = StagedOutput::create(target.clone()).expect("staged");
        fs::write(staged.temporary(), "new export").expect("write");
        assert_eq!(staged.commit(true).expect("commit"), target);

        assert_eq!(folder.files(), ["out.mp4"]);
        assert_eq!(fs::read_to_string(&target).expect("read"), "new export");
    }

    /// Two right-click exports of one video can pick the same name while they
    /// wait in the queue, when the name template has no size in it.
    #[test]
    fn an_export_nobody_confirmed_replaces_nothing() {
        let folder = Folder::new("confirm");
        let target = folder.0.join("out.mp4");
        let staged = StagedOutput::create(target.clone()).expect("staged");
        fs::write(staged.temporary(), "second export").expect("write");
        fs::write(&target, "first export").expect("write");

        assert_eq!(
            staged.commit(false).expect("commit"),
            folder.0.join("out_1.mp4")
        );
        assert_eq!(fs::read_to_string(&target).expect("read"), "first export");
    }

    #[test]
    fn leftovers_of_a_killed_export_are_removed() {
        let folder = Folder::new("leftovers");
        let old = SystemTime::now() - ABANDONED_AFTER * 2;
        for (name, modified) in [
            ("dropcut-exporting-1-1.mp4", old),
            ("dropcut-exporting-2-2.mp4", SystemTime::now()),
            ("holiday.mp4", old),
        ] {
            let file = fs::File::create(folder.0.join(name)).expect("file");
            file.set_modified(modified).expect("date");
        }
        remove_abandoned(&folder.0);
        assert_eq!(folder.files(), ["dropcut-exporting-2-2.mp4", "holiday.mp4"]);
    }

    #[test]
    fn a_missing_folder_is_reported_before_encoding() {
        let error = StagedOutput::create(PathBuf::from("no-such-folder/out.mp4"))
            .expect_err("there is no folder");
        assert_eq!(error.code(), "folderMissing");
    }

    /// Windows and macOS ignore case, so a second spelling is the same video.
    #[cfg(any(windows, target_os = "macos"))]
    #[test]
    fn another_spelling_of_the_source_is_still_the_source() {
        let folder = Folder::new("case");
        fs::write(folder.0.join("Clip.mp4"), "video").expect("write");
        assert!(is_same_file(
            &folder.0.join("Clip.mp4"),
            &folder.0.join("clip.MP4")
        ));
    }

    /// A player that holds the file open must not cost the user the export.
    #[cfg(windows)]
    #[test]
    fn a_locked_target_gets_a_new_name() {
        use std::os::windows::fs::OpenOptionsExt;
        let folder = Folder::new("locked");
        let target = folder.0.join("out.mp4");
        fs::write(&target, "previous export").expect("write");
        let _player = OpenOptions::new()
            .read(true)
            .share_mode(0)
            .open(&target)
            .expect("open");

        let staged = StagedOutput::create(target).expect("staged");
        fs::write(staged.temporary(), "new export").expect("write");
        assert_eq!(
            staged.commit(true).expect("commit"),
            folder.0.join("out_1.mp4")
        );
        assert_eq!(folder.files(), ["out.mp4", "out_1.mp4"]);
    }
}
