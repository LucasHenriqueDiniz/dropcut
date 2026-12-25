use crate::errors::{DropCutError, Result};
use crate::export_queue;
use crate::export_slot::ExportSlot;
use crate::ffmpeg::{self, EncodeParams};
use crate::frame::{FrameShape, FrameSize};
use crate::history::{self, RecordHistoryInput};
use crate::output::{self, StagedOutput};
use crate::quality::{self, EncoderHint, QualityPlan, SourceLimits};
use crate::video_probe::VideoMetadata;
use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use tauri::{AppHandle, Emitter};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

/// Rate control is an average, so a complex clip can still land over the limit.
/// Measure and re-encode until it fits, but cap the passes — each one costs a
/// full encode, and past this point the correction is chasing noise.
const MAX_SIZE_PASSES: u32 = 3;
/// How far under the target a correction pass aims, so it does not need a third.
const RETRY_UNDERSHOOT: f64 = 0.96;
/// The first pass owns most of the bar; the rest is left for the size fix-ups so
/// progress never jumps backwards when a correction is needed.
const FIRST_PASS_PROGRESS_SPAN: f32 = 85.0;

<<<<<<< HEAD
pub const PROGRESS_EVENT: &str = "encode-progress";
=======
>>>>>>> origin/master
const X264: &str = "libx264";
const NVENC: &str = "h264_nvenc";

#[derive(Debug, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct EncodeRequest {
    pub input_path: String,
    pub output_path: String,
    /// Nominal size limit in MiB (10, 20, 50, 500...). Everything else about the
    /// encode is derived from this — see `quality`.
    pub target: f64,
    pub start_seconds: f64,
    pub end_seconds: f64,
    /// Aspect handling: original / landscape / vertical. A content choice, not
    /// a quality knob, which is why it survives as an input.
    pub format: String,
    /// Whether the clip keeps its sound at all. The bitrate is never the user's
    /// to pick; it is whatever the size budget can spare.
    pub keep_audio: bool,
}

/// What the interface is told while an export runs. The state is a field of its
/// own: it used to be guessed from words inside a message that also carries the
/// file name, so exporting `error.mp4` was announced as a failure.
#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ExportProgress {
    pub state: ExportState,
    pub progress: f32,
    pub result: Option<ExportResult>,
    pub error: Option<ExportFailure>,
}

#[derive(Debug, Serialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ExportState {
    /// Another DropCut export is running on this PC.
    Queued,
    Encoding,
    /// The file came out over the target and is being encoded again.
    Adjusting,
    Done,
    Error,
    Cancelled,
}

#[derive(Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub output_path: String,
    pub output_bytes: u64,
    /// The limit that was asked for. The output can be larger when the clip is
    /// too long for it, and the interface has to say so.
    pub target_bytes: u64,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ExportFailure {
    pub code: &'static str,
    pub message: String,
}

impl ExportProgress {
    pub fn running(state: ExportState, progress: f32) -> Self {
        Self {
            state,
            progress,
            result: None,
            error: None,
        }
    }

    pub fn finished(outcome: &Result<ExportResult>) -> Self {
        match outcome {
            Ok(result) => Self {
                state: ExportState::Done,
                progress: 100.0,
                result: Some(result.clone()),
                error: None,
            },
            Err(DropCutError::Cancelled) => Self::running(ExportState::Cancelled, 0.0),
            Err(error) => Self {
                state: ExportState::Error,
                progress: 0.0,
                result: None,
                error: Some(ExportFailure {
                    code: error.code(),
                    message: error.to_string(),
                }),
            },
        }
    }
}

type Report<'a> = &'a dyn Fn(ExportProgress);

struct EncodeJob {
    request: EncodeRequest,
    plan: QualityPlan,
    frame: FrameSize,
    meta: VideoMetadata,
    encoder: String,
    /// Hard ceiling the finished file must respect, in bytes.
    target_bytes: u64,
}

impl EncodeJob {
<<<<<<< HEAD
    fn params(&self, output: &Path) -> EncodeParams {
        EncodeParams {
            input_path: self.request.input_path.clone(),
            output_path: output.to_string_lossy().to_string(),
=======
    fn params(&self) -> EncodeParams {
        EncodeParams {
            input_path: self.request.input_path.clone(),
            output_path: self.output_path.clone(),
>>>>>>> origin/master
            start_seconds: self.request.start_seconds,
            end_seconds: self.request.end_seconds,
            bitrate_kbps: self.plan.video_kbps,
            audio_kbps: self.plan.audio_kbps,
            audio_channels: self.plan.audio_channels,
            audio_sample_rate: self.plan.audio_sample_rate,
            frame: self.frame,
            video_index: self.meta.video_index,
            audio_index: self.meta.audio_index,
            is_hdr: self.meta.is_hdr,
            encoder: self.encoder.clone(),
            max_fps: self.plan.fps,
            speed_quality: self.plan.speed_quality,
        }
    }
}

<<<<<<< HEAD
=======
pub fn emit_encode_progress(app: &AppHandle, status: impl Into<String>, progress: f32) {
    emit_encode_stage(app, "", status, progress);
}

pub fn emit_encode_stage(
    app: &AppHandle,
    stage: impl Into<String>,
    status: impl Into<String>,
    progress: f32,
) {
    let _ = app.emit(
        "encode-progress",
        EncodeProgress {
            status: status.into(),
            progress,
            stage: stage.into(),
        },
    );
}

>>>>>>> origin/master
fn resolve_video_encoder(hint: EncoderHint) -> String {
    if hint == EncoderHint::Gpu && ffmpeg::nvenc_works() {
        return NVENC.to_string();
    }
    // NVENC needs far more bits than x264 to look the same, so a tight budget
    // always goes to the CPU even when a GPU is sitting right there.
    X264.to_string()
<<<<<<< HEAD
=======
}

fn get_unique_output_path(input_path: &str, prefix: &str) -> PathBuf {
    let path = Path::new(input_path);
    let folder = path.parent().unwrap_or_else(|| Path::new("."));
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("output");

    let mut counter = 1;
    loop {
        let filename = if counter == 1 {
            format!("{}_{}.mp4", prefix, stem)
        } else {
            format!("{}_{}_{}.mp4", prefix, stem, counter)
        };
        let full_path = folder.join(filename);
        if !full_path.exists() {
            return full_path;
        }
        counter += 1;
    }
>>>>>>> origin/master
}

/// Turns a request into concrete encoder settings. Shared by the windowed and
/// the background (context menu) entry points so both honour the size limit
/// the same way.
fn plan_encode(request: &EncodeRequest, meta: &VideoMetadata) -> EncodeJob {
    let target_mib = request.target.max(0.1);
    let duration = request.end_seconds - request.start_seconds;

    let shape = FrameShape::new(&request.format, meta.width, meta.height);
    let source = SourceLimits::new(&shape, meta.fps);
    // A silent source has no track to pay for; its share goes to the picture.
    let keep_audio = request.keep_audio && meta.has_audio;
    let plan = quality::plan_quality(target_mib, duration, keep_audio, source);
<<<<<<< HEAD
=======

    let prefix = format!("{}mb", target_mib.round() as u64);
    let output_path = request
        .output_path
        .as_ref()
        .map(PathBuf::from)
        .unwrap_or_else(|| get_unique_output_path(&request.input_path, &prefix));
>>>>>>> origin/master

    EncodeJob {
        frame: shape.size_for(plan.height),
        meta: meta.clone(),
        encoder: resolve_video_encoder(plan.encoder_hint),
        plan,
        target_bytes: (target_mib * 1024.0 * 1024.0) as u64,
        request: request.clone(),
    }
}

/// Runs one export from start to finish, reporting to the interface. Blocks, so
/// call it from a thread of its own.
pub fn export(app: &AppHandle, request: EncodeRequest, meta: VideoMetadata, slot: &ExportSlot) {
    let report = |progress: ExportProgress| {
        let _ = app.emit(PROGRESS_EVENT, progress);
    };
    let duration_seconds = request.end_seconds - request.start_seconds;
    let input_path = request.input_path.clone();
    let outcome = run_export(&request, &meta, slot, &report);

    if let Ok(result) = &outcome {
        if let Err(error) = history::record_success(
            app,
            RecordHistoryInput {
                input_path,
                output_path: result.output_path.clone(),
                duration_seconds,
            },
        ) {
            log::warn!("Failed to record export history: {error}");
        }
    }
    if let Err(error) = &outcome {
        log::warn!("Export ended without a file: {error}");
    }
    report(ExportProgress::finished(&outcome));
}

fn validate(request: &EncodeRequest) -> Result<PathBuf> {
    let input = Path::new(&request.input_path);
    if !input.is_file() {
        return Err(DropCutError::FileNotFound(request.input_path.clone()));
    }
    let numbers = [request.start_seconds, request.end_seconds, request.target];
    if numbers.iter().any(|value| !value.is_finite())
        || request.start_seconds < 0.0
        || request.end_seconds <= request.start_seconds
        || request.target <= 0.0
    {
        return Err(DropCutError::Message(
            "The start, end or target size of this export is not valid".to_string(),
        ));
    }

    let target = PathBuf::from(&request.output_path);
    if output::is_same_file(input, &target) {
        return Err(DropCutError::ReplacesSource);
    }
    Ok(target)
}

/// The bitrate a correction pass should use, or `None` when the file already
/// fits or when the floor means another pass would produce the same file.
fn corrected_bitrate(current_kbps: i32, actual_bytes: u64, target_bytes: u64) -> Option<i32> {
    if actual_bytes <= target_bytes || actual_bytes == 0 {
        return None;
    }

    let ratio = target_bytes as f64 / actual_bytes as f64;
    let corrected = ((current_kbps as f64 * ratio * RETRY_UNDERSHOOT) as i32)
        .max(quality::MIN_VIDEO_BITRATE_KBPS);

    (corrected < current_kbps).then_some(corrected)
}

<<<<<<< HEAD
fn run_export(
    request: &EncodeRequest,
    meta: &VideoMetadata,
    slot: &ExportSlot,
    report: Report,
) -> Result<ExportResult> {
    let ffmpeg = ffmpeg::resolve_ffmpeg_path().ok_or(DropCutError::FfmpegNotFound)?;
    let target = validate(request)?;
    report(ExportProgress::running(ExportState::Encoding, 0.0));

    let _turn = export_queue::wait_for_turn(slot, || {
        report(ExportProgress::running(ExportState::Queued, 0.0));
    })?;

    let job = plan_encode(request, meta);
    let staged = StagedOutput::create(target)?;
    let mut params = job.params(staged.temporary());

    let first_pass = ProgressPhase {
        state: ExportState::Encoding,
        start: 0.0,
        span: FIRST_PASS_PROGRESS_SPAN,
    };
    match run_ffmpeg(&ffmpeg, &params, slot, report, first_pass) {
        // The card can still refuse: a recorder may hold its last session, or the
        // driver may be too old. The CPU always works.
        Err(DropCutError::Message(error)) if params.encoder == NVENC => {
            log::warn!("NVENC failed, falling back to x264: {error}");
            params.encoder = X264.to_string();
            run_ffmpeg(&ffmpeg, &params, slot, report, first_pass)?;
=======
fn execute_ffmpeg_pipeline(app: &AppHandle, job: EncodeJob) -> Result<()> {
    let ffmpeg =
        ffmpeg::resolve_ffmpeg_path().ok_or(crate::errors::DropCutError::FfmpegNotFound)?;
    let mut params = job.params();
    let request = job.request;
    let output_path = job.output_path;

    let first_pass = ProgressPhase {
        stage: "encoding",
        start: 0.0,
        span: FIRST_PASS_PROGRESS_SPAN,
    };
    let result = run_ffmpeg(app, &ffmpeg, &params, job.control.as_ref(), first_pass);
    let cancelled = job
        .control
        .as_ref()
        .is_some_and(|control| control.cancel_requested.load(Ordering::Relaxed));
    match result {
        // The card can still refuse: a recorder may hold its last session, or the
        // driver may be too old. The CPU always works.
        Err(error) if params.encoder == NVENC && !cancelled => {
            log::warn!("NVENC failed, falling back to x264: {error}");
            params.encoder = X264.to_string();
            run_ffmpeg(app, &ffmpeg, &params, job.control.as_ref(), first_pass)?;
>>>>>>> origin/master
        }
        other => other?,
    }

    // Converge on the target instead of accepting whatever the first pass gave.
    let correction_span = (100.0 - FIRST_PASS_PROGRESS_SPAN) / (MAX_SIZE_PASSES - 1) as f32;
    for pass in 1..MAX_SIZE_PASSES {
        let actual_bytes = file_size(staged.temporary())?;
        let Some(corrected) =
            corrected_bitrate(params.bitrate_kbps, actual_bytes, job.target_bytes)
        else {
            break;
        };

        log::info!(
            "Pass {pass}: output {actual_bytes} B exceeded target {} B; re-encoding at {corrected} kbps",
            job.target_bytes
        );
        params.bitrate_kbps = corrected;
        run_ffmpeg(
            &ffmpeg,
            &params,
            slot,
            report,
            ProgressPhase {
                state: ExportState::Adjusting,
                start: FIRST_PASS_PROGRESS_SPAN + correction_span * (pass - 1) as f32,
                span: correction_span,
            },
        )?;
    }

    let output_bytes = file_size(staged.temporary())?;
    if output_bytes > job.target_bytes {
        log::warn!(
            "Output {output_bytes} B exceeds target {} B and cannot get any smaller",
            job.target_bytes
        );
    }
    slot.check_cancelled()?;
    let output_path = staged.commit()?;
    Ok(ExportResult {
        output_path: output_path.to_string_lossy().to_string(),
        output_bytes,
        target_bytes: job.target_bytes,
    })
}

fn file_size(path: &Path) -> Result<u64> {
    std::fs::metadata(path)
        .map(|metadata| metadata.len())
        .map_err(|error| DropCutError::Message(format!("The export left no file: {error}")))
}

/// Where one FFmpeg pass sits on the single, always-forward progress bar.
#[derive(Clone, Copy)]
struct ProgressPhase {
    state: ExportState,
    start: f32,
    span: f32,
}

/// Runs one FFmpeg pass, streaming progress and honouring cancellation.
fn run_ffmpeg(
    ffmpeg: &Path,
    params: &EncodeParams,
    slot: &ExportSlot,
    report: Report,
    phase: ProgressPhase,
) -> Result<()> {
    slot.check_cancelled()?;
    report(ExportProgress::running(phase.state, phase.start));

    let mut command = Command::new(ffmpeg);
    command
        .args(ffmpeg::build_encode_command(params))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);

    let mut child = command
        .spawn()
        .map_err(|e| DropCutError::Message(format!("Failed to spawn FFmpeg: {e}")))?;
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    slot.attach(child);

    // Read on its own thread: a full pipe would freeze FFmpeg halfway.
    let stderr_thread = thread::spawn(move || {
        let mut text = Vec::new();
        if let Some(mut stderr) = stderr {
            let _ = stderr.read_to_end(&mut text);
        }
        String::from_utf8_lossy(&text).to_string()
    });

    let total_seconds = (params.end_seconds - params.start_seconds).max(0.001);
    for line in stdout
        .into_iter()
        .flat_map(|stdout| BufReader::new(stdout).lines())
        .map_while(std::result::Result::ok)
    {
        if let Some(seconds) = parse_ffmpeg_progress_seconds(&line) {
            let ratio = (seconds / total_seconds).clamp(0.0, 1.0) as f32;
            report(ExportProgress::running(
                phase.state,
                phase.start + ratio * phase.span,
            ));
        }
    }

    let status = slot.wait()?;
    let stderr = stderr_thread.join().unwrap_or_default();
    slot.check_cancelled()?;
    if status.success() {
        return Ok(());
    }
    Err(explain_failure(status.code(), &stderr))
}

/// FFmpeg writes pages of text when it fails. Only the end says why.
fn explain_failure(code: Option<i32>, stderr: &str) -> DropCutError {
    if stderr.contains("No space left on device") {
        return DropCutError::DiskFull;
    }
    let reason: Vec<&str> = stderr
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .collect();
    let tail = reason[reason.len().saturating_sub(4)..].join("\n");
    DropCutError::Message(format!("FFmpeg stopped ({}). {tail}", code.unwrap_or(-1)))
}

fn parse_ffmpeg_progress_seconds(line: &str) -> Option<f64> {
    let (key, value) = line.split_once('=')?;
    match key {
        "out_time_us" | "out_time_ms" => value.parse::<f64>().ok().map(|time| time / 1_000_000.0),
        "out_time" => parse_hms_seconds(value),
        _ => None,
    }
}

fn parse_hms_seconds(value: &str) -> Option<f64> {
    let mut parts = value.split(':');
    let hours = parts.next()?.parse::<f64>().ok()?;
    let minutes = parts.next()?.parse::<f64>().ok()?;
    let seconds = parts.next()?.parse::<f64>().ok()?;
    Some(hours * 3600.0 + minutes * 60.0 + seconds)
}

/// Encodes generated clips with the FFmpeg that ships in the installer. These
/// are the checks that reading the arguments cannot give: what the file is.
#[cfg(all(test, windows))]
mod real_ffmpeg_tests {
    use super::*;
    use crate::video_probe::probe_video;
    use std::path::PathBuf;

    struct Workspace(PathBuf);

    impl Workspace {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("dropcut-{name}-{}", std::process::id()));
            std::fs::create_dir_all(&dir).expect("temp folder");
            Self(dir)
        }

        fn path(&self, name: &str) -> String {
            self.0.join(name).to_string_lossy().to_string()
        }

        /// Makes a clip from FFmpeg arguments and returns its path.
        fn clip(&self, name: &str, args: &str) -> String {
            let path = self.path(name);
            run(args.split_whitespace().chain([path.as_str()]));
            path
        }
    }

    impl Drop for Workspace {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn run<'a>(args: impl IntoIterator<Item = &'a str>) {
        let ffmpeg = ffmpeg::resolve_ffmpeg_path().expect("bundled FFmpeg");
        let output = Command::new(ffmpeg)
            .args(["-hide_banner", "-loglevel", "error", "-y"])
            .args(args)
            .output()
            .expect("FFmpeg starts");
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
    }

    fn probe(path: &str) -> VideoMetadata {
        tokio::runtime::Runtime::new()
            .expect("runtime")
            .block_on(probe_video(path))
            .expect("the file can be read")
    }

    /// One value straight from FFprobe, for what the app does not keep.
    fn field(path: &str, entry: &str) -> String {
        let ffprobe = ffmpeg::resolve_ffprobe_path().expect("bundled FFprobe");
        let output = Command::new(ffprobe)
            .args(["-v", "error", "-show_entries", entry])
            .args(["-of", "default=nw=1:nk=1", path])
            .output()
            .expect("FFprobe starts");
        String::from_utf8_lossy(&output.stdout).trim().to_string()
    }

<<<<<<< HEAD
    fn request(input: &str, output: &str, target: f64, seconds: f64) -> EncodeRequest {
        EncodeRequest {
            input_path: input.to_string(),
            output_path: output.to_string(),
            target,
            start_seconds: 0.0,
            end_seconds: seconds,
            format: "original".to_string(),
            keep_audio: true,
        }
    }

    /// A whole export, exactly as the app runs it.
=======
    /// The first pass, exactly as the app plans it.
>>>>>>> origin/master
    fn export(work: &Workspace, input: &str, target: f64, format: &str) -> (String, VideoMetadata) {
        let meta = probe(input);
        let output = work.path("out.mp4");
        let request = EncodeRequest {
            input_path: input.to_string(),
<<<<<<< HEAD
            output_path: output.clone(),
=======
            output_path: Some(output.clone()),
>>>>>>> origin/master
            target,
            start_seconds: 0.0,
            end_seconds: meta.duration_seconds,
            format: format.to_string(),
            keep_audio: true,
        };
<<<<<<< HEAD
        let exported =
            run_export(&request, &meta, &ExportSlot::default(), &|_| {}).expect("the export works");
        assert_eq!(exported.output_path, output);
        assert!(
            exported.output_bytes <= exported.target_bytes,
            "{exported:?} is over the target"
=======
        let args = ffmpeg::build_encode_command(&plan_encode(&request, &meta, None).params());
        run(args.iter().map(String::as_str));
        let size = file_size(&output).expect("output exists");
        assert!(
            size as f64 <= target * 1024.0 * 1024.0,
            "{size} B is over {target} MiB"
>>>>>>> origin/master
        );
        let result = probe(&output);
        (output, result)
    }

    #[test]
    fn full_hd_stays_full_hd() {
        let work = Workspace::new("fullhd");
        let clip = work.clip(
            "clip.mp4",
            "-f lavfi -i testsrc2=s=1920x1080:r=30:d=2 -f lavfi -i sine=d=2 -c:v libx264 -preset ultrafast -pix_fmt yuv420p",
        );
        let (_, out) = export(&work, &clip, 10.0, "original");
        assert_eq!((out.width, out.height), (1920, 1080));
        assert!(out.has_audio);
    }

    #[test]
<<<<<<< HEAD
    fn a_file_named_like_an_error_is_still_a_success() {
        let work = Workspace::new("name");
        let clip = work.clip(
            "error failed cancelled.mp4",
            "-f lavfi -i testsrc2=s=320x240:r=30:d=1 -c:v libx264 -preset ultrafast -pix_fmt yuv420p",
        );
        let meta = probe(&clip);
        let output = work.path("20mb_error failed cancelled.mp4");
        let outcome = run_export(
            &request(&clip, &output, 20.0, 1.0),
            &meta,
            &ExportSlot::default(),
            &|_| {},
        );
        assert_eq!(ExportProgress::finished(&outcome).state, ExportState::Done);
    }

    /// Windows treats both spellings as one file, and FFmpeg does not: it opened
    /// the source for writing and destroyed it.
    #[test]
    fn the_source_is_never_overwritten() {
        let work = Workspace::new("source");
        let clip = work.clip(
            "Clip.mp4",
            "-f lavfi -i testsrc2=s=320x240:r=30:d=1 -c:v libx264 -preset ultrafast -pix_fmt yuv420p",
        );
        let before = std::fs::read(&clip).expect("source");
        let outcome = run_export(
            &request(&clip, &work.path("clip.mp4"), 20.0, 1.0),
            &probe(&clip),
            &ExportSlot::default(),
            &|_| {},
        );
        assert!(matches!(outcome, Err(DropCutError::ReplacesSource)));
        assert_eq!(std::fs::read(&clip).expect("source"), before);
    }

    #[test]
    fn cancelling_stops_ffmpeg_and_leaves_no_file() {
        let work = Workspace::new("cancel");
        let clip = work.clip(
            "clip.mp4",
            "-f lavfi -i testsrc2=s=1920x1080:r=60:d=30 -c:v libx264 -preset ultrafast -pix_fmt yuv420p",
        );
        let meta = probe(&clip);
        let slot = ExportSlot::default();
        let _guard = slot.begin().expect("free");
        let outcome = run_export(
            &request(&clip, &work.path("out.mp4"), 10.0, 30.0),
            &meta,
            &slot,
            &|progress| {
                if progress.progress > 2.0 {
                    slot.cancel();
                }
            },
        );
        assert!(
            matches!(outcome, Err(DropCutError::Cancelled)),
            "{outcome:?}"
        );
        let left: Vec<_> = std::fs::read_dir(&work.0)
            .expect("folder")
            .flatten()
            .map(|entry| entry.file_name())
            .collect();
        assert_eq!(left, ["clip.mp4"]);
    }

    /// 100 KB for five minutes of noise cannot be done. The file may be larger,
    /// but the result has to admit it.
    #[test]
    fn an_impossible_target_is_reported() {
        let work = Workspace::new("impossible");
        let clip = work.clip(
            "noise.mp4",
            "-f lavfi -i nullsrc=s=320x180:r=15:d=300,geq=random(1)*255:128:128 -c:v libx264 -preset ultrafast -crf 40 -pix_fmt yuv420p",
        );
        let exported = run_export(
            &request(&clip, &work.path("out.mp4"), 0.1, 300.0),
            &probe(&clip),
            &ExportSlot::default(),
            &|_| {},
        )
        .expect("it still exports");
        assert!(
            exported.output_bytes > exported.target_bytes,
            "{exported:?}"
        );
    }

    #[test]
=======
>>>>>>> origin/master
    fn aspect_buttons_change_the_aspect() {
        let work = Workspace::new("aspect");
        let clip = work.clip(
            "clip.mp4",
            "-f lavfi -i testsrc2=s=1280x720:r=30:d=1 -c:v libx264 -preset ultrafast -pix_fmt yuv420p",
        );
        let (_, vertical) = export(&work, &clip, 10.0, "vertical");
        assert_eq!((vertical.width, vertical.height), (1080, 1920));
        let (_, landscape) = export(&work, &clip, 10.0, "landscape");
        assert_eq!((landscape.width, landscape.height), (1280, 720));
    }

    #[test]
    fn hdr_and_ten_bit_become_plain_h264() {
        let work = Workspace::new("hdr");
        for (name, color) in [
            (
                "hdr.mp4",
                "colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc:",
            ),
            (
                "hlg.mp4",
                "colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc:",
            ),
            ("ten-bit.mp4", ""),
        ] {
            let clip = work.clip(
                name,
                &format!(
                    "-f lavfi -i testsrc2=s=1280x720:r=30:d=1 -c:v libx265 -preset ultrafast -pix_fmt yuv420p10le -x265-params {color}log-level=error"
                ),
            );
            assert_eq!(probe(&clip).is_hdr, !color.is_empty(), "{name}");
            let (path, _) = export(&work, &clip, 10.0, "original");
            assert_eq!(field(&path, "stream=pix_fmt"), "yuv420p", "{name}");
            assert_eq!(field(&path, "stream=codec_name"), "h264", "{name}");
            assert!(
                !field(&path, "stream=color_transfer").contains("2084"),
                "{name}"
            );
        }
    }

    #[test]
    fn the_filming_location_is_not_exported() {
        let work = Workspace::new("gps");
        let clip = work.clip(
            "clip.mp4",
            "-f lavfi -i testsrc2=s=320x240:r=30:d=1 -c:v libx264 -preset ultrafast -pix_fmt yuv420p -metadata location=+12.3456+065.4321/",
        );
        assert!(field(&clip, "format_tags").contains("+12.3456"));
        let (path, _) = export(&work, &clip, 10.0, "original");
        assert!(!field(&path, "format_tags").contains("+12.3456"));
    }

    /// `-live 1` leaves the length out, like a recording made by a browser.
    #[test]
    fn a_recording_without_a_length_is_measured() {
        let work = Workspace::new("live");
        let clip = work.clip(
            "clip.webm",
            "-f lavfi -i testsrc2=s=320x240:r=30:d=2 -c:v libvpx -b:v 500k -live 1",
        );
        assert_eq!(field(&clip, "format=duration"), "N/A");
        let duration = probe(&clip).duration_seconds;
        assert!((1.8..=2.1).contains(&duration), "got {duration}");
    }

    #[test]
    fn cover_art_is_not_taken_for_the_video() {
        let work = Workspace::new("cover");
        let clip = work.path("clip.mp4");
        run([
            "-f",
            "lavfi",
            "-i",
            "color=red:s=300x300:d=0.04",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=s=640x360:r=30:d=1",
            "-map",
            "0",
            "-map",
            "1",
            "-c:v:0",
            "mjpeg",
            "-c:v:1",
            "libx264",
            "-pix_fmt:v:1",
            "yuv420p",
            "-disposition:v:0",
            "attached_pic",
            &clip,
        ]);
        let meta = probe(&clip);
        assert_eq!((meta.width, meta.height), (640, 360));
        let (_, out) = export(&work, &clip, 10.0, "original");
        assert_eq!((out.width, out.height), (640, 360));
    }

    #[test]
    fn unusual_names_and_small_odd_pictures_work() {
        let work = Workspace::new("names");
        let clip = work.path("Férias & praia 100% ção 日本 🎬.mp4");
        run([
            "-f",
            "lavfi",
            "-i",
            "testsrc=s=141x99:r=25:d=1",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv444p",
            &clip,
        ]);
        let (path, out) = export(&work, &clip, 500.0, "original");
        assert_eq!((out.width, out.height), (142, 100));
        assert_eq!(out.fps, 25.0);
        assert_eq!(field(&path, "stream=pix_fmt"), "yuv420p");
    }

    /// The list from `ffmpeg -encoders` names NVENC on every PC. The CI machine
    /// has no NVIDIA card, so this is the case that used to fail.
    #[test]
    fn a_pc_without_nvidia_uses_the_cpu() {
        assert!(ffmpeg::detect_available_encoders()
            .iter()
            .any(|line| line.contains(NVENC)));
        if !ffmpeg::nvenc_works() {
            assert_eq!(resolve_video_encoder(EncoderHint::Gpu), X264);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_full_disk_is_named() {
        let stderr =
            "[out#0/mp4] Error writing trailer: No space left on device\nConversion failed!";
        assert_eq!(explain_failure(Some(1), stderr).code(), "diskFull");
    }

    #[test]
    fn a_long_failure_keeps_only_its_end() {
        let stderr = (0..200).map(|n| format!("line {n}\n")).collect::<String>();
        let message = explain_failure(None, &stderr).to_string();
        assert!(message.contains("line 199") && !message.contains("line 100"));
    }

    #[test]
    fn parses_ffmpeg_microsecond_progress() {
        assert_eq!(
            parse_ffmpeg_progress_seconds("out_time_us=2500000"),
            Some(2.5)
        );
    }

    #[test]
    fn parses_ffmpeg_hms_progress() {
        assert_eq!(
            parse_ffmpeg_progress_seconds("out_time=00:01:02.500000"),
            Some(62.5)
        );
    }

    #[test]
    fn a_file_that_fits_needs_no_correction() {
        assert_eq!(corrected_bitrate(1000, 900, 1000), None);
    }

    /// An oversized file must come back with a proportionally lower bitrate.
    #[test]
    fn an_oversized_file_gets_a_lower_bitrate() {
        let corrected = corrected_bitrate(1000, 2000, 1000).expect("should correct");
        assert!(corrected < 1000);
        assert!(corrected <= 500, "expected roughly half, got {corrected}");
    }

    /// Without this guard the app burns a second full encode to produce a file
    /// byte-identical to the first one.
    #[test]
    fn no_pointless_pass_when_already_at_the_floor() {
        assert_eq!(
            corrected_bitrate(quality::MIN_VIDEO_BITRATE_KBPS, 5_000, 1_000),
            None
        );
    }
}
