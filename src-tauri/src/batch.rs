//! The right-click path: one process, one small window, one export after the other.

use crate::clipboard;
use crate::errors::{DropCutError, Result};
use crate::export_slot::ExportSlot;
use crate::launch::Job;
use crate::line::{Lead, Line};
use crate::output;
use crate::presets;
use crate::settings;
use crate::video_encode::{self, EncodeRequest, ExportProgress, ExportState};
use crate::video_probe;
use serde::Serialize;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const BATCH_EVENT: &str = "batch";
/// How long a process with nothing to do waits for a window that never asks.
const ALONE: Duration = Duration::from_secs(20);

/// One video of the small window.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub name: String,
    pub input_bytes: u64,
    /// How big it may be in the end. Unknown until its turn comes.
    pub target_bytes: Option<u64>,
    pub progress: ExportProgress,
}

/// Everything the small window shows. It asks for this when it opens, because
/// the first export does not wait for the window to be drawn.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    /// Grows with every picture taken. The answer to the first question of the
    /// window can arrive after an event that is newer than it.
    pub revision: u64,
    pub items: Vec<Item>,
}

#[derive(Default)]
struct State {
    jobs: Vec<Job>,
    items: Vec<Item>,
    /// Where the finished files are, for the clipboard.
    outputs: Vec<PathBuf>,
    cancelled: bool,
    /// The window is closing. Whatever comes now is for the next process.
    closed: bool,
    /// The window opened, and will close this process when it is done.
    attended: bool,
    revision: u64,
}

impl State {
    fn add(&mut self, jobs: Vec<Job>) {
        for job in jobs {
            let path = Path::new(&job.input);
            self.items.push(Item {
                name: path
                    .file_name()
                    .map(|name| name.to_string_lossy().to_string())
                    .unwrap_or_default(),
                input_bytes: std::fs::metadata(path).map_or(0, |data| data.len()),
                target_bytes: None,
                progress: ExportProgress::running(
                    // Someone who cancelled does not want the late ones either.
                    if self.cancelled {
                        ExportState::Cancelled
                    } else {
                        ExportState::Queued
                    },
                    0.0,
                ),
            });
            self.jobs.push(job);
        }
    }
}

#[derive(Clone, Default)]
pub struct Batch(Arc<Mutex<State>>);

impl Batch {
    fn state(&self) -> MutexGuard<'_, State> {
        self.0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Takes what other processes left, unless the window is on its way out.
    fn collect(&self, line: &Line) -> bool {
        // All of it under one lock: a file taken while `close` runs would be lost.
        let mut state = self.state();
        if state.closed {
            return false;
        }
        let jobs = line.take_all();
        let any = !jobs.is_empty();
        state.add(jobs);
        any
    }

    fn set(&self, index: usize, progress: ExportProgress) {
        if let Some(item) = self.state().items.get_mut(index) {
            item.progress = progress;
        }
    }

    fn aim(&self, index: usize, target_bytes: u64) {
        if let Some(item) = self.state().items.get_mut(index) {
            item.target_bytes = Some(target_bytes);
        }
    }

    /// The next video nobody has touched yet.
    fn next(&self) -> Option<(usize, Job)> {
        let state = self.state();
        let index = state
            .items
            .iter()
            .position(|item| item.progress.state == ExportState::Queued)?;
        state.jobs.get(index).cloned().map(|job| (index, job))
    }

    /// Puts the videos that failed back in the line. Returns whether there were any.
    pub fn retry(&self) -> bool {
        let mut state = self.state();
        if state.closed {
            return false;
        }
        state.cancelled = false;
        let mut any = false;
        for item in &mut state.items {
            if item.progress.state == ExportState::Error {
                item.progress = ExportProgress::running(ExportState::Queued, 0.0);
                any = true;
            }
        }
        any
    }

    pub fn input(&self, index: usize) -> Option<PathBuf> {
        let state = self.state();
        state.jobs.get(index).map(|job| PathBuf::from(&job.input))
    }

    /// The finished videos, to be dragged out of the window.
    pub fn finished(&self) -> Vec<PathBuf> {
        let state = self.state();
        state
            .items
            .iter()
            .filter_map(|item| item.progress.result.as_ref())
            // One that came out too big is of no use in the chat.
            .filter(|result| result.fits())
            .map(|result| PathBuf::from(&result.output_path))
            .collect()
    }

    pub fn snapshot(&self) -> Snapshot {
        let mut state = self.state();
        state.revision += 1;
        Snapshot {
            revision: state.revision,
            items: state.items.clone(),
        }
    }

    /// What the window asks for when it opens.
    pub fn attend(&self) -> Snapshot {
        self.state().attended = true;
        self.snapshot()
    }

    /// Nobody is there to close this process: the window did not open, or has
    /// nothing to show because another process took the file.
    fn is_alone(&self) -> bool {
        let state = self.state();
        state.items.is_empty() || !state.attended
    }

    /// Stops the export that is running and gives up on the ones after it.
    pub fn cancel(&self, slot: &ExportSlot) {
        {
            let mut state = self.state();
            state.cancelled = true;
            for item in &mut state.items {
                if item.progress.state == ExportState::Queued {
                    item.progress = ExportProgress::running(ExportState::Cancelled, 0.0);
                }
            }
        }
        slot.cancel();
    }

    /// Whether the window may close now. After a yes, nothing more is taken.
    pub fn close(&self) -> bool {
        let mut state = self.state();
        let busy = state
            .items
            .iter()
            .any(|item| item.progress.state.is_running());
        state.closed = !busy;
        !busy
    }
}

/// Starts working at once, and keeps an eye on the files that come later.
pub fn start(
    app: AppHandle,
    batch: Batch,
    slot: ExportSlot,
    line: Line,
    lead: Lead,
    own: Vec<Job>,
) {
    batch.state().add(own);
    batch.collect(&line);

    // Asking the graphics card takes a moment, so it happens while the first video
    // is being read.
    std::thread::spawn(crate::ffmpeg::nvenc_works);

    std::thread::spawn({
        let (app, batch) = (app.clone(), batch.clone());
        move || {
            // Kept until the process ends: there is one leader at a time.
            let _lead = lead;
            loop {
                std::thread::sleep(Duration::from_millis(100));
                if batch.collect(&line) {
                    let _ = app.emit(BATCH_EVENT, batch.snapshot());
                }
            }
        }
    });

    std::thread::spawn(move || {
        let mut idle = Instant::now();
        loop {
            if let Some((index, job)) = batch.next() {
                let ran = catch_unwind(AssertUnwindSafe(|| {
                    run(&app, &batch, &slot, index, &job);
                }));
                if ran.is_err() {
                    // Without this the video would be on its way forever, and the
                    // window with it.
                    let failed = Err(DropCutError::Message("The export stopped".to_string()));
                    batch.set(index, ExportProgress::finished(&failed));
                    let _ = app.emit(BATCH_EVENT, batch.snapshot());
                }
                idle = Instant::now();
            } else if idle.elapsed() > ALONE && batch.is_alone() && batch.close() {
                log::warn!("Nobody was left to close this process");
                app.exit(0);
                return;
            } else {
                std::thread::sleep(Duration::from_millis(100));
            }
        }
    });
}

fn run(app: &AppHandle, batch: &Batch, slot: &ExportSlot, index: usize, job: &Job) {
    let report = |progress: ExportProgress| {
        batch.set(index, progress);
        let _ = app.emit(BATCH_EVENT, batch.snapshot());
    };
    // Out of the line, so that the window says that this video is being read.
    report(ExportProgress::running(ExportState::Encoding, 0.0));
    let outcome = slot.begin().and_then(|_guard| {
        // A cancel between two videos found nothing running.
        if batch.state().cancelled {
            return Err(DropCutError::Cancelled);
        }
        let (request, meta) = prepare(job)?;
        batch.aim(index, video_encode::target_bytes(request.target));
        let mut result = video_encode::export(app, &request, &meta, slot, &report)?;
        if result.fits() && settings::load_settings_headless().copy_when_done {
            let outputs = {
                let mut state = batch.state();
                state.outputs.push(PathBuf::from(&result.output_path));
                state.outputs.clone()
            };
            // All of them, so that one Ctrl+V sends the whole selection.
            result.copied = clipboard::copy_files(&outputs)
                .inspect_err(|error| log::warn!("Could not copy the file: {error}"))
                .is_ok();
        }
        Ok(result)
    });
    report(ExportProgress::finished(&outcome));
}

fn prepare(job: &Job) -> Result<(EncodeRequest, video_probe::VideoMetadata)> {
    let input = Path::new(&job.input);
    if !input.is_file() {
        return Err(DropCutError::FileNotFound(job.input.clone()));
    }

    let presets = presets::load_presets_headless();
    let settings = settings::load_settings_headless();
    let preset = job
        .preset_id
        .as_ref()
        .and_then(|id| presets.iter().find(|preset| &preset.id == id))
        .or_else(|| presets::main_preset(&presets, &settings.menu_preset_id))
        .ok_or_else(|| DropCutError::Message("No preset available".to_string()))?;

    let runtime = tokio::runtime::Runtime::new()
        .map_err(|e| DropCutError::Message(format!("Failed to create runtime: {e}")))?;
    let meta = runtime.block_on(video_probe::probe_video(&job.input))?;

    let output_path = output::free_output_path(
        input,
        preset.target_mi_b,
        &settings.output_filename_template,
    );
    let request = EncodeRequest {
        input_path: job.input.clone(),
        output_path: output_path.to_string_lossy().to_string(),
        target: preset.target_mi_b,
        start_seconds: 0.0,
        end_seconds: meta.duration_seconds,
        format: settings.default_format,
        keep_audio: settings.keep_audio_default,
        keep_existing: true,
    };
    Ok((request, meta))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn job(input: &str) -> Job {
        Job {
            input: input.to_string(),
            preset_id: None,
        }
    }

    #[test]
    fn a_file_that_is_gone_is_named() {
        let Err(error) = prepare(&job("no-such-video.mp4")) else {
            panic!("a missing file cannot be prepared");
        };
        assert_eq!(error.code(), "fileNotFound");
    }

    #[test]
    fn the_window_stays_while_there_is_work() {
        let batch = Batch::default();
        batch.state().add(vec![job("a.mp4"), job("b.mp4")]);
        assert_eq!(batch.snapshot().items[1].name, "b.mp4");
        assert!(!batch.close());

        batch.set(0, ExportProgress::running(ExportState::Encoding, 40.0));
        assert!(!batch.close());
        batch.cancel(&ExportSlot::default());
        assert_eq!(
            batch.snapshot().items[1].progress.state,
            ExportState::Cancelled
        );
        batch.set(0, ExportProgress::running(ExportState::Cancelled, 0.0));
        assert!(batch.close());
    }

    #[test]
    fn a_video_that_failed_can_have_another_turn() {
        let batch = Batch::default();
        batch.state().add(vec![job("a.mp4"), job("b.mp4")]);
        assert_eq!(batch.next(), Some((0, job("a.mp4"))));
        let failed = Err(DropCutError::Message("no".to_string()));
        batch.set(0, ExportProgress::finished(&failed));
        batch.set(1, ExportProgress::running(ExportState::Encoding, 5.0));
        assert_eq!(batch.next(), None);

        assert!(batch.retry());
        assert_eq!(batch.next(), Some((0, job("a.mp4"))));
        assert!(!batch.close());
        assert!(!batch.retry());
        assert_eq!(batch.input(1), Some(PathBuf::from("b.mp4")));
        assert!(batch.finished().is_empty());
    }

    #[test]
    fn a_process_that_nobody_will_close_is_noticed() {
        let batch = Batch::default();
        batch.attend();
        // The window is there, and stays hidden because it has nothing to show.
        assert!(batch.is_alone());
        batch.state().add(vec![job("a.mp4")]);
        assert!(!batch.is_alone());

        let unseen = Batch::default();
        unseen.state().add(vec![job("a.mp4")]);
        assert!(unseen.is_alone());
        // Even then, not with work left.
        assert!(!unseen.close());
    }

    #[test]
    fn a_later_picture_has_a_higher_number() {
        let batch = Batch::default();
        assert!(batch.attend().revision < batch.snapshot().revision);
    }

    #[test]
    fn a_closing_window_takes_no_more_files() {
        let line = Line::of_this_user();
        let batch = Batch::default();
        assert!(batch.close());
        assert!(!batch.collect(&line));
        assert!(!batch.retry());
    }
}
