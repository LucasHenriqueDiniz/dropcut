mod batch;
#[cfg(windows)]
mod child_job;
mod clipboard;
mod commands;
mod context_menu;
mod errors;
mod export_queue;
mod export_slot;
mod ffmpeg;
mod frame;
mod history;
mod launch;
mod line;
mod log_util;
mod output;
mod presets;
mod quality;
#[cfg(windows)]
mod rest;
mod settings;
mod store;
mod taskbar;
mod video_encode;
mod video_probe;

use launch::{Job, Launch};
use line::{Lead, Line};
use std::sync::Mutex;
use tauri::webview::WebviewWindowBuilder;
use tauri::Manager;
use tauri::WebviewUrl;

/// The video the window should open with, handed over once.
pub struct OpenedWith(pub Mutex<Option<String>>);

/// Leads the exports of this selection, or returns nothing when another process
/// has already taken these files.
fn join_line(jobs: Vec<Job>) -> Option<(Line, Lead, Vec<Job>)> {
    let line = Line::of_this_user();
    match line.add(&jobs) {
        Ok(mine) => line.lead_or_leave(&mine).map(|lead| (line, lead, vec![])),
        // Nowhere to leave them, so this process does its own.
        Err(_) => line.lead_or_leave(&[]).map(|lead| (line, lead, jobs)),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run(args: Vec<String>) {
    let launch = launch::read(&args);
    let menu_only = launch == Launch::Menu;
    let (work, opened_with) = match launch {
        Launch::Window | Launch::Menu => (None, None),
        Launch::Edit(path) => (None, Some(path)),
        // Before anything of Tauri: for most files of a selection this is all
        // the process does, and it takes a few milliseconds.
        Launch::Compress(jobs) => match join_line(jobs) {
            Some(work) => (Some(work), None),
            None => return,
        },
    };

    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder.on_window_event(rest::when_minimized);

    builder
        .plugin(
            tauri_plugin_log::Builder::default()
                .level(log::LevelFilter::Info)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .manage(OpenedWith(Mutex::new(opened_with)))
        .manage(batch::Batch::default())
        .manage(export_slot::ExportSlot::default())
        .setup(move |app| {
            if menu_only {
                if let Err(error) = context_menu::refresh(app.app_handle()) {
                    log::warn!("The installer could not add the right-click menu: {error}");
                }
                app.app_handle().exit(0);
            } else if let Some((line, lead, own)) = work {
                let handle = app.app_handle().clone();
                // Does not wait for the window, which takes longer to appear than
                // FFmpeg to start.
                batch::start(
                    handle.clone(),
                    app.state::<batch::Batch>().inner().clone(),
                    app.state::<export_slot::ExportSlot>().inner().clone(),
                    line,
                    lead,
                    own,
                );

                std::thread::spawn(move || {
                    let progress_window = WebviewWindowBuilder::new(
                        &handle,
                        "progress",
                        WebviewUrl::App("index.html".into()),
                    )
                    .title("DropCut")
                    .inner_size(520.0, 320.0)
                    .resizable(false)
                    .decorations(false)
                    .skip_taskbar(true)
                    .always_on_top(true)
                    .visible(false)
                    .initialization_script("window.__DROPCUT_MODE__ = 'progress';")
                    .build();

                    if let Ok(window) = progress_window {
                        let _ = window.center();
                    }
                });
            } else if let Some(config) = app.config().app.windows.first() {
                WebviewWindowBuilder::from_config(app, config)?.build()?;

                commands::refresh_context_menu(app.app_handle().clone());
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::probe_video,
            commands::generate_video_thumbnails,
            commands::start_encode,
            commands::estimate_export,
            commands::longest_clips,
            commands::copy_export,
            commands::export_picture,
            commands::load_presets,
            commands::save_presets,
            commands::get_settings,
            commands::save_settings,
            commands::set_context_menu,
            commands::is_context_menu_installed,
            commands::take_opened_video,
            commands::get_batch,
            commands::cancel_batch,
            commands::close_batch,
            commands::cancel_export,
            commands::suggest_output_path,
            commands::load_history,
            commands::clear_history,
            commands::check_health,
            commands::open_export_folder,
            commands::open_external_link
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                app.state::<export_slot::ExportSlot>().shut_down();
            }
        });
}
