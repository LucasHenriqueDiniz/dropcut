use serde::ser::SerializeStruct;
use serde::{Serialize, Serializer};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum DropCutError {
    #[error("File not found: {0}")]
    FileNotFound(String),
    #[error("FFmpeg not found. Put ffmpeg-x86_64-pc-windows-msvc.exe in src-tauri or PATH")]
    FfmpegNotFound,
    #[error("FFprobe not found. Put ffprobe-x86_64-pc-windows-msvc.exe in src-tauri or PATH")]
    FfprobeNotFound,
    #[error("FFprobe analysis timed out")]
    ProbeTimeout,
    #[error("Unsupported file. Drop a video.")]
    UnsupportedFile,
    #[error("The selected file does not contain a video stream")]
    NoVideoStream,
    #[error("Could not find out how long this video is")]
    UnknownDuration,
    #[error("The export cannot replace the original video")]
    ReplacesSource,
    #[error("Another export is already running")]
    Busy,
    #[error("Cancelled by user")]
    Cancelled,
    #[error("There is no space left on the disk")]
    DiskFull,
    #[error("Windows did not allow writing to {0}")]
    WriteDenied(String),
    #[error("{0}")]
    Message(String),
}

impl DropCutError {
    /// Stable name the interface translates. Messages are English and may change.
    pub fn code(&self) -> &'static str {
        match self {
            Self::FileNotFound(_) => "fileNotFound",
            Self::FfmpegNotFound | Self::FfprobeNotFound => "ffmpegMissing",
            Self::ProbeTimeout => "probeTimeout",
            Self::UnsupportedFile => "unsupportedFile",
            Self::NoVideoStream => "noVideoStream",
            Self::UnknownDuration => "unknownDuration",
            Self::ReplacesSource => "replacesSource",
            Self::Busy => "busy",
            Self::Cancelled => "cancelled",
            Self::DiskFull => "diskFull",
            Self::WriteDenied(_) => "writeDenied",
            Self::Message(_) => "other",
        }
    }

    /// Turns a failed write into something the user can act on.
    pub fn from_write(error: &std::io::Error, path: &std::path::Path) -> Self {
        // 112 and 39 are ERROR_DISK_FULL and ERROR_HANDLE_DISK_FULL.
        if error.kind() == std::io::ErrorKind::StorageFull
            || (cfg!(windows) && matches!(error.raw_os_error(), Some(112 | 39)))
        {
            return Self::DiskFull;
        }
        if error.kind() == std::io::ErrorKind::PermissionDenied {
            return Self::WriteDenied(path.display().to_string());
        }
        Self::Message(format!("Could not write {}: {error}", path.display()))
    }
}

impl Serialize for DropCutError {
    fn serialize<S: Serializer>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error> {
        let mut error = serializer.serialize_struct("DropCutError", 2)?;
        error.serialize_field("code", self.code())?;
        error.serialize_field("message", &self.to_string())?;
        error.end()
    }
}

pub type Result<T> = std::result::Result<T, DropCutError>;
