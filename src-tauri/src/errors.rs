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
    #[error("The folder {0} is not there anymore")]
    FolderMissing(String),
    #[error("Windows did not allow writing to {0}")]
    WriteDenied(String),
    #[error("Windows did not open the window that asks for a file: {0}")]
    FileWindow(String),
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
            Self::FolderMissing(_) => "folderMissing",
            Self::WriteDenied(_) => "writeDenied",
            Self::FileWindow(_) => "fileWindow",
            Self::Message(_) => "other",
        }
    }

    /// Turns a failed write into something the user can act on.
    pub fn from_write(error: &std::io::Error, path: &std::path::Path) -> Self {
        let place = path.display().to_string();
        if cfg!(windows) {
            match error.raw_os_error() {
                // ERROR_HANDLE_DISK_FULL, ERROR_DISK_FULL
                Some(39 | 112) => return Self::DiskFull,
                // ERROR_WRITE_PROTECT
                Some(19) => return Self::WriteDenied(place),
                // The drive or the network share is gone: ERROR_INVALID_DRIVE,
                // NOT_READY, REM_NOT_LIST, BAD_NETPATH, UNEXP_NET_ERR,
                // NETNAME_DELETED, BAD_NET_NAME.
                Some(15 | 21 | 51 | 53 | 59 | 64 | 67) => return Self::FolderMissing(place),
                _ => {}
            }
        }
        match error.kind() {
            std::io::ErrorKind::PermissionDenied => return Self::WriteDenied(place),
            std::io::ErrorKind::NotFound => return Self::FolderMissing(place),
            _ => {}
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

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn a_failed_write_says_what_to_do() {
        let code = |raw: i32| {
            let error = std::io::Error::from_raw_os_error(raw);
            DropCutError::from_write(&error, std::path::Path::new(r"E:\clips")).code()
        };
        assert_eq!(code(112), "diskFull");
        assert_eq!(code(5), "writeDenied");
        assert_eq!(code(19), "writeDenied");
        assert_eq!(code(3), "folderMissing");
        assert_eq!(code(21), "folderMissing");
        assert_eq!(code(53), "folderMissing");
        assert_eq!(code(1), "other");
    }
}
