use crate::errors::Result;
use crate::presets::config_dir_from_env;
use crate::store;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::Manager;

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(default)]
pub struct AppSettings {
    pub default_output: String,
    pub default_format: String,
    pub keep_audio_default: bool,
    pub default_preset_id: String,
    pub auto_open_output_folder: bool,
    pub output_filename_template: String,
    pub timeline_thumbnail_count: u8,
    /// Empty until the window has picked one. It starts in the language of
    /// Windows, and a default of "en" here would win over that.
    pub locale: String,
    /// Whether the user wants DropCut in the right-click menu. Without this the
    /// app could not tell "removed on purpose" from "not there yet", and put the
    /// menu back on every launch.
    pub context_menu: bool,
    /// Whether to ask GitHub, once a day, if there is a newer version.
    pub check_updates: bool,
    /// Whether a finished file goes to the clipboard, ready for Ctrl+V.
    pub copy_when_done: bool,
    /// The size of the main line of the right-click menu, and of the videos dropped
    /// on the icon. Apart from `default_preset_id`, which follows whatever was
    /// picked last in the editor: the menu must not change because of that.
    pub menu_preset_id: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            default_output: "same_folder".to_string(),
            default_format: "original".to_string(),
            keep_audio_default: true,
            default_preset_id: "discord-free-20".to_string(),
            auto_open_output_folder: false,
            output_filename_template: "{target}mb_{name}".to_string(),
            timeline_thumbnail_count: 12,
            locale: String::new(),
            context_menu: true,
            check_updates: true,
            copy_when_done: true,
            menu_preset_id: "discord-free-20".to_string(),
        }
    }
}

pub fn get_settings_path(app_handle: &tauri::AppHandle) -> PathBuf {
    app_handle
        .path()
        .app_config_dir()
        .unwrap_or_else(|_| config_dir_from_env())
        .join("settings.json")
}

pub fn get_settings_path_headless() -> PathBuf {
    config_dir_from_env().join("settings.json")
}

pub fn load_settings_from_path(path: PathBuf) -> AppSettings {
    if let Ok(content) = fs::read_to_string(path) {
        if let Ok(settings) = serde_json::from_str::<AppSettings>(&content) {
            return settings;
        }
    }
    AppSettings::default()
}

pub fn load_settings(app_handle: &tauri::AppHandle) -> AppSettings {
    load_settings_from_path(get_settings_path(app_handle))
}

pub fn load_settings_headless() -> AppSettings {
    load_settings_from_path(get_settings_path_headless())
}

pub fn save_settings(app_handle: &tauri::AppHandle, settings: AppSettings) -> Result<()> {
    store::save_json(&get_settings_path(app_handle), &settings)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_install_has_no_language_yet() {
        assert_eq!(AppSettings::default().locale, "");
        let old: AppSettings = serde_json::from_str(r#"{"default_format":"original"}"#).unwrap();
        assert_eq!(old.locale, "");
    }

    #[test]
    fn the_language_someone_chose_stays() {
        let saved: AppSettings = serde_json::from_str(r#"{"locale":"es"}"#).unwrap();
        assert_eq!(saved.locale, "es");
    }
}
