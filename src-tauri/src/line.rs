//! One window for everything sent from Explorer.
//!
//! Explorer starts one process per selected file. Each of them used to open a
//! window of its own, and with it a whole browser engine: ten files took ten
//! times the memory. Now every process leaves its files in a folder and tries to
//! lead. The first one does the work, and the others end as soon as it has taken
//! their files.
//!
//! Nothing stays running for this. The lead is a locked file, and Windows unlocks
//! it when the process ends, whichever way it ends.

use crate::export_queue::{is_taken, open_exclusive};
use crate::launch::Job;
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// The leader looks for files several times a second, so one that waited this
/// long was left by a process that ended badly.
const ABANDONED_AFTER: Duration = Duration::from_secs(60);
/// A leader that does not answer for this long is stuck.
const PATIENCE: Duration = Duration::from_secs(10);

#[derive(Debug, Clone)]
pub struct Line {
    folder: PathBuf,
}

/// Holding this is being the process that does the work.
#[derive(Debug)]
pub struct Lead {
    _lock: Option<File>,
}

impl Line {
    pub fn of_this_user() -> Self {
        Self::in_folder(std::env::temp_dir().join("dropcut-line"))
    }

    fn in_folder(folder: PathBuf) -> Self {
        Self { folder }
    }

    /// Leaves the jobs for whoever leads. Returns the files they are in.
    pub fn add(&self, jobs: &[Job]) -> std::io::Result<Vec<PathBuf>> {
        fs::create_dir_all(&self.folder)?;
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|time| time.as_nanos())
            .unwrap_or_default();
        jobs.iter()
            .enumerate()
            .map(|(index, job)| {
                let name = format!("{now:030}-{}-{index:04}", std::process::id());
                let written = self.folder.join(format!("{name}.part"));
                let ready = self.folder.join(format!("{name}.json"));
                fs::write(&written, serde_json::to_vec(job)?)?;
                // Renamed when complete, so nobody reads half of it.
                fs::rename(&written, &ready)?;
                Ok(ready)
            })
            .collect()
    }

    fn ready(&self) -> Vec<PathBuf> {
        let mut files: Vec<PathBuf> = fs::read_dir(&self.folder)
            .into_iter()
            .flatten()
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| path.extension().is_some_and(|kind| kind == "json"))
            .collect();
        files.sort();
        files
    }

    /// Takes every job that is waiting, in the order they came.
    pub fn take_all(&self) -> Vec<Job> {
        self.ready()
            .into_iter()
            .filter_map(|path| {
                let text = fs::read(&path).ok()?;
                // One that cannot be removed would come back in the next round.
                fs::remove_file(&path).ok()?;
                serde_json::from_slice(&text).ok()
            })
            .collect()
    }

    fn remove_abandoned(&self) {
        for entry in fs::read_dir(&self.folder).into_iter().flatten().flatten() {
            let path = entry.path();
            let is_job = path
                .extension()
                .is_some_and(|kind| kind == "json" || kind == "part");
            let old = entry
                .metadata()
                .and_then(|metadata| metadata.modified())
                .is_ok_and(|time| time.elapsed().is_ok_and(|age| age > ABANDONED_AFTER));
            if is_job && old {
                let _ = fs::remove_file(path);
            }
        }
    }

    /// Becomes the leader, or returns nothing once the leader has taken `mine`.
    ///
    /// The leader may be closing at this very moment. The files are still there
    /// then, and this process takes its place.
    pub fn lead_or_leave(&self, mine: &[PathBuf]) -> Option<Lead> {
        self.lead_within(mine, PATIENCE)
    }

    fn lead_within(&self, mine: &[PathBuf], patience: Duration) -> Option<Lead> {
        let deadline = Instant::now() + patience;
        loop {
            match open_exclusive(&self.folder.join("leader.lock")) {
                Ok(lock) => {
                    self.remove_abandoned();
                    return Some(Lead { _lock: Some(lock) });
                }
                Err(error) if is_taken(&error) => {
                    if !mine.iter().any(|path: &PathBuf| Path::exists(path)) {
                        return None;
                    }
                    if Instant::now() > deadline {
                        log::warn!("The other DropCut does not answer");
                        return Some(Lead { _lock: None });
                    }
                    std::thread::sleep(Duration::from_millis(40));
                }
                // One window for all is a comfort. Not having it must not stop
                // the export.
                Err(error) => {
                    log::warn!("Exports cannot share a window: {error}");
                    return Some(Lead { _lock: None });
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Folder(Line);

    impl Folder {
        fn new(name: &str) -> Self {
            let folder =
                std::env::temp_dir().join(format!("dropcut-line-{name}-{}", std::process::id()));
            Self(Line::in_folder(folder))
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0.folder);
        }
    }

    fn job(input: &str) -> Job {
        Job {
            input: input.to_string(),
            preset_id: None,
        }
    }

    #[test]
    fn jobs_are_taken_once_and_in_order() {
        let folder = Folder::new("order");
        let line = &folder.0;
        line.add(&[job("a"), job("b")]).expect("added");
        line.add(&[job("ç 🎬")]).expect("added");
        assert_eq!(line.take_all(), [job("a"), job("b"), job("ç 🎬")]);
        assert!(line.take_all().is_empty());
    }

    #[test]
    fn a_job_of_a_crashed_process_is_forgotten() {
        let folder = Folder::new("old");
        let line = &folder.0;
        let old = line.add(&[job("yesterday")]).expect("added");
        File::options()
            .write(true)
            .open(&old[0])
            .and_then(|file| file.set_modified(SystemTime::now() - ABANDONED_AFTER * 2))
            .expect("date");
        let mine = line.add(&[job("today")]).expect("added");
        assert!(line.lead_or_leave(&mine).is_some());
        assert_eq!(line.take_all(), [job("today")]);
    }

    #[cfg(windows)]
    #[test]
    fn the_second_process_leaves_when_its_file_is_taken() {
        let folder = Folder::new("second");
        let line = folder.0.clone();
        let first = line.add(&[job("a")]).expect("added");
        let _lead = line.lead_or_leave(&first).expect("nobody else is here");
        line.take_all();

        let second = std::thread::spawn({
            let line = line.clone();
            move || {
                let mine = line.add(&[job("b")]).expect("added");
                line.lead_or_leave(&mine).is_none()
            }
        });
        std::thread::sleep(Duration::from_millis(300));
        assert!(!second.is_finished(), "its file is still waiting");
        assert_eq!(line.take_all(), [job("b")]);
        assert!(second.join().expect("thread"));
    }

    #[cfg(windows)]
    #[test]
    fn a_file_that_came_too_late_gets_a_new_leader() {
        let folder = Folder::new("late");
        let line = folder.0.clone();
        let lead = line.lead_or_leave(&[]).expect("free");
        let mine = line.add(&[job("late")]).expect("added");
        let next = std::thread::spawn({
            let (line, mine) = (line.clone(), mine.clone());
            move || line.lead_or_leave(&mine).is_some()
        });
        std::thread::sleep(Duration::from_millis(200));
        drop(lead);
        assert!(next.join().expect("thread"));
        assert_eq!(line.take_all(), [job("late")]);
    }

    #[cfg(windows)]
    #[test]
    fn a_stuck_leader_does_not_keep_the_others_waiting() {
        let folder = Folder::new("stuck");
        let line = &folder.0;
        let _stuck = line.lead_or_leave(&[]).expect("free");
        let mine = line.add(&[job("a")]).expect("added");
        assert!(line
            .lead_within(&mine, Duration::from_millis(200))
            .is_some());
    }
}
