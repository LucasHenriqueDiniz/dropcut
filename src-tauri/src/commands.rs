use crate::batch::{Batch, Snapshot};
use crate::clipboard;
use crate::context_menu;
use crate::errors::DropCutError;
use crate::export_slot::ExportSlot;
use crate::ffmpeg;
use crate::file_window::{self, Ask};
use crate::frame::FrameShape;
use crate::history::HistoryEntry;
use crate::log_util::emit_log;
use crate::output;
use crate::presets::{self, ClipPreset};
use crate::quality;
use crate::settings::{self, AppSettings};
use crate::small_window;
use crate::taskbar;
use crate::video_encode::{self, EncodeRequest, ExportProgress};
use crate::video_probe::{self, VideoMetadata};
use crate::OpenedWith;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

#[cfg(windows)]
use crate::ffmpeg::{CREATE_NO_WINDOW, IN_THE_BACKGROUND};
#[cfg(windows)]
use std::os::windows::process::CommandExt;

/// Off the main thread: a plain command runs on the one that draws the window,
/// which froze for as long as FFmpeg took to start a dozen times.
#[tauri::command]
pub async fn generate_video_thumbnails(
    app: AppHandle,
    input_path: String,
    duration_seconds: f64,
    thumbnail_count: Option<u8>,
) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        make_thumbnails(&app, &input_path, duration_seconds, thumbnail_count)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Every opened video left its thumbnails in the temp folder for good. Only old
/// ones go, because another window may still be showing the recent ones.
fn remove_old_thumbnails(base: &Path) {
    const MAX_AGE: std::time::Duration = std::time::Duration::from_secs(24 * 60 * 60);
    let Ok(entries) = fs::read_dir(base) else {
        return;
    };
    for entry in entries.flatten() {
        let age = entry
            .metadata()
            .and_then(|metadata| metadata.modified())
            .ok()
            .and_then(|modified| modified.elapsed().ok());
        if age.is_some_and(|age| age > MAX_AGE) {
            let _ = fs::remove_dir_all(entry.path());
        }
    }
}

fn make_thumbnails(
    app: &AppHandle,
    input_path: &str,
    duration_seconds: f64,
    thumbnail_count: Option<u8>,
) -> Result<Vec<String>, String> {
    emit_log(
        app,
        "INFO",
        &format!("Generating thumbnails for: {}", input_path),
    );

    let ffmpeg = ffmpeg::resolve_ffmpeg_path().ok_or("FFmpeg not found".to_string())?;
    let run_id = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();
    let base = std::env::temp_dir().join("dropcut-thumbnails");
    remove_old_thumbnails(&base);
    let out_dir = base.join(run_id.to_string());

    std::fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;

    let count = usize::from(thumbnail_count.unwrap_or(18).clamp(6, 24));
    let mut thumbnails = Vec::with_capacity(count);

    for index in 0..count {
        let time = if duration_seconds > 0.2 {
            ((duration_seconds / count as f64) * index as f64).min(duration_seconds - 0.1)
        } else {
            0.0
        };
        let out_path = out_dir.join(format!("thumb_{index:02}.jpg"));

        match take_picture(&ffmpeg, input_path, time, 160, &out_path) {
            Ok(()) => thumbnails.push(out_path.to_string_lossy().to_string()),
            Err(error) => emit_log(app, "ERROR", &format!("Thumbnail failed: {error}")),
        }
    }

    Ok(thumbnails)
}

/// One small picture of the video, at this second, 16 wide by 9 high.
fn take_picture(
    ffmpeg: &Path,
    video: &str,
    second: f64,
    width: u32,
    picture: &Path,
) -> Result<(), String> {
    let size = format!("{width}:{}", width * 9 / 16);
    let mut command = Command::new(ffmpeg);
    command
        .args(["-hide_banner", "-loglevel", "error", "-y", "-ss"])
        .arg(format!("{second:.3}"))
        .arg("-i")
        .arg(video)
        .args(["-frames:v", "1", "-vf"])
        .arg(format!(
            "scale={size}:force_original_aspect_ratio=increase,crop={size}"
        ))
        .arg(picture);

    #[cfg(windows)]
    command.creation_flags(IN_THE_BACKGROUND);

    let output = command.output().map_err(|error| error.to_string())?;
    if !output.status.success() || !picture.exists() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }
    Ok(())
}

/// The picture of a finished export, for the list of the last ones. It is taken
/// once and kept with the other thumbnails.
#[tauri::command]
pub async fn export_picture(app: AppHandle, output_path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let entry = finished_export(&app, &output_path)?;
        let folder = std::env::temp_dir()
            .join("dropcut-thumbnails")
            .join("exports");
        let picture = folder.join(format!("{}.jpg", entry.id));
        if !picture.exists() {
            let ffmpeg = ffmpeg::resolve_ffmpeg_path().ok_or("FFmpeg not found".to_string())?;
            fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
            let second = (entry.duration_seconds / 3.0).min(20.0);
            take_picture(&ffmpeg, &entry.output_path, second, 640, &picture)?;
        }
        Ok(picture.to_string_lossy().to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

/// Puts a finished export on the clipboard again, ready for Ctrl+V.
#[tauri::command]
pub async fn copy_export(app: AppHandle, output_path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let entry = finished_export(&app, &output_path)?;
        clipboard::copy_files(&[PathBuf::from(entry.output_path)])
            .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

/// Only files that DropCut made: the window cannot ask for any other.
fn finished_export(app: &AppHandle, output_path: &str) -> Result<HistoryEntry, String> {
    crate::history::load_history(app)
        .map_err(|error| error.to_string())?
        .into_iter()
        .find(|entry| entry.output_path == output_path)
        .ok_or_else(|| "This file is not in the history".to_string())
}

#[tauri::command]
pub async fn probe_video(
    app: AppHandle,
    input_path: String,
) -> Result<VideoMetadata, DropCutError> {
    emit_log(&app, "INFO", &format!("Probing video: {}", input_path));
    video_probe::probe_video(&input_path)
        .await
        .inspect(|_| {
            // The preview can load this file, and only the ones opened this way.
            if let Err(error) = app.asset_protocol_scope().allow_file(&input_path) {
                log::warn!("The preview may not load: {error}");
            }
        })
        .inspect_err(|e| emit_log(&app, "ERROR", &format!("Probe failed: {}", e)))
}

/// Starts an export and returns. Everything after that arrives as events.
#[tauri::command]
pub async fn start_encode(
    app: AppHandle,
    window: WebviewWindow,
    slot: State<'_, ExportSlot>,
    request: EncodeRequest,
) -> Result<(), DropCutError> {
    let slot = slot.inner().clone();
    let guard = slot.begin()?;
    emit_log(
        &app,
        "INFO",
        &format!("Starting encode for: {}", request.input_path),
    );
    let meta = video_probe::probe_video(&request.input_path).await?;
    std::thread::spawn(move || {
        let _guard = guard;
        let report = |progress: ExportProgress| {
            taskbar::show(&window, &progress);
            let _ = app.emit(video_encode::PROGRESS_EVENT, progress);
        };
        let outcome =
            video_encode::export(&app, &request, &meta, &slot, &report).map(|mut result| {
                if result.fits() && settings::load_settings(&app).copy_when_done {
                    result.copied = clipboard::copy_files(&[PathBuf::from(&result.output_path)])
                        .inspect_err(|error| log::warn!("Could not copy the file: {error}"))
                        .is_ok();
                }
                result
            });
        report(ExportProgress::finished(&outcome));
    });
    Ok(())
}

/// Stops the export of this window, if there is one.
#[tauri::command]
pub fn cancel_export(slot: State<ExportSlot>) -> bool {
    slot.cancel()
}

/// The window of Windows to pick a video. Nothing when the person gives up.
#[tauri::command]
pub async fn ask_for_video(
    window: WebviewWindow,
    filter_name: String,
    extensions: Vec<String>,
) -> Result<Option<String>, DropCutError> {
    file_window::ask(window, Ask::Video { extensions }, filter_name).await
}

/// The window of Windows to pick where the export goes. Nothing when the person gives up.
#[tauri::command]
pub async fn ask_where_to_save(
    window: WebviewWindow,
    filter_name: String,
    suggested: PathBuf,
) -> Result<Option<String>, DropCutError> {
    file_window::ask(window, Ask::WhereToSave { suggested }, filter_name).await
}

/// Name the save dialog opens with, built by the same rules the right-click
/// menu follows.
#[tauri::command]
pub fn suggest_output_path(app: AppHandle, input_path: String, target_mib: f64) -> String {
    let template = settings::load_settings(&app).output_filename_template;
    output::free_output_path(Path::new(&input_path), target_mib, &template)
        .to_string_lossy()
        .to_string()
}

/// Lets the UI show what the target buys, and warn before a long export
/// instead of spending minutes to produce a file that cannot respect it.
#[tauri::command]
pub fn estimate_export(
    target_mib: f64,
    duration_seconds: f64,
    keep_audio: bool,
    source_width: u32,
    source_height: u32,
    // `null` when the probe could not tell, because JSON has no NaN.
    source_fps: Option<f64>,
    format: String,
) -> quality::EncodeEstimate {
    let shape = FrameShape::new(&format, source_width, source_height);
    quality::estimate_export(
        target_mib,
        duration_seconds,
        keep_audio,
        quality::SourceLimits::new(&shape, source_fps.unwrap_or_default()),
    )
}

/// How long a clip can be and still come out with each of these heights.
#[tauri::command]
pub async fn longest_clips(
    target_mib: f64,
    heights: Vec<u32>,
    keep_audio: bool,
    source_width: u32,
    source_height: u32,
    source_fps: Option<f64>,
    format: String,
) -> Vec<f64> {
    let shape = FrameShape::new(&format, source_width, source_height);
    let source = quality::SourceLimits::new(&shape, source_fps.unwrap_or_default());
    heights
        .into_iter()
        .map(|height| quality::longest_clip(target_mib, height, keep_audio, source))
        .collect()
}

#[tauri::command]
pub fn get_settings(app: AppHandle) -> AppSettings {
    settings::load_settings(&app)
}

#[tauri::command]
pub fn save_settings(app: AppHandle, mut settings: AppSettings) -> Result<(), String> {
    // Only the menu commands decide this one. A settings page opened before the
    // menu was removed would otherwise bring it back.
    settings.context_menu = settings::load_settings(&app).context_menu;
    settings::save_settings(&app, settings).map_err(|e| {
        emit_log(&app, "ERROR", &format!("Failed to save settings: {}", e));
        e.to_string()
    })?;
    refresh_context_menu(app);
    Ok(())
}

/// The entries carry the presets and the language, so both have to update them.
pub fn refresh_context_menu(app: AppHandle) {
    std::thread::spawn(move || {
        if let Err(error) = context_menu::refresh(&app) {
            log::warn!("Could not update the right-click menu: {error}");
        }
    });
}

#[tauri::command]
pub fn load_presets(app: AppHandle) -> Vec<ClipPreset> {
    presets::load_presets(&app)
}

#[tauri::command]
pub fn save_presets(app: AppHandle, presets: Vec<ClipPreset>) -> Result<(), String> {
    presets::save_presets(&app, presets).map_err(|e| {
        emit_log(&app, "ERROR", &format!("Failed to save presets: {}", e));
        e.to_string()
    })?;
    refresh_context_menu(app);
    Ok(())
}

/// Adds or removes the right-click menu, and remembers the choice. Returns
/// whether the menu is there now.
#[tauri::command]
pub async fn set_context_menu(app: AppHandle, enabled: bool) -> Result<bool, String> {
    context_menu::set_enabled(&app, enabled)?;
    Ok(context_menu::is_installed())
}

#[tauri::command]
pub fn is_context_menu_installed() -> bool {
    context_menu::is_installed()
}

#[tauri::command]
pub fn check_health(app: AppHandle) -> Result<serde_json::Value, String> {
    emit_log(&app, "INFO", "Performing health check...");

    let ffmpeg_path = ffmpeg::resolve_ffmpeg_path();
    let ffprobe_path = ffmpeg::resolve_ffprobe_path();

    Ok(serde_json::json!({
        "ffmpeg": {
            "found": ffmpeg_path.is_some(),
            "path": ffmpeg_path.map(|p| p.to_string_lossy().to_string()),
        },
        "ffprobe": {
            "found": ffprobe_path.is_some(),
            "path": ffprobe_path.map(|p| p.to_string_lossy().to_string()),
        },
    }))
}

#[tauri::command]
pub fn open_export_folder(output_path: String) -> Result<(), String> {
    let path = Path::new(&output_path);
    let folder = if path.is_dir() {
        path
    } else {
        path.parent().ok_or("Output path has no parent folder")?
    };

    if !folder.exists() || !folder.is_dir() {
        return Err("Output folder does not exist".to_string());
    }

    let mut command = Command::new("explorer.exe");
    #[cfg(windows)]
    {
        command.creation_flags(CREATE_NO_WINDOW);
        // Explorer reads its own command line: the quotes go around the path only.
        if path.is_file() {
            command.raw_arg(format!("/select,\"{}\"", path.display()));
        } else {
            command.arg(folder);
        }
    }
    #[cfg(not(windows))]
    command.arg(folder);

    command.spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn open_external_link(kind: String) -> Result<(), String> {
    let url = match kind.as_str() {
        "donate" => "https://lucashdo.com/donate?project=DropCut",
        "github" => "https://github.com/LucasHenriqueDiniz/dropcut",
        "releases" => "https://github.com/LucasHenriqueDiniz/dropcut/releases/latest",
        _ => return Err("Unsupported link target".to_string()),
    };

    let mut command = Command::new("cmd.exe");
    command.args(["/C", "start", "", url]);

    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);

    command.spawn().map_err(|e| e.to_string())?;
    Ok(())
}

/// The video that "Open in the editor" was clicked on, the first time it is asked.
#[tauri::command]
pub fn take_opened_video(opened_with: State<OpenedWith>) -> Option<String> {
    opened_with
        .0
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .take()
}

/// What the small window has to show. It opens after the work has started.
#[tauri::command]
pub fn show_small_window(window: WebviewWindow) -> Result<(), String> {
    small_window::show(&window).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_batch(batch: State<Batch>) -> Snapshot {
    batch.attend()
}

#[tauri::command]
pub fn cancel_batch(batch: State<Batch>, slot: State<ExportSlot>) {
    batch.cancel(&slot);
}

/// Asks to close the small window. The answer is no while there is work, because
/// another file may have come in the meantime.
#[tauri::command]
pub fn close_batch(batch: State<Batch>) -> bool {
    batch.close()
}

/// Tries the videos that failed again.
#[tauri::command]
pub fn retry_batch(batch: State<Batch>) -> bool {
    batch.retry()
}

/// A picture of one of the videos of the small window.
#[tauri::command]
pub async fn batch_picture(batch: State<'_, Batch>, index: usize) -> Result<String, String> {
    let input = batch.input(index).ok_or("There is no such video")?;
    tauri::async_runtime::spawn_blocking(move || {
        let ffmpeg = ffmpeg::resolve_ffmpeg_path().ok_or("FFmpeg not found")?;
        let base = std::env::temp_dir().join("dropcut-thumbnails");
        remove_old_thumbnails(&base);
        let folder = base.join(format!("menu-{}", std::process::id()));
        fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
        let picture = folder.join(format!("{index}.jpg"));
        let input = input.to_string_lossy();
        // The first pictures of a recording are often black, but a clip can be
        // shorter than that.
        take_picture(&ffmpeg, &input, 1.5, 320, &picture)
            .or_else(|_| take_picture(&ffmpeg, &input, 0.0, 320, &picture))?;
        Ok(picture.to_string_lossy().to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

/// Follows the mouse with the finished videos, until the person lets them go
/// over a chat or a folder. Returns whether somebody took them.
#[tauri::command]
pub async fn drag_batch(window: WebviewWindow, batch: State<'_, Batch>) -> Result<bool, String> {
    let paths: Vec<PathBuf> = batch
        .finished()
        .into_iter()
        .filter(|path| path.is_file())
        .collect();
    drag(window, paths).await
}

#[cfg(windows)]
async fn drag(window: WebviewWindow, paths: Vec<PathBuf>) -> Result<bool, String> {
    let (tell, told) = tokio::sync::oneshot::channel();
    let handle = window.hwnd().map_err(|error| error.to_string())?.0 as isize;
    window
        .run_on_main_thread(move || {
            let window = windows::Win32::Foundation::HWND(handle as *mut _);
            let _ = tell.send(crate::drag_out::drag(window, &paths));
        })
        .map_err(|error| error.to_string())?;
    told.await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

#[cfg(not(windows))]
async fn drag(_window: WebviewWindow, _paths: Vec<PathBuf>) -> Result<bool, String> {
    Ok(false)
}

/// Opens the window of DropCut with one of the videos of the small one, to cut it.
#[tauri::command]
pub fn open_in_editor(batch: State<Batch>, index: usize) -> Result<(), String> {
    let input = batch.input(index).ok_or("There is no such video")?;
    let exe = std::env::current_exe().map_err(|error| error.to_string())?;
    Command::new(exe)
        .arg(crate::launch::EDIT_FLAG)
        .arg(input)
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn load_history(app: AppHandle) -> Result<Vec<HistoryEntry>, String> {
    crate::history::load_history(&app).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn clear_history(app: AppHandle) -> Result<(), String> {
    crate::history::clear_history(&app).map_err(|e| e.to_string())
}
