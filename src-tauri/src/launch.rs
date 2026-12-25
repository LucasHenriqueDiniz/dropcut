//! What Explorer, or the person, started this process for.

use serde::{Deserialize, Serialize};

/// One video to compress. Without a size it goes to the one people send the most:
/// the default of the app, which starts as the Discord limit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Job {
    pub input: String,
    pub preset_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Launch {
    Window,
    /// The window, with this video already open.
    Edit(String),
    /// The small progress window alone.
    Compress(Vec<Job>),
    /// No window: the installer wants the right-click menu to be there at once.
    Menu,
}

pub const EDIT_FLAG: &str = "--edit";
pub const COMPRESS_FLAG: &str = "--background-compress";
/// Written in `nsis-hooks.nsh` too.
const MENU_FLAG: &str = "--refresh-menu";

/// Reads the command line, program name included.
///
/// A path on its own is a file dropped on the icon of DropCut, which can be many
/// at once, or the main line of the right-click menu.
pub fn read(args: &[String]) -> Launch {
    let args = args.get(1..).unwrap_or_default();
    let value = |name: &str| {
        args.iter()
            .position(|arg| arg == name)
            .and_then(|index| args.get(index + 1))
            .cloned()
    };

    if args.iter().any(|arg| arg == MENU_FLAG) {
        return Launch::Menu;
    }
    if let Some(path) = value(EDIT_FLAG) {
        return Launch::Edit(path);
    }
    if args.iter().any(|arg| arg == COMPRESS_FLAG) {
        return Launch::Compress(vec![Job {
            // Without a path the export fails on its own, and says so.
            input: value("--input").unwrap_or_default(),
            preset_id: value("--preset-id"),
        }]);
    }

    let dropped: Vec<Job> = args
        .iter()
        .filter(|arg| !arg.starts_with("--"))
        .map(|input| Job {
            input: input.clone(),
            preset_id: None,
        })
        .collect();
    if dropped.is_empty() {
        Launch::Window
    } else {
        Launch::Compress(dropped)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn launch(args: &[&str]) -> Launch {
        let mut all = vec![r"C:\DropCut\dropcut.exe".to_string()];
        all.extend(args.iter().map(ToString::to_string));
        read(&all)
    }

    fn job(input: &str, preset_id: Option<&str>) -> Job {
        Job {
            input: input.to_string(),
            preset_id: preset_id.map(str::to_string),
        }
    }

    #[test]
    fn opening_the_app_opens_its_window() {
        assert_eq!(launch(&[]), Launch::Window);
        assert_eq!(launch(&["--unknown"]), Launch::Window);
        assert_eq!(read(&[]), Launch::Window);
    }

    #[test]
    fn a_size_of_the_menu_is_one_job() {
        assert_eq!(
            launch(&[
                "--background-compress",
                "--preset-id",
                "discord-nitro",
                "--input",
                r"C:\a b\c.mp4"
            ]),
            Launch::Compress(vec![job(r"C:\a b\c.mp4", Some("discord-nitro"))])
        );
    }

    #[test]
    fn videos_dropped_on_the_icon_take_the_main_size() {
        assert_eq!(
            launch(&[r"C:\a.mp4", r"D:\férias\b c.mov"]),
            Launch::Compress(vec![
                job(r"C:\a.mp4", None),
                job(r"D:\férias\b c.mov", None)
            ])
        );
    }

    #[test]
    fn the_editor_opens_with_the_video() {
        assert_eq!(
            launch(&["--edit", r"C:\a.mp4"]),
            Launch::Edit(r"C:\a.mp4".to_string())
        );
        assert_eq!(launch(&["--edit"]), Launch::Window);
    }

    #[test]
    fn the_installer_asks_for_the_menu_alone() {
        assert_eq!(launch(&[MENU_FLAG]), Launch::Menu);
        assert!(include_str!("../nsis-hooks.nsh").contains(MENU_FLAG));
    }
}
