//! The entries in the right-click menu of Windows Explorer.

use crate::launch::{COMPRESS_FLAG, EDIT_FLAG};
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

/// One line of the menu. It either runs a command or opens another menu.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
struct MenuEntry {
    key: String,
    label: String,
    command: String,
    items: Vec<MenuEntry>,
    /// A thin line above this one.
    separated: bool,
}

struct Words {
    discord: &'static str,
    other: &'static str,
    edit: &'static str,
}

fn words(locale: &str) -> Words {
    match locale {
        "pt-BR" => Words {
            discord: "Comprimir para o Discord",
            other: "Comprimir com o DropCut",
            edit: "Abrir no editor",
        },
        "es" => Words {
            discord: "Comprimir para Discord",
            other: "Comprimir con DropCut",
            edit: "Abrir en el editor",
        },
        _ => Words {
            discord: "Compress for Discord",
            other: "Compress with DropCut",
            edit: "Open in the editor",
        },
    }
}

/// The menu can be there before the app was ever opened, and so before it knows
/// the language of the person. Windows does.
#[cfg(windows)]
fn windows_language() -> &'static str {
    use windows_sys::Win32::Globalization::GetUserDefaultUILanguage;
    // SAFETY: only returns a number.
    language_of(unsafe { GetUserDefaultUILanguage() })
}

#[cfg(not(windows))]
fn windows_language() -> &'static str {
    language_of(0)
}

/// The low ten bits are the language, and the others the country.
fn language_of(id: u16) -> &'static str {
    match id & 0x3ff {
        0x16 => "pt-BR",
        0x0a => "es",
        _ => "en",
    }
}

/// Explorer reads one "&" as the mark of a shortcut key and hides it.
fn shown(label: &str) -> String {
    label.replace('&', "&&")
}

/// Two lines: the size most people want, one click away, and everything else
/// inside "DropCut". Four long lines side by side made people read all of them.
///
/// Explorer orders them by key, so the numbers in the keys are the order. The
/// start of the two outer keys is the one the uninstaller of every version knows.
fn menu_entries(presets: &[ClipPreset], main_id: &str, locale: &str, exe: &str) -> Vec<MenuEntry> {
    let words = words(locale);
    let Some(main) = presets::main_preset(presets, main_id) else {
        return Vec::new();
    };
    let is_discord = main.id.starts_with("discord-");
    let verb = if is_discord {
        words.discord
    } else {
        words.other
    };

    let mut items: Vec<MenuEntry> = presets
        .iter()
        .filter(|preset| preset.visible && preset.id != main.id)
        .enumerate()
        .map(|(index, preset)| MenuEntry {
            key: format!("{index:02}"),
            label: shown(&preset.label),
            command: format!(
                "\"{exe}\" {COMPRESS_FLAG} --preset-id \"{}\" --input \"%1\"",
                preset.id.replace('"', "")
            ),
            ..MenuEntry::default()
        })
        .collect();
    items.push(MenuEntry {
        key: "99".to_string(),
        label: words.edit.to_string(),
        command: format!("\"{exe}\" {EDIT_FLAG} \"%1\""),
        separated: !items.is_empty(),
        ..MenuEntry::default()
    });

    vec![
        MenuEntry {
            key: "DropCut.Compress.1".to_string(),
            label: shown(&format!("{verb} ({})", main.label)),
            // Only the path, the same as a file dropped on the icon.
            command: format!("\"{exe}\" \"%1\""),
            ..MenuEntry::default()
        },
        MenuEntry {
            key: "DropCut.Compress.2".to_string(),
            label: "DropCut".to_string(),
            items,
            ..MenuEntry::default()
        },
    ]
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
    let locale = match settings.locale.as_str() {
        "" => windows_language(),
        chosen => chosen,
    };
    let entries = menu_entries(
        &presets::load_presets(app),
        &settings.menu_preset_id,
        locale,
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

    /// Marks a line of a submenu that has a separator above it.
    const SEPARATOR_BEFORE: u32 = 0x20;

    fn read(path: &str, key: &str) -> Option<MenuEntry> {
        let item = CURRENT_USER.open(path).ok()?;
        let inner = format!("{path}\\shell");
        let mut keys: Vec<String> = CURRENT_USER
            .open(&inner)
            .and_then(|shell| shell.keys().map(Iterator::collect))
            .unwrap_or_default();
        keys.sort();
        let items: Vec<MenuEntry> = keys
            .iter()
            .filter_map(|key| read(&format!("{inner}\\{key}"), key))
            .collect();
        Some(MenuEntry {
            key: key.to_string(),
            label: item.get_string("MUIVerb").ok()?,
            command: CURRENT_USER
                .open(format!("{path}\\command"))
                .and_then(|command| command.get_string(""))
                .unwrap_or_default(),
            separated: item.get_u32("CommandFlags").unwrap_or(0) & SEPARATOR_BEFORE != 0,
            items,
        })
    }

    fn read_top(kind: &str, key: &str) -> Option<MenuEntry> {
        read(&format!("{}\\{key}", shell_path(kind)), key)
    }

    fn write(path: &str, entry: &MenuEntry, icon: Option<&str>) -> windows_registry::Result<()> {
        let item = CURRENT_USER.create(path)?;
        item.set_string("MUIVerb", &entry.label)?;
        if let Some(icon) = icon {
            item.set_string("Icon", icon)?;
        }
        if entry.separated {
            item.set_u32("CommandFlags", SEPARATOR_BEFORE)?;
        }
        if entry.items.is_empty() {
            // Without this Explorer hides the line when more than 15 files are
            // selected.
            item.set_string("MultiSelectModel", "Player")?;
            return CURRENT_USER
                .create(format!("{path}\\command"))?
                .set_string("", &entry.command);
        }
        // Empty on purpose: it says that the lines are in the keys below.
        item.set_string("SubCommands", "")?;
        for inner in &entry.items {
            write(&format!("{path}\\shell\\{}", inner.key), inner, None)?;
        }
        Ok(())
    }

    pub fn matches(wanted: &[MenuEntry]) -> bool {
        ASSOCIATED_TYPES.iter().all(|kind| {
            own_keys(kind).len() == wanted.len()
                && wanted
                    .iter()
                    .all(|entry| read_top(kind, &entry.key).as_ref() == Some(entry))
        })
    }

    pub fn points_to(exe: &str) -> bool {
        ASSOCIATED_TYPES.iter().any(|kind| {
            own_keys(kind)
                .iter()
                .filter_map(|key| read_top(kind, key))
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
                write(&path, entry, Some(icon)).map_err(|e| e.to_string())?;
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
            // What 0.2.2 left behind, on this and on every other type.
            for kind in ASSOCIATED_TYPES {
                let old = format!("{}\\DropCut.Compress.discord_free", shell_path(kind));
                CURRENT_USER.create(old).expect("old entry");
            }
            let first = menu_entries(&presets, "discord-free-20", "en", exe);
            assert!(!matches(&first));
            replace(&first, exe).expect("written");
            assert!(matches(&first) && points_to(exe));

            presets[0].visible = false;
            presets[1].label = "Trabalho".to_string();
            let second = menu_entries(&presets, "discord-free-20", "pt-BR", exe);
            assert!(!matches(&second), "a change has to be noticed");
            replace(&second, exe).expect("updated");
            assert!(matches(&second));
            assert_eq!(own_keys(".mp4").len(), 2);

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
    use crate::launch::{self, Job, Launch};
    use crate::presets::default_presets;

    const EXE: &str = r"C:\DropCut\dropcut.exe";

    #[test]
    fn the_language_of_windows_is_understood_from_any_country() {
        // Brazil, Portugal, Spain, Mexico, the United States and Japan.
        let ids = [0x0416, 0x0816, 0x0c0a, 0x080a, 0x0409, 0x0411];
        assert_eq!(
            ids.map(language_of),
            ["pt-BR", "pt-BR", "es", "es", "en", "en"]
        );
    }

    #[test]
    fn the_discord_size_is_outside_and_the_rest_is_inside() {
        let entries = menu_entries(&default_presets(), "discord-free-20", "pt-BR", EXE);
        assert_eq!(entries[0].label, "Comprimir para o Discord (20 MB)");
        assert_eq!(entries[0].command, r#""C:\DropCut\dropcut.exe" "%1""#);

        let inside: Vec<&str> = entries[1].items.iter().map(|item| &*item.label).collect();
        assert_eq!(inside, ["10 MB", "50 MB", "500 MB", "Abrir no editor"]);
        assert_eq!(
            entries[1].items[1].command,
            r#""C:\DropCut\dropcut.exe" --background-compress --preset-id "discord-nitro" --input "%1""#
        );
        assert_eq!(
            entries[1].items[3].command,
            r#""C:\DropCut\dropcut.exe" --edit "%1""#
        );
    }

    #[test]
    fn a_size_of_the_person_is_not_called_a_discord_one() {
        let mut presets = default_presets();
        for preset in &mut presets {
            preset.visible = false;
        }
        presets[2].id = "custom-1".to_string();
        presets[2].label = "Mãe & pai".to_string();
        presets[2].visible = true;
        let entries = menu_entries(&presets, "custom-1", "es", EXE);
        assert_eq!(entries[0].label, "Comprimir con DropCut (Mãe && pai)");
        assert_eq!(entries[1].items.len(), 1);
        assert!(!entries[1].items[0].separated);
    }

    /// What the menu writes is what the app reads when Explorer starts it.
    #[test]
    fn the_app_understands_its_own_menu() {
        let words = |command: &str| -> Vec<String> {
            command
                .split('"')
                .flat_map(|part| match part.trim() {
                    "" => vec![],
                    EXE | "%1" | "discord-nitro" => vec![part.to_string()],
                    flags => flags.split(' ').map(str::to_string).collect(),
                })
                .collect()
        };
        let entries = menu_entries(&default_presets(), "discord-free-20", "en", EXE);
        let job = |preset_id: Option<&str>| {
            Launch::Compress(vec![Job {
                input: "%1".to_string(),
                preset_id: preset_id.map(str::to_string),
            }])
        };
        assert_eq!(launch::read(&words(&entries[0].command)), job(None));
        assert_eq!(
            launch::read(&words(&entries[1].items[1].command)),
            job(Some("discord-nitro"))
        );
        assert_eq!(
            launch::read(&words(&entries[1].items[3].command)),
            Launch::Edit("%1".to_string())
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
