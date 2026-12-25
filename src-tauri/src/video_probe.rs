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
<<<<<<< HEAD
        .ok_or(DropCutError::NoVideoStream)?;
=======
        .ok_or_else(|| {
            DropCutError::Message(
                "Unsupported file. The selected file does not contain a video stream.".to_string(),
            )
        })?;
>>>>>>> origin/master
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
<<<<<<< HEAD
        return Err(DropCutError::UnknownDuration);
=======
        return Err(DropCutError::Message(
            "Could not find out how long this video is.".to_string(),
        ));
>>>>>>> origin/master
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
