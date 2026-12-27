use crate::errors::Result;
use crate::store;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::Manager;

/// A preset is a named size target and nothing else.
///
/// Resolution, frame rate, audio bitrate and encoder used to live here, and
/// that was the bug: every one of them competed with the size target the app
/// promises to hit. They are derived from the target now — see `quality`.
/// Unknown fields in an older presets.json are simply ignored on load.
#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ClipPreset {
    pub id: String,
    pub label: String,
    pub target_mi_b: f64,
    #[serde(default = "default_true")]
    pub visible: bool,
    #[serde(default)]
    pub description: String,
}

fn default_true() -> bool {
    true
}

impl ClipPreset {
    pub fn normalized(mut self) -> Self {
        self.target_mi_b = self.target_mi_b.clamp(1.0, 20_000.0);
        if self.label.trim().is_empty() {
            self.label = format!("{} MB", self.target_mi_b.round() as u64);
        }
        self
    }
}

/// Brings a list saved by an older version up to date. The window does the same to
/// its own copy (`migratePresets` in `presets.ts`), but the installer writes the
/// right-click menu before any window opens, straight from this file.
///
/// Adds the sizes that came after the file was written, and undoes the safety
/// margin that used to be saved inside the number ("10 MB" as 9.75).
fn up_to_date(stored: Vec<ClipPreset>) -> Vec<ClipPreset> {
    let mut presets: Vec<ClipPreset> = stored.into_iter().map(ClipPreset::normalized).collect();
    for builtin in default_presets() {
        match presets.iter_mut().find(|preset| preset.id == builtin.id) {
            Some(preset) => {
                if (0.9..1.0).contains(&(preset.target_mi_b / builtin.target_mi_b)) {
                    preset.target_mi_b = builtin.target_mi_b;
                }
            }
            None => presets.push(builtin),
        }
    }
    presets.sort_by(|a, b| a.target_mi_b.total_cmp(&b.target_mi_b));
    presets
}

pub fn default_presets() -> Vec<ClipPreset> {
    [
        ("discord-free", "10 MB", 10.0, ""),
        ("discord-free-20", "20 MB", 20.0, "Discord Free"),
        ("discord-nitro", "50 MB", 50.0, "Nitro Basic"),
        ("discord-nitro-max", "500 MB", 500.0, "Nitro"),
    ]
    .into_iter()
    .map(|(id, label, target_mi_b, description)| ClipPreset {
        id: id.to_string(),
        label: label.to_string(),
        target_mi_b,
        visible: true,
        description: description.to_string(),
    })
    .collect()
}

/// The size of the main line of the right-click menu, and of the videos dropped on
/// the icon. One that was hidden or deleted gives its place to the first shown.
pub fn main_preset<'a>(presets: &'a [ClipPreset], wanted_id: &str) -> Option<&'a ClipPreset> {
    let shown = || presets.iter().filter(|preset| preset.visible);
    shown()
        .find(|preset| preset.id == wanted_id)
        .or_else(|| shown().next())
        .or_else(|| presets.first())
}

pub fn config_dir_from_env() -> PathBuf {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("com.dropcut.desktop")
}

pub fn get_presets_path(app_handle: &tauri::AppHandle) -> PathBuf {
    app_handle
        .path()
        .app_config_dir()
        .unwrap_or_else(|_| config_dir_from_env())
        .join("presets.json")
}

pub fn get_presets_path_headless() -> PathBuf {
    config_dir_from_env().join("presets.json")
}

pub fn load_presets_from_path(path: PathBuf) -> Vec<ClipPreset> {
    if let Ok(content) = fs::read_to_string(path) {
        if let Ok(presets) = serde_json::from_str::<Vec<ClipPreset>>(&content) {
            if !presets.is_empty() {
                return up_to_date(presets);
            }
        }
    }
    default_presets()
}

pub fn load_presets(app_handle: &tauri::AppHandle) -> Vec<ClipPreset> {
    load_presets_from_path(get_presets_path(app_handle))
}

pub fn load_presets_headless() -> Vec<ClipPreset> {
    load_presets_from_path(get_presets_path_headless())
}

pub fn save_presets_to_path(path: PathBuf, presets: Vec<ClipPreset>) -> Result<()> {
    let presets: Vec<ClipPreset> = presets.into_iter().map(ClipPreset::normalized).collect();
    store::save_json(&path, &presets)
}

pub fn save_presets(app_handle: &tauri::AppHandle, presets: Vec<ClipPreset>) -> Result<()> {
    save_presets_to_path(get_presets_path(app_handle), presets)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_main_size_is_the_chosen_one_while_it_is_shown() {
        let mut presets = default_presets();
        let id = |presets: &[ClipPreset], wanted: &str| {
            main_preset(presets, wanted).map(|preset| preset.id.clone())
        };
        assert_eq!(
            id(&presets, "discord-nitro").as_deref(),
            Some("discord-nitro")
        );
        assert_eq!(id(&presets, "gone").as_deref(), Some("discord-free"));

        presets[2].visible = false;
        assert_eq!(
            id(&presets, "discord-nitro").as_deref(),
            Some("discord-free")
        );
        for preset in &mut presets {
            preset.visible = false;
        }
        assert_eq!(
            id(&presets, "discord-nitro").as_deref(),
            Some("discord-free")
        );
        assert_eq!(id(&[], ""), None);
    }

    /// The menu of the right mouse button is written from this list during the
    /// installation, before the app is opened for the first time.
    #[test]
    fn a_list_from_an_old_version_gets_the_sizes_that_came_later() {
        let load = |content: &str| up_to_date(serde_json::from_str(content).expect("the old list"));
        let sizes = |presets: &[ClipPreset]| {
            presets
                .iter()
                .map(|preset| preset.target_mi_b)
                .collect::<Vec<_>>()
        };

        let old = load(
            r#"[{"id":"discord-free","label":"10 MB","targetMiB":9.75,"visible":true,"description":"Discord Free","maxFps":30},
                {"id":"discord-nitro","label":"50 MB","targetMiB":48,"visible":true,"description":"Nitro Basic"}]"#,
        );
        assert_eq!(sizes(&old), [10.0, 20.0, 50.0, 500.0]);
        let main = main_preset(&old, "discord-free-20").map(|preset| preset.label.as_str());
        assert_eq!(main, Some("20 MB"));

        // What the person chose stays: a hidden size, one of their own, and another number.
        let own = load(
            r#"[{"id":"discord-free","label":"8 MB","targetMiB":8,"visible":true},
                {"id":"discord-free-20","label":"20 MB","targetMiB":20,"visible":false},
                {"id":"custom-1","label":"Group","targetMiB":100,"visible":true}]"#,
        );
        assert_eq!(sizes(&own), [8.0, 20.0, 50.0, 100.0, 500.0]);
        assert!(!own[1].visible);
        assert_eq!(own[3].label, "Group");
    }
}
