//! The right-click path: one process, one small window, one export.

use crate::errors::{DropCutError, Result};
use crate::export_slot::ExportSlot;
use crate::output;
use crate::presets;
use crate::settings;
use crate::video_encode::{self, EncodeRequest, ExportProgress};
use crate::video_probe;
use std::path::Path;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

pub struct BackgroundArgs(pub Mutex<Option<Vec<String>>>);

pub fn start_background_compress(
    app: AppHandle,
    args: Vec<String>,
    slot: ExportSlot,
) -> Result<()> {
    let guard = slot.begin()?;
    std::thread::spawn(move || {
        let _guard = guard;
        match prepare(&args) {
            Ok((request, meta)) => video_encode::export(&app, request, meta, &slot),
            Err(error) => {
                let outcome = ExportProgress::finished(&Err(error));
                let _ = app.emit(video_encode::PROGRESS_EVENT, outcome);
            }
        }
    });
    Ok(())
}

fn arg_value(args: &[String], name: &str) -> Option<String> {
    args.iter()
        .position(|arg| arg == name)
        .and_then(|index| args.get(index + 1))
        .cloned()
}

fn prepare(args: &[String]) -> Result<(EncodeRequest, video_probe::VideoMetadata)> {
    let missing = |name: &str| DropCutError::Message(format!("The menu did not send {name}"));
    let input_path = arg_value(args, "--input").ok_or_else(|| missing("the video"))?;
    let preset_id = arg_value(args, "--preset-id").ok_or_else(|| missing("the size"))?;

    let input = Path::new(&input_path);
    if !input.is_file() {
        return Err(DropCutError::FileNotFound(input_path));
    }

    let presets = presets::load_presets_headless();
    let preset = presets
        .iter()
        .find(|preset| preset.id == preset_id)
        .or_else(|| presets.iter().find(|preset| preset.visible))
        .ok_or_else(|| DropCutError::Message("No preset available".to_string()))?;
    let settings = settings::load_settings_headless();

    let runtime = tokio::runtime::Runtime::new()
        .map_err(|e| DropCutError::Message(format!("Failed to create runtime: {e}")))?;
    let meta = runtime.block_on(video_probe::probe_video(&input_path))?;

    let output_path = output::free_output_path(
        input,
        preset.target_mi_b,
        &settings.output_filename_template,
    );
    let request = EncodeRequest {
        output_path: output_path.to_string_lossy().to_string(),
        target: preset.target_mi_b,
        start_seconds: 0.0,
        end_seconds: meta.duration_seconds,
        format: settings.default_format,
        keep_audio: settings.keep_audio_default,
        keep_existing: true,
        input_path,
    };
    Ok((request, meta))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_arguments_the_menu_sends() {
        let args: Vec<String> = ["app", "--preset-id", "x", "--input", r"C:\a b\c.mp4"]
            .map(String::from)
            .to_vec();
        assert_eq!(
            arg_value(&args, "--input").as_deref(),
            Some(r"C:\a b\c.mp4")
        );
        assert_eq!(arg_value(&args, "--missing"), None);
        assert!(prepare(&args[..3]).is_err());
    }
}
