//! The small window of the right-click menu, in the corner of the screen where
//! the person clicked. It never takes the keyboard from what they are doing.

use tauri::webview::WebviewWindowBuilder;
use tauri::{AppHandle, Monitor, PhysicalPosition, WebviewUrl, WebviewWindow};

const WIDTH: f64 = 480.0;
const HEIGHT: f64 = 180.0;
/// Between the window and the edges of the screen.
const GAP: f64 = 16.0;

/// Hidden. It shows itself once there is something drawn in it.
pub fn build(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let window = WebviewWindowBuilder::new(app, "progress", WebviewUrl::App("index.html".into()))
        .title("DropCut")
        .inner_size(WIDTH, HEIGHT)
        .resizable(false)
        .decorations(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .focused(false)
        .visible(false)
        .background_color(tauri::window::Color(29, 20, 64, 255))
        .initialization_script("window.__DROPCUT_MODE__ = 'progress';")
        .build()?;

    if let Some(monitor) = clicked_monitor(app) {
        let area = monitor.work_area();
        let place = corner(
            (area.position.x, area.position.y),
            (area.size.width, area.size.height),
            monitor.scale_factor(),
        );
        // Twice, because the first one can take it to a screen with another scale.
        for _ in 0..2 {
            // Windows counts an edge that nobody sees as part of the window.
            let (outer, inner) = (window.outer_position()?, window.inner_position()?);
            window.set_position(PhysicalPosition::new(
                place.x - (inner.x - outer.x),
                place.y - (inner.y - outer.y),
            ))?;
        }
    }
    #[cfg(windows)]
    round(&window);
    Ok(window)
}

/// `WebviewWindow::show` would also bring it to the front with the keyboard, and
/// what the person is typing somewhere else would go to it.
#[cfg(windows)]
pub fn show(window: &WebviewWindow) -> tauri::Result<()> {
    use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWNOACTIVATE};
    // SAFETY: the handle comes from a window that is alive for this call.
    unsafe {
        let _ = ShowWindow(window.hwnd()?, SW_SHOWNOACTIVATE);
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn show(window: &WebviewWindow) -> tauri::Result<()> {
    window.show()
}

/// The menu was opened with the mouse, so the mouse is still on the right screen.
fn clicked_monitor(app: &AppHandle) -> Option<Monitor> {
    app.cursor_position()
        .ok()
        .and_then(|mouse| app.monitor_from_point(mouse.x, mouse.y).ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten())
}

/// Where the window goes in a screen without its taskbar, in pixels.
fn corner(start: (i32, i32), size: (u32, u32), scale: f64) -> PhysicalPosition<i32> {
    let from = |start: i32, size: u32, wanted: f64| {
        let room = f64::from(size) - (wanted + GAP) * scale;
        start + room.max(0.0).round() as i32
    };
    PhysicalPosition::new(from(start.0, size.0, WIDTH), from(start.1, size.1, HEIGHT))
}

/// Windows 11 rounds the windows that have a frame. This one has none, so it has
/// to ask. Windows 10 does not know the question and leaves the corners as they are.
#[cfg(windows)]
fn round(window: &WebviewWindow) {
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND,
    };
    let Ok(handle) = window.hwnd() else { return };
    let wanted = DWMWCP_ROUND;
    // SAFETY: the value lives for the whole call and its size is given.
    unsafe {
        let _ = DwmSetWindowAttribute(
            handle,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            (&raw const wanted).cast(),
            size_of_val(&wanted) as u32,
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_sits_above_the_taskbar_in_the_corner() {
        let at = |start, size, scale| {
            let PhysicalPosition { x, y } = corner(start, size, scale);
            (x, y)
        };
        assert_eq!(at((0, 0), (1920, 1040), 1.0), (1424, 844));
        // A second screen on the left, at 150%.
        assert_eq!(at((-2560, 0), (2560, 1400), 1.5), (-744, 1106));
        // Never starts outside a screen that is smaller than it.
        assert_eq!(at((0, 0), (400, 150), 1.0), (0, 0));
    }
}
