//! How an export goes, on the button of the window in the Windows taskbar.
//!
//! The person can minimize DropCut and still see the bar grow, and the button
//! blinks once the video is ready.

use crate::video_encode::{ExportProgress, ExportState};
use tauri::window::{ProgressBarState, ProgressBarStatus};
use tauri::{UserAttentionType, WebviewWindow};

pub fn show(window: &WebviewWindow, progress: &ExportProgress) {
    let result = window.set_progress_bar(bar(progress)).and_then(|()| {
        if matches!(progress.state, ExportState::Done | ExportState::Error) {
            // Windows leaves the button alone when the window is in front.
            window.request_user_attention(Some(UserAttentionType::Informational))?;
        }
        Ok(())
    });
    if let Err(error) = result {
        log::warn!("The taskbar did not show the progress: {error}");
    }
}

fn bar(progress: &ExportProgress) -> ProgressBarState {
    let (status, percent) = match progress.state {
        ExportState::Queued => (ProgressBarStatus::Indeterminate, None),
        ExportState::Encoding | ExportState::Adjusting => (
            ProgressBarStatus::Normal,
            Some(progress.progress.clamp(0.0, 100.0) as u64),
        ),
        ExportState::Done | ExportState::Error | ExportState::Cancelled => {
            (ProgressBarStatus::None, None)
        }
    };
    ProgressBarState {
        status: Some(status),
        progress: percent,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_bar_follows_the_export_and_leaves_with_it() {
        let encoding = bar(&ExportProgress::running(ExportState::Encoding, 42.7));
        assert_eq!(encoding.progress, Some(42));
        let cancelled = bar(&ExportProgress::running(ExportState::Cancelled, 0.0));
        assert!(matches!(cancelled.status, Some(ProgressBarStatus::None)));
        assert_eq!(cancelled.progress, None);
    }
}
