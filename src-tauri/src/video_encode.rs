use crate::errors::Result;
use crate::ffmpeg::{self, EncodeParams};
use crate::frame::{FrameShape, FrameSize};
use crate::history::{self, RecordHistoryInput};
use crate::quality::{self, EncoderHint, QualityPlan, SourceLimits};
use crate::video_probe::VideoMetadata;
use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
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

const X264: &str = "libx264";
const NVENC: &str = "h264_nvenc";

#[derive(Debug, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct EncodeRequest {
    pub input_path: String,
    pub output_path: Option<String>,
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

#[derive(Debug, Serialize, Clone)]
pub struct EncodeProgress {
    pub status: String,
    pub progress: f32,
    /// Which part of the job this is, so the UI can label it instead of
    /// guessing from the percentage. Empty when it does not apply.
    pub stage: String,
}

#[derive(Clone)]
pub struct EncodeControl {
    pub cancel_requested: Arc<AtomicBool>,
    pub child_pid: Arc<Mutex<Option<u32>>>,
}

struct EncodeJob {
    request: EncodeRequest,
    plan: QualityPlan,
    frame: FrameSize,
    meta: VideoMetadata,
    encoder: String,
    output_path: String,
    /// Hard ceiling the finished file must respect, in bytes.
    target_bytes: u64,
    control: Option<EncodeControl>,
}

impl EncodeJob {
    fn params(&self) -> EncodeParams {
        EncodeParams {
            input_path: self.request.input_path.clone(),
            output_path: self.output_path.clone(),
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

fn resolve_video_encoder(hint: EncoderHint) -> String {
    if hint == EncoderHint::Gpu && ffmpeg::nvenc_works() {
        return NVENC.to_string();
    }
    // NVENC needs far more bits than x264 to look the same, so a tight budget
    // always goes to the CPU even when a GPU is sitting right there.
    X264.to_string()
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
}

/// Turns a request into concrete encoder settings. Shared by the windowed and
/// the background (context menu) entry points so both honour the size limit
/// the same way.
fn plan_encode(
    request: &EncodeRequest,
    meta: &VideoMetadata,
    control: Option<EncodeControl>,
) -> EncodeJob {
    let target_mib = request.target.max(0.1);
    let duration = request.end_seconds - request.start_seconds;

    let shape = FrameShape::new(&request.format, meta.width, meta.height);
    let source = SourceLimits::new(&shape, meta.fps);
    // A silent source has no track to pay for; its share goes to the picture.
    let keep_audio = request.keep_audio && meta.has_audio;
    let plan = quality::plan_quality(target_mib, duration, keep_audio, source);

    let prefix = format!("{}mb", target_mib.round() as u64);
    let output_path = request
        .output_path
        .as_ref()
        .map(PathBuf::from)
        .unwrap_or_else(|| get_unique_output_path(&request.input_path, &prefix));

    EncodeJob {
        frame: shape.size_for(plan.height),
        meta: meta.clone(),
        encoder: resolve_video_encoder(plan.encoder_hint),
        plan,
        output_path: output_path.to_string_lossy().to_string(),
        target_bytes: (target_mib * 1024.0 * 1024.0) as u64,
        control,
        request: request.clone(),
    }
}

pub fn run_encode(app: AppHandle, request: EncodeRequest, meta: VideoMetadata) -> Result<()> {
    let job = plan_encode(&request, &meta, None);

    // Start process in background thread
    thread::spawn(move || {
        if let Err(e) = execute_ffmpeg_pipeline(&app, job) {
            emit_encode_progress(&app, format!("Error: {}", e), 0.0);
        }
    });

    Ok(())
}

pub fn run_encode_blocking_with_control(
    app: &AppHandle,
    request: EncodeRequest,
    meta: VideoMetadata,
    control: Option<EncodeControl>,
) -> Result<String> {
    let job = plan_encode(&request, &meta, control);
    let output_str = job.output_path.clone();

    execute_ffmpeg_pipeline(app, job)?;
    Ok(output_str)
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
        }
        other => other?,
    }

    // Converge on the target instead of accepting whatever the first pass gave.
    let correction_span = (100.0 - FIRST_PASS_PROGRESS_SPAN) / (MAX_SIZE_PASSES - 1) as f32;
    for pass in 1..MAX_SIZE_PASSES {
        let Some(actual_bytes) = file_size(&output_path) else {
            break;
        };
        let Some(corrected) =
            corrected_bitrate(params.bitrate_kbps, actual_bytes, job.target_bytes)
        else {
            if actual_bytes > job.target_bytes {
                log::warn!(
                    "Output {actual_bytes} B exceeds target {} B but bitrate is already at the floor",
                    job.target_bytes
                );
            }
            break;
        };

        log::info!(
            "Pass {pass}: output {actual_bytes} B exceeded target {} B; re-encoding at {corrected} kbps",
            job.target_bytes
        );
        params.bitrate_kbps = corrected;
        run_ffmpeg(
            app,
            &ffmpeg,
            &params,
            job.control.as_ref(),
            ProgressPhase {
                stage: "adjusting",
                start: FIRST_PASS_PROGRESS_SPAN + correction_span * (pass - 1) as f32,
                span: correction_span,
            },
        )?;
    }

    if let Some(ctrl) = &job.control {
        if let Ok(mut child_pid) = ctrl.child_pid.lock() {
            *child_pid = None;
        }
    }

    let duration_seconds = request.end_seconds - request.start_seconds;
    if let Err(error) = history::record_success(
        app,
        RecordHistoryInput {
            input_path: request.input_path,
            output_path: output_path.clone(),
            duration_seconds,
        },
    ) {
        log::warn!("Failed to record export history: {error}");
    }

    emit_encode_progress(app, format!("Done: {}", output_path), 100.0);
    Ok(())
}

fn file_size(path: &str) -> Option<u64> {
    std::fs::metadata(path).ok().map(|metadata| metadata.len())
}

/// Where one FFmpeg pass sits on the single, always-forward progress bar.
#[derive(Clone, Copy)]
struct ProgressPhase {
    stage: &'static str,
    start: f32,
    span: f32,
}

/// Runs one FFmpeg pass, streaming progress and honouring cancellation.
fn run_ffmpeg(
    app: &AppHandle,
    ffmpeg: &Path,
    params: &EncodeParams,
    control: Option<&EncodeControl>,
    phase: ProgressPhase,
) -> Result<()> {
    let args = ffmpeg::build_encode_command(params);

    emit_encode_stage(app, phase.stage, phase.stage, phase.start);

    let mut command = Command::new(ffmpeg);
    command
        .args(&args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);

    let mut child = command.spawn().map_err(|e| {
        crate::errors::DropCutError::Message(format!("Failed to spawn FFmpeg: {}", e))
    })?;

    if let Some(ctrl) = control {
        if let Ok(mut child_pid) = ctrl.child_pid.lock() {
            *child_pid = Some(child.id());
        }
    }

    let stdout = child.stdout.take().ok_or_else(|| {
        crate::errors::DropCutError::Message("Failed to capture FFmpeg stdout".to_string())
    })?;
    let stderr = child.stderr.take().ok_or_else(|| {
        crate::errors::DropCutError::Message("Failed to capture FFmpeg stderr".to_string())
    })?;
    let full_stderr = Arc::new(Mutex::new(String::new()));
    let stderr_buffer = Arc::clone(&full_stderr);
    let stderr_thread = thread::spawn(move || {
        let mut reader = BufReader::new(stderr);
        let mut buffer = String::new();
        let _ = reader.read_to_string(&mut buffer);
        if let Ok(mut stderr) = stderr_buffer.lock() {
            *stderr = buffer;
        }
    });

    let reader = BufReader::new(stdout);
    let total_sec = (params.end_seconds - params.start_seconds).max(0.001);

    for line in reader.lines() {
        let line = line.unwrap_or_default();

        if let Some(ctrl) = control {
            if ctrl.cancel_requested.load(Ordering::Relaxed) {
                let _ = child.kill();
                return Err(crate::errors::DropCutError::Message(
                    "Cancelled by user".to_string(),
                ));
            }
        }

        if let Some(current_sec) = parse_ffmpeg_progress_seconds(&line) {
            let ratio = (current_sec / total_sec).clamp(0.0, 1.0) as f32;
            emit_encode_stage(
                app,
                phase.stage,
                phase.stage,
                phase.start + ratio * phase.span,
            );
        }
    }

    let status = child
        .wait()
        .map_err(|e| crate::errors::DropCutError::Message(format!("Wait failed: {}", e)))?;
    let _ = stderr_thread.join();

    if !status.success() {
        if let Some(ctrl) = control {
            if ctrl.cancel_requested.load(Ordering::Relaxed) {
                return Err(crate::errors::DropCutError::Message(
                    "Cancelled by user".to_string(),
                ));
            }
        }
        let stderr = full_stderr
            .lock()
            .map(|value| value.clone())
            .unwrap_or_else(|_| "Failed to read FFmpeg stderr".to_string());
        return Err(crate::errors::DropCutError::Message(format!(
            "FFmpeg failed with exit code {}. Stderr: {}",
            status.code().unwrap_or(-1),
            stderr
        )));
    }

    Ok(())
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

    /// The first pass, exactly as the app plans it.
    fn export(work: &Workspace, input: &str, target: f64, format: &str) -> (String, VideoMetadata) {
        let meta = probe(input);
        let output = work.path("out.mp4");
        let request = EncodeRequest {
            input_path: input.to_string(),
            output_path: Some(output.clone()),
            target,
            start_seconds: 0.0,
            end_seconds: meta.duration_seconds,
            format: format.to_string(),
            keep_audio: true,
        };
        let args = ffmpeg::build_encode_command(&plan_encode(&request, &meta, None).params());
        run(args.iter().map(String::as_str));
        let size = file_size(&output).expect("output exists");
        assert!(
            size as f64 <= target * 1024.0 * 1024.0,
            "{size} B is over {target} MiB"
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
            "testsrc2=s=141x99:r=25:d=1",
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
