use crate::errors::{DropCutError, Result};
use crate::ffmpeg::resolve_ffprobe_path;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;
use tokio::process::Command;
use tokio::time::{timeout, Duration};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;
/// Same list as `src/lib/videoFiles.ts`; a test keeps the two equal.
const ACCEPTED_VIDEO_EXTENSIONS: &[&str] = &[
    "mp4", "mov", "mkv", "webm", "avi", "wmv", "m4v", "mpg", "mpeg", "ts", "mts", "m2ts", "flv",
    "3gp",
];

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct VideoMetadata {
    pub path: String,
    pub file_name: String,
    pub duration_seconds: f64,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub size_bytes: u64,
    pub has_audio: bool,
    pub video_codec: Option<String>,
    pub audio_codec: Option<String>,
    pub video_index: u32,
    pub audio_index: Option<u32>,
    pub is_hdr: bool,
    /// The file is already what an export would make, so when it is small enough
    /// it can go out with no loss at all.
    pub plays_everywhere: bool,
}

#[derive(Deserialize)]
struct ProbeResult {
    streams: Vec<ProbeStream>,
    format: ProbeFormat,
}

#[derive(Deserialize)]
struct ProbeStream {
    #[serde(default)]
    index: u32,
    codec_type: Option<String>,
    codec_name: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    sample_aspect_ratio: Option<String>,
    avg_frame_rate: Option<String>,
    r_frame_rate: Option<String>,
    duration: Option<String>,
    color_transfer: Option<String>,
    pix_fmt: Option<String>,
    field_order: Option<String>,
    #[serde(default)]
    disposition: ProbeDisposition,
    #[serde(default)]
    side_data_list: Vec<ProbeSideData>,
    #[serde(default)]
    tags: HashMap<String, String>,
}

#[derive(Deserialize, Default)]
struct ProbeDisposition {
    #[serde(default)]
    attached_pic: u8,
}

#[derive(Deserialize)]
struct ProbeSideData {
    rotation: Option<f64>,
}

impl ProbeStream {
    fn is(&self, kind: &str) -> bool {
        self.codec_type.as_deref() == Some(kind)
    }

    /// Size as it is shown: phones store a sideways picture plus a rotation, and
    /// older cameras store pixels that are not square.
    fn display_size(&self) -> (u32, u32) {
        let width = self.width.unwrap_or(0);
        let height = self.height.unwrap_or(0);
        let pixel_shape = self
            .sample_aspect_ratio
            .as_deref()
            .and_then(|value| parse_fraction(value, ':'))
            .unwrap_or(1.0);
        let width = (width as f64 * pixel_shape).round() as u32;

        let rotation = self
            .side_data_list
            .iter()
            .find_map(|data| data.rotation)
            .unwrap_or(0.0);
        if (rotation.abs().round() as i64) % 180 == 90 {
            (height, width)
        } else {
            (width, height)
        }
    }

    /// The average is what the clip really plays at. `r_frame_rate` is a guess
    /// that reads 1000 for browser recordings and 90000 for some phone clips.
    fn frame_rate(&self) -> f64 {
        [&self.avg_frame_rate, &self.r_frame_rate]
            .into_iter()
            .flatten()
            .filter_map(|value| parse_fraction(value, '/'))
            .find(|fps| (1.0..=240.0).contains(fps))
            .unwrap_or(0.0)
    }

    fn is_hdr(&self) -> bool {
        matches!(
            self.color_transfer.as_deref(),
            Some("smpte2084" | "arib-std-b67")
        )
    }
}

/// More than this and phones start to drop frames, so it is encoded at 60.
const MAX_SHARED_FPS: f64 = 61.0;
/// 4K, the largest H.264 picture that graphics chips decode everywhere.
const MAX_SHARED_PIXELS: u64 = 3840 * 2160;

/// H.264 in the usual colours, with AAC sound or none. Discord shows it inside the
/// chat on every device, which is not true for HEVC, AV1 or 10-bit H.264. What the
/// export always evens out (interlacing, pixels that are not square) is left out.
fn plays_everywhere(
    format: &ProbeFormat,
    video: &ProbeStream,
    audio: Option<&ProbeStream>,
) -> bool {
    let known_file = format
        .format_name
        .as_deref()
        .is_some_and(|name| name.contains("mp4") || name.contains("matroska"));
    let (width, height) = video.display_size();
    let usual_picture = matches!(video.pix_fmt.as_deref(), Some("yuv420p" | "yuvj420p"))
        && !video.is_hdr()
        && matches!(video.field_order.as_deref(), None | Some("progressive"))
        && matches!(
            video.sample_aspect_ratio.as_deref(),
            None | Some("1:1" | "0:1")
        )
        && (1.0..=MAX_SHARED_FPS).contains(&video.frame_rate())
        && u64::from(width) * u64::from(height) <= MAX_SHARED_PIXELS;
    let usual_sound = match audio {
        Some(stream) => stream.codec_name.as_deref() == Some("aac"),
        None => true,
    };
    known_file && video.codec_name.as_deref() == Some("h264") && usual_picture && usual_sound
}

/// `None` when either side is not a positive number, so "0/0" and "0:1" never
/// turn into NaN or infinity.
fn parse_fraction(value: &str, separator: char) -> Option<f64> {
    let (top, bottom) = value.split_once(separator)?;
    let top = top.parse::<f64>().ok()?;
    let bottom = bottom.parse::<f64>().ok()?;
    (top > 0.0 && bottom > 0.0).then_some(top / bottom)
}

fn parse_seconds(value: &str) -> Option<f64> {
    let seconds = if value.contains(':') {
        value.split(':').try_fold(0.0, |total, part| {
            Some(total * 60.0 + part.trim().parse::<f64>().ok()?)
        })?
    } else {
        value.trim().parse::<f64>().ok()?
    };
    (seconds.is_finite() && seconds > 0.0).then_some(seconds)
}

#[derive(Deserialize)]
struct ProbeFormat {
    format_name: Option<String>,
    duration: Option<String>,
    size: Option<String>,
}

pub async fn probe_video(input_path: &str) -> Result<VideoMetadata> {
    let path = Path::new(input_path);

    if !path.exists() {
        return Err(DropCutError::FileNotFound(input_path.to_string()));
    }

    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase());

    if !extension
        .as_deref()
        .is_some_and(|value| ACCEPTED_VIDEO_EXTENSIONS.contains(&value))
    {
        return Err(DropCutError::UnsupportedFile);
    }

    let ffprobe = resolve_ffprobe_path().ok_or(DropCutError::FfprobeNotFound)?;

    let stdout = run_ffprobe(
        &ffprobe,
        &[
            "-analyzeduration",
            "5M",
            "-probesize",
            "5M",
            "-show_format",
            "-show_streams",
            "-print_format",
            "json",
        ],
        input_path,
        Duration::from_secs(10),
    )
    .await?;
    let parsed: ProbeResult = serde_json::from_str(&stdout).map_err(|_| {
        DropCutError::Message(format!(
            "Invalid video metadata. FFprobe output: {}",
            stdout
        ))
    })?;
    let video_stream = parsed
        .streams
        .iter()
        .find(|s| s.is("video") && s.disposition.attached_pic == 0)
        .ok_or(DropCutError::NoVideoStream)?;
    let audio_stream = parsed.streams.iter().find(|s| s.is("audio"));

    let known_duration = parsed
        .format
        .duration
        .as_deref()
        .and_then(parse_seconds)
        .or_else(|| video_stream.duration.as_deref().and_then(parse_seconds))
        .or_else(|| {
            video_stream
                .tags
                .get("DURATION")
                .and_then(|value| parse_seconds(value))
        });
    // Recordings made by a browser, or cut short by a crash, do not say how long
    // they are. Reading every packet is slower but it is the only way to know.
    let duration_seconds = match known_duration {
        Some(duration) => duration,
        None => measure_duration(&ffprobe, input_path, video_stream.index).await?,
    };
    let plays_everywhere = plays_everywhere(&parsed.format, video_stream, audio_stream);
    let size_bytes = parsed
        .format
        .size
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);
    let (width, height) = video_stream.display_size();

    let file_name = path
        .file_name()
        .and_then(|v| v.to_str())
        .unwrap_or_default()
        .to_string();

    Ok(VideoMetadata {
        path: input_path.to_string(),
        file_name,
        duration_seconds,
        width,
        height,
        fps: video_stream.frame_rate(),
        size_bytes,
        has_audio: audio_stream.is_some(),
        video_codec: video_stream.codec_name.clone(),
        audio_codec: audio_stream.and_then(|s| s.codec_name.clone()),
        video_index: video_stream.index,
        audio_index: audio_stream.map(|s| s.index),
        is_hdr: video_stream.is_hdr(),
        plays_everywhere,
    })
}

async fn run_ffprobe(
    ffprobe: &Path,
    options: &[&str],
    input_path: &str,
    limit: Duration,
) -> Result<String> {
    let mut command = Command::new(ffprobe);
    command
        .args(["-v", "error"])
        .args(options)
        .arg(input_path)
        // Dropping the future on a timeout must not leave FFprobe running.
        .kill_on_drop(true);

    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);

    let output = timeout(limit, command.output())
        .await
        .map_err(|_| DropCutError::ProbeTimeout)?
        .map_err(|e| DropCutError::Message(e.to_string()))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(DropCutError::Message(format!("FFprobe failed: {err}")));
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

async fn measure_duration(ffprobe: &Path, input_path: &str, video_index: u32) -> Result<f64> {
    let stream = video_index.to_string();
    let packets = run_ffprobe(
        ffprobe,
        &[
            "-select_streams",
            &stream,
            "-show_entries",
            "packet=pts_time",
            "-print_format",
            "csv=p=0",
        ],
        input_path,
        Duration::from_secs(120),
    )
    .await?;

    let last = packets
        .lines()
        .filter_map(|line| line.trim_end_matches(',').trim().parse::<f64>().ok())
        .fold(0.0, f64::max);
    if last <= 0.0 {
        return Err(DropCutError::UnknownDuration);
    }
    Ok(last)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn stream(json: &str) -> ProbeStream {
        serde_json::from_str(json).expect("valid stream")
    }

    #[test]
    fn accepts_the_same_files_as_the_interface() {
        let source = include_str!("../../src/lib/videoFiles.ts");
        let list = source
            .split_once("ACCEPTED_VIDEO_EXTENSIONS = [")
            .and_then(|(_, rest)| rest.split_once(']'))
            .map(|(list, _)| list)
            .expect("the list exists");
        let interface: Vec<&str> = list.split('\'').skip(1).step_by(2).collect();
        assert_eq!(interface, ACCEPTED_VIDEO_EXTENSIONS);
    }

    #[test]
    fn only_what_every_device_plays_can_go_out_as_it_is() {
        const MP4: &str = "mov,mp4,m4a,3gp,3g2,mj2";
        let video = |changes: &str| {
            format!(
                r#"{{"codec_name":"h264","pix_fmt":"yuv420p","width":1920,"height":1080,"avg_frame_rate":"60/1"{changes}}}"#
            )
        };
        let check = |format: &str, video: &str, audio: Option<&str>| {
            let format = ProbeFormat {
                format_name: Some(format.to_string()),
                duration: None,
                size: None,
            };
            let audio = audio.map(|codec| stream(&format!(r#"{{"codec_name":"{codec}"}}"#)));
            plays_everywhere(&format, &stream(video), audio.as_ref())
        };

        let usual = video("");
        assert!(check(MP4, &usual, Some("aac")));
        assert!(check("matroska,webm", &usual, None));
        assert!(!check("avi", &usual, None));
        assert!(!check(MP4, &usual, Some("pcm_s16le")));
        for (from, to) in [
            ("h264", "hevc"),
            ("yuv420p", "yuv420p10le"),
            ("60/1", "120/1"),
            ("60/1", "0/0"),
            ("1080", "4320"),
        ] {
            assert!(!check(MP4, &usual.replace(from, to), None), "{to}");
        }
        for change in [
            r#","color_transfer":"arib-std-b67""#,
            r#","field_order":"tt""#,
            r#","sample_aspect_ratio":"64:45""#,
        ] {
            assert!(!check(MP4, &video(change), None), "{change}");
        }
        assert!(check(
            MP4,
            &video(r#","field_order":"progressive","sample_aspect_ratio":"1:1""#),
            None
        ));
    }

    #[test]
    fn a_rotated_phone_clip_is_vertical() {
        let video = stream(
            r#"{"width":1920,"height":1080,"side_data_list":[{"side_data_type":"Display Matrix","rotation":-90}]}"#,
        );
        assert_eq!(video.display_size(), (1080, 1920));
    }

    #[test]
    fn non_square_pixels_are_widened() {
        let video = stream(r#"{"width":720,"height":576,"sample_aspect_ratio":"64:45"}"#);
        assert_eq!(video.display_size(), (1024, 576));
        let unknown = stream(r#"{"width":720,"height":576,"sample_aspect_ratio":"0:1"}"#);
        assert_eq!(unknown.display_size(), (720, 576));
    }

    #[test]
    fn absurd_frame_rates_are_not_believed() {
        let browser = stream(r#"{"avg_frame_rate":"30/1","r_frame_rate":"1000/1"}"#);
        assert_eq!(browser.frame_rate(), 30.0);
        let broken = stream(r#"{"avg_frame_rate":"0/0","r_frame_rate":"0/0"}"#);
        assert_eq!(broken.frame_rate(), 0.0);
    }

    #[test]
    fn reads_both_ways_of_writing_a_duration() {
        assert_eq!(parse_seconds("12.5"), Some(12.5));
        assert_eq!(parse_seconds("01:00:02.500000000"), Some(3602.5));
        assert_eq!(parse_seconds("N/A"), None);
        assert_eq!(parse_seconds("0.000"), None);
    }
}
