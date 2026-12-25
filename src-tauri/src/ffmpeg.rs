use crate::frame::FrameSize;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::OnceLock;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

/// Without it every FFmpeg would flash a black console window.
#[cfg(windows)]
pub const CREATE_NO_WINDOW: u32 = 0x08000000;

/// For the long work. An export uses every core, and at the normal priority it
/// fought the game or the call that was open. One step below, it still takes all
/// that is free and gives way to whatever the person is doing.
#[cfg(windows)]
pub const IN_THE_BACKGROUND: u32 = CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS;
#[cfg(windows)]
const BELOW_NORMAL_PRIORITY_CLASS: u32 = 0x00004000;

const TARGET_TRIPLE: &str = "x86_64-pc-windows-msvc";

fn sidecar_name(name: &str) -> String {
    let name_no_ext = name.trim_end_matches(".exe");
    format!("{name_no_ext}-{TARGET_TRIPLE}.exe")
}

fn resolve_binary(name: &str) -> Option<PathBuf> {
    let sidecar_name = sidecar_name(name);

    // 1. Try the bundled Tauri sidecar next to the app executable.
    if let Ok(exe_path) = std::env::current_exe() {
        let exe_dir = exe_path.parent().unwrap_or_else(|| Path::new("."));

        let paths = [exe_dir.join(&sidecar_name), exe_dir.join(name)];

        for path in &paths {
            if path.exists() {
                return Some(path.clone());
            }
        }
    }

    // 2. Development builds and tests use the binaries of the repository. Not in
    // a release: Explorer starts the app inside the folder of the clicked video,
    // so a relative path would run whatever that folder contains.
    if cfg!(debug_assertions) {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join(&sidecar_name);
        if path.exists() {
            return Some(path);
        }
    }

    // 3. System PATH as a developer fallback.
    std::env::var_os("PATH").and_then(|paths| {
        std::env::split_paths(&paths)
            .filter_map(|p| {
                let full_path = p.join(name);
                if full_path.exists() {
                    Some(full_path)
                } else {
                    None
                }
            })
            .next()
    })
}

pub fn resolve_ffmpeg_path() -> Option<PathBuf> {
    resolve_binary("ffmpeg.exe")
}

pub fn resolve_ffprobe_path() -> Option<PathBuf> {
    resolve_binary("ffprobe.exe")
}

#[cfg(test)]
pub fn detect_available_encoders() -> Vec<String> {
    let Some(ffmpeg) = resolve_ffmpeg_path() else {
        return vec![];
    };

    let mut command = Command::new(ffmpeg);
    command.arg("-encoders");

    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);

    let output = command.output();
    if let Ok(out) = output {
        let s = String::from_utf8_lossy(&out.stdout);
        return s.lines().map(ToString::to_string).collect();
    }
    vec![]
}

/// Whether this PC can really encode with NVENC.
///
/// `ffmpeg -encoders` lists what the binary was *built* with, so it names
/// `h264_nvenc` on every machine. Trusting that list made exports fail on every
/// PC without an NVIDIA card. Encoding a few frames is the only honest answer.
pub fn nvenc_works() -> bool {
    static WORKS: OnceLock<bool> = OnceLock::new();
    *WORKS.get_or_init(|| {
        let Some(ffmpeg) = resolve_ffmpeg_path() else {
            return false;
        };
        let mut command = Command::new(ffmpeg);
        command
            .args(["-hide_banner", "-loglevel", "error", "-nostdin"])
            .args(["-f", "lavfi", "-i", "color=black:s=640x360:r=30:d=0.2"])
            .args(["-c:v", "h264_nvenc", "-pix_fmt", "yuv420p"])
            .args(["-f", "null", "-"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());

        #[cfg(windows)]
        command.creation_flags(CREATE_NO_WINDOW);

        command.status().is_ok_and(|status| status.success())
    })
}

#[derive(Debug, Clone)]
pub struct EncodeParams {
    pub input_path: String,
    pub output_path: String,
    pub start_seconds: f64,
    pub end_seconds: f64,
    pub bitrate_kbps: i32,
    pub audio_kbps: i32,
    /// 1 for mono. A thin track sounds better as one good channel than two bad.
    pub audio_channels: u8,
    pub audio_sample_rate: u32,
    pub frame: FrameSize,
    /// Streams picked by the probe, so cover art is never taken for the video.
    pub video_index: u32,
    pub audio_index: Option<u32>,
    /// PQ or HLG source, which looks grey unless it is tone mapped.
    pub is_hdr: bool,
    pub encoder: String,
    pub max_fps: u32,
    pub speed_quality: u8,
}

fn x264_preset(speed_quality: u8) -> &'static str {
    match speed_quality {
        0..=25 => "veryfast",
        26..=55 => "fast",
        56..=80 => "medium",
        _ => "slow",
    }
}

fn nvenc_preset(speed_quality: u8) -> &'static str {
    match speed_quality {
        0..=35 => "p3",
        36..=75 => "p5",
        _ => "p6",
    }
}

/// Everything the exported picture goes through. The output is always 8-bit
/// 4:2:0: without that, a 10-bit phone or OBS recording became "High 10" H.264,
/// which Discord, browsers and most hardware decoders refuse to play.
fn video_filter(params: &EncodeParams) -> String {
    let FrameSize { frame, picture } = params.frame;
    let mut filters = vec![
        format!("fps={}", params.max_fps.clamp(1, 120)),
        format!("scale={}:{}", picture.0, picture.1),
    ];
    if params.is_hdr {
        filters.extend(
            [
                "zscale=t=linear:npl=100",
                "format=gbrpf32le",
                "zscale=p=bt709",
                "tonemap=hable:desat=0",
                "zscale=t=bt709:m=bt709:r=tv",
            ]
            .map(String::from),
        );
    }
    filters.push("format=yuv420p".to_string());
    if frame != picture {
        filters.push(format!(
            "pad={}:{}:(ow-iw)/2:(oh-ih)/2:color=black",
            frame.0, frame.1
        ));
    }
    filters.push("setsar=1".to_string());
    filters.join(",")
}

/// Whether the file begins with frames that nobody sees. Phones and players trim
/// that way: the cut part stays inside, marked as hidden. Copying would send it
/// along, so when this cannot be told the answer is yes.
pub fn has_hidden_start(input: &str, video_index: u32) -> bool {
    let Some(ffprobe) = resolve_ffprobe_path() else {
        return true;
    };
    let mut command = Command::new(ffprobe);
    command
        .args(["-v", "error", "-select_streams", &video_index.to_string()])
        .args(["-read_intervals", "%+#1", "-show_entries", "packet=flags"])
        .args(["-of", "csv=p=0", input])
        .stdin(Stdio::null())
        .stderr(Stdio::null());

    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);

    match command.output() {
        // "K__" is a key frame; the second letter is a D when it is discarded.
        Ok(output) => !String::from_utf8_lossy(&output.stdout)
            .trim()
            .starts_with("K_"),
        Err(_) => true,
    }
}

/// The same picture and sound, bit for bit, in a file that every device opens and
/// that does not tell where it was filmed. See `build_encode_command`.
pub fn build_copy_command(
    input: &str,
    output: &Path,
    video_index: u32,
    audio_index: Option<u32>,
) -> Vec<String> {
    let mut args: Vec<String> = ["-y", "-nostdin", "-nostats", "-progress", "pipe:1", "-i"]
        .map(String::from)
        .to_vec();
    args.push(input.to_string());
    for index in std::iter::once(video_index).chain(audio_index) {
        args.push("-map".to_string());
        args.push(format!("0:{index}"));
    }
    args.extend(
        [
            "-map_metadata",
            "-1",
            "-map_chapters",
            "-1",
            "-c",
            "copy",
            "-movflags",
            "+faststart",
        ]
        .map(String::from),
    );
    args.push(output.to_string_lossy().to_string());
    args
}

pub fn build_encode_command(params: &EncodeParams) -> Vec<String> {
    let mut args = vec![
        "-y".to_string(),
        "-nostdin".to_string(),
        "-nostats".to_string(),
        "-progress".to_string(),
        "pipe:1".to_string(),
        "-ss".to_string(),
        params.start_seconds.to_string(),
        "-i".to_string(),
        params.input_path.clone(),
        "-t".to_string(),
        (params.end_seconds - params.start_seconds).to_string(),
        "-map".to_string(),
        format!("0:{}", params.video_index),
        // Phone clips carry the GPS position of where they were filmed. The
        // point of the export is to be posted somewhere, so none of it goes out.
        "-map_metadata".to_string(),
        "-1".to_string(),
        "-map_chapters".to_string(),
        "-1".to_string(),
        "-c:v".to_string(),
        params.encoder.clone(),
        "-preset".to_string(),
    ];

    if params.encoder == "libx264" {
        args.push(x264_preset(params.speed_quality).to_string());
    } else {
        args.push(nvenc_preset(params.speed_quality).to_string());
    }

    // `-b:v` alone is only an average, so a complex scene can overshoot. The
    // cap keeps peaks in check, but pinning maxrate to the average made the
    // encoder undershoot badly and waste quality, so it gets some headroom.
    args.push("-b:v".to_string());
    args.push(format!("{}k", params.bitrate_kbps));
    args.push("-maxrate".to_string());
    args.push(format!("{}k", (params.bitrate_kbps * 3 / 2).max(1)));
    args.push("-bufsize".to_string());
    args.push(format!("{}k", (params.bitrate_kbps * 2).max(1)));

    args.push("-vf".to_string());
    args.push(video_filter(params));

    // Audio Settings
    if let Some(audio_index) = params.audio_index.filter(|_| params.audio_kbps > 0) {
        args.push("-map".to_string());
        args.push(format!("0:{audio_index}"));
        args.push("-c:a".to_string());
        args.push("aac".to_string());
        args.push("-b:a".to_string());
        args.push(format!("{}k", params.audio_kbps));
        args.push("-ac".to_string());
        args.push(params.audio_channels.max(1).to_string());
        if params.audio_sample_rate > 0 {
            args.push("-ar".to_string());
            args.push(params.audio_sample_rate.to_string());
        }
    } else {
        args.push("-an".to_string());
    }

    args.push("-movflags".to_string());
    args.push("+faststart".to_string());
    args.push(params.output_path.clone());

    args
}
