//! What the app costs while it is minimized: nobody is looking, but the webview
//! would keep its page drawn and its memory held as if somebody were.
//!
//! An export goes on, because it lives in Rust and in FFmpeg. The page only
//! sleeps when there is none, or it would miss how the export ended.

use crate::export_slot::ExportSlot;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Manager, Window, WindowEvent};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2_19, ICoreWebView2_3, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
};
use webview2_com::TrySuspendCompletedHandler;
use windows::core::Interface;

/// Windows says "resized" for minimizing, restoring and every step of dragging
/// an edge. Only the first two matter here.
static RESTING: AtomicBool = AtomicBool::new(false);

pub fn when_minimized(window: &Window, event: &WindowEvent) {
    if !matches!(event, WindowEvent::Resized(_)) {
        return;
    }
    let resting = window.is_minimized().unwrap_or(false);
    if RESTING.swap(resting, Ordering::Relaxed) == resting {
        return;
    }
    let Some(webview) = window.get_webview_window(window.label()) else {
        return;
    };
    let asleep = resting && !window.state::<ExportSlot>().is_running();
    let asked = webview.with_webview(move |platform| {
        let level = if resting {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
        } else {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
        };
        let controller = platform.controller();
        // SAFETY: Tauri runs this on the thread that owns the webview.
        unsafe {
            // Showing it again also wakes it up, if it was asleep.
            let _ = controller.SetIsVisible(!resting);
            let Ok(page) = controller.CoreWebView2() else {
                return;
            };
            // Missing from a WebView2 older than 2023. Then only the drawing stops.
            if let Ok(page) = page.cast::<ICoreWebView2_19>() {
                let _ = page.SetMemoryUsageTargetLevel(level);
            }
            if asleep {
                if let Ok(page) = page.cast::<ICoreWebView2_3>() {
                    let done = TrySuspendCompletedHandler::create(Box::new(|_, _| Ok(())));
                    let _ = page.TrySuspend(&done);
                }
            }
        }
    });
    if let Err(error) = asked {
        log::warn!("The webview did not hear that the window was minimized: {error}");
    }
}
