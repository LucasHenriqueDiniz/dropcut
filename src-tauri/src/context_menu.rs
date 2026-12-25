//! The entries in the right-click menu of Windows Explorer.

use crate::presets::{self, ClipPreset};
use crate::settings;
use std::sync::Mutex;
use tauri::AppHandle;

/// Changes come from the settings page, the tour and every preset edit. One at a
/// time, or a removal could be undone by an update that started before it.
static CHANGING: Mutex<()> = Mutex::new(());

const ASSOCIATIONS: &str = "Software\\Classes\\SystemFileAssociations";

/// "video" covers every type Windows already knows as video. The others are
/// there because some PCs do not have them registered that way. `.ts` is left
/// out on purpose: it is also the extension of TypeScript files.
const ASSOCIATED_TYPES: [&str; 11] = [
    "video", ".mp4", ".mkv", ".mov", ".webm", ".avi", ".wmv", ".m4v", ".flv", ".mts", ".m2ts",
];

/// "ClipShrink" was the name of this product before it became DropCut.
const OWN_PREFIXES: [&str; 3] = ["DropCut.Compress", "DropCut.OpenEditor", "ClipShrink."];

#[derive(Debug, Clone, PartialEq, Eq)]
struct MenuEntry {
    key: String,
    label: String,
    command: String,
}

fn menu_label(locale: &str, preset: &str) -> String {
    match locale {
        "pt-BR" => format!("Comprimir com o DropCut ({preset})"),
        "es" => format!("Comprimir con DropCut ({preset})"),
        _ => format!("Compress with DropCut ({preset})"),
    }
    // Explorer reads one "&" as the mark of a shortcut key and hides it.
    .replace('&', "&&")
}

fn menu_entries(presets: &[ClipPreset], locale: &str, exe: &str) -> Vec<MenuEntry> {
    presets
        .iter()
        .filter(|preset| preset.visible)
        .map(|preset| MenuEntry {
            key: format!(
                "DropCut.Compress.{}",
                preset.id.replace(|c: char| !c.is_ascii_alphanumeric(), "_")
            ),
            label: menu_label(locale, &preset.label),
            command: format!(
                "\"{exe}\" --background-compress --preset-id \"{}\" --input \"%1\"",
                preset.id.replace('"', "")
            ),
        })
        .collect()
}

/// Makes the menu match the presets, the language and the place of this app.
pub fn refresh(app: &AppHandle) -> Result<(), String> {
    // Never from a debug build: `tauri dev` would point every right-click at
    // target\\debug\\dropcut.exe, which is gone on the next rebuild.
    if cfg!(debug_assertions) || cfg!(not(windows)) {
        return Ok(());
    }
    let _changing = CHANGING.lock().unwrap_or_else(|e| e.into_inner());
    let settings = settings::load_settings(app);
    if !settings.context_menu {
        return Ok(());
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let entries = menu_entries(
        &presets::load_presets(app),
        &settings.locale,
        &exe.display().to_string(),
    );
    if registry::matches(&entries) {
        return Ok(());
    }
    registry::replace(&entries, &exe.display().to_string())
}

/// The choice of the user, remembered before anything is touched.
pub fn set_enabled(app: &AppHandle, enabled: bool) -> Result<(), String> {
    {
        let _changing = CHANGING.lock().unwrap_or_else(|e| e.into_inner());
        let mut settings = settings::load_settings(app);
        settings.context_menu = enabled;
        settings::save_settings(app, settings).map_err(|e| e.to_string())?;
        if !enabled {
            return registry::replace(&[], "");
        }
    }
    refresh(app)
}

pub fn is_installed() -> bool {
    std::env::current_exe().is_ok_and(|exe| registry::points_to(&exe.display().to_string()))
}

#[cfg(windows)]
mod registry {
    use super::{MenuEntry, ASSOCIATED_TYPES, ASSOCIATIONS, OWN_PREFIXES};
    use windows_registry::CURRENT_USER;

    fn shell_path(kind: &str) -> String {
        format!("{ASSOCIATIONS}\\{kind}\\shell")
    }

    fn own_keys(kind: &str) -> Vec<String> {
        let Ok(shell) = CURRENT_USER.open(shell_path(kind)) else {
            return Vec::new();
        };
        let Ok(keys) = shell.keys() else {
            return Vec::new();
        };
        keys.filter(|key| OWN_PREFIXES.iter().any(|prefix| key.starts_with(prefix)))
            .collect()
    }

    fn read(kind: &str, key: &str) -> Option<MenuEntry> {
        let path = format!("{}\\{key}", shell_path(kind));
        let value = |path: &str| CURRENT_USER.open(path).ok()?.get_string("").ok();
        Some(MenuEntry {
            key: key.to_string(),
            label: value(&path)?,
            command: value(&format!("{path}\\command"))?,
        })
    }

    pub fn matches(wanted: &[MenuEntry]) -> bool {
        ASSOCIATED_TYPES.iter().all(|kind| {
            own_keys(kind).len() == wanted.len()
                && wanted
                    .iter()
                    .all(|entry| read(kind, &entry.key).as_ref() == Some(entry))
        })
    }

    pub fn points_to(exe: &str) -> bool {
        ASSOCIATED_TYPES.iter().any(|kind| {
            own_keys(kind)
                .iter()
                .filter_map(|key| read(kind, key))
                .any(|entry| entry.command.contains(exe))
        })
    }

    pub fn replace(entries: &[MenuEntry], icon: &str) -> Result<(), String> {
        for kind in ASSOCIATED_TYPES {
            for key in own_keys(kind) {
                CURRENT_USER
                    .remove_tree(format!("{}\\{key}", shell_path(kind)))
                    .map_err(|e| e.to_string())?;
            }
            for entry in entries {
                let path = format!("{}\\{}", shell_path(kind), entry.key);
                let write = || -> windows_registry::Result<()> {
                    let item = CURRENT_USER.create(&path)?;
                    item.set_string("", &entry.label)?;
                    item.set_string("Icon", icon)?;
                    CURRENT_USER
                        .create(format!("{path}\\command"))?
                        .set_string("", &entry.command)
                };
                write().map_err(|e| e.to_string())?;
            }
        }
        Ok(())
    }

    /// Writes to the real menu of the user, so it only runs on the CI machine.
    #[cfg(test)]
    mod tests {
        use super::super::menu_entries;
        use super::*;
        use crate::presets::default_presets;

        #[test]
        fn the_menu_is_written_updated_and_removed() {
            if std::env::var_os("CI").is_none() {
                return;
            }
            let exe = r"C:\Program Files\DropCut\dropcut.exe";
            let mut presets = default_presets();
            let first = menu_entries(&presets, "en", exe);
            replace(&first, exe).expect("written");
            assert!(matches(&first) && points_to(exe));

            presets[0].visible = false;
            presets[1].label = "Trabalho".to_string();
            let second = menu_entries(&presets, "pt-BR", exe);
            assert!(!matches(&second), "a change has to be noticed");
            replace(&second, exe).expect("updated");
            assert!(matches(&second));
            assert_eq!(own_keys(".mp4").len(), 3);

            replace(&[], "").expect("removed");
            assert!(!points_to(exe));
            assert!(ASSOCIATED_TYPES
                .iter()
                .all(|kind| own_keys(kind).is_empty()));
        }
    }
}

#[cfg(not(windows))]
mod registry {
    use super::MenuEntry;

    pub fn matches(_wanted: &[MenuEntry]) -> bool {
        true
    }
    pub fn points_to(_exe: &str) -> bool {
        false
    }
    pub fn replace(_entries: &[MenuEntry], _icon: &str) -> Result<(), String> {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::presets::default_presets;

    #[test]
    fn entries_follow_the_visible_presets_and_the_language() {
        let mut presets = default_presets();
        presets[0].visible = false;
        presets[1].label = "Discord & friends".to_string();
        let entries = menu_entries(&presets, "pt-BR", r"C:\DropCut\dropcut.exe");
        assert_eq!(entries.len(), presets.len() - 1);
        assert_eq!(entries[0].key, "DropCut.Compress.discord_free_20");
        assert_eq!(
            entries[0].label,
            "Comprimir com o DropCut (Discord && friends)"
        );
        assert_eq!(
            entries[0].command,
            r#""C:\DropCut\dropcut.exe" --background-compress --preset-id "discord-free-20" --input "%1""#
        );
    }

    /// The uninstaller finds the entries by these prefixes.
    #[test]
    fn the_uninstaller_knows_every_prefix() {
        let hooks = include_str!("../nsis-hooks.nsh");
        for prefix in OWN_PREFIXES {
            assert!(hooks.contains(&format!("\"{prefix}\"")), "{prefix}");
        }
    }
}
