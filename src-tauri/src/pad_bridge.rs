//! PS4 and PS5 pads as Xbox pads, for every project, with no Steam Input or DS4Windows.
//!
//! The launcher carries an `xinput1_4.dll` of its own (built from `pad-bridge/`, inside
//! VILauncher.exe). Windows looks for a program's DLLs in the program's own folder first,
//! so with this file beside a project's program the game's XInput calls come here: Xbox
//! pads go on to the system's XInput, and DualShock 4, DualSense and DualSense Edge pads,
//! read from HID over USB or Bluetooth, fill the free slots with their sticks, triggers and
//! rumble. The file is put back before every Play, so a project's update or rebuild that
//! clears its folder does not lose it. On by default; turned off, Play takes it away.
//! A different `xinput1_4.dll` that a project ships is never replaced or removed.

use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

/// The bridge, empty on systems without one.
const DLL: &[u8] = include_bytes!(env!("PAD_BRIDGE_DLL"));
/// The name Windows looks for beside the program.
pub const FILE: &str = "xinput1_4.dll";
/// Inside the bridge (pad-bridge/src/lib.rs): a file without it is not the launcher's.
const MARKER: &[u8] = b"VILAUNCHER-PAD-BRIDGE/";

static ON: AtomicBool = AtomicBool::new(true);

/// The player's setting, applied at the next Play.
pub fn configure(on: bool) {
    ON.store(on, Ordering::Relaxed);
}

/// Whether this launcher carries a bridge (Windows builds).
pub fn available() -> bool {
    !DLL.is_empty()
}

fn ours(bytes: &[u8]) -> bool {
    bytes.windows(MARKER.len()).any(|w| w == MARKER)
}

/// Puts the bridge beside the program in `dir`, or takes it away when the setting is off.
/// Returns a line for the Play log when something changed or could not be done. Never an
/// error: a game without the bridge still starts.
pub fn prepare(dir: &Path) -> Option<String> {
    prepare_with(dir, ON.load(Ordering::Relaxed), DLL)
}

fn prepare_with(dir: &Path, on: bool, dll: &[u8]) -> Option<String> {
    if dll.is_empty() {
        return None;
    }
    let path = dir.join(FILE);
    let existing = std::fs::read(&path).ok();
    if let Some(bytes) = &existing {
        if !ours(bytes) {
            return on.then(|| {
                format!(
                    "PS4/PS5 controllers: this program already has its own {FILE}, so it is left as it is and the launcher's controller bridge is not used."
                )
            });
        }
    }
    if !on {
        existing.as_ref()?;
        return Some(match std::fs::remove_file(&path) {
            Ok(()) => {
                "PS4/PS5 controllers: the bridge is off; removed it from the program's folder."
                    .into()
            }
            Err(error) => format!("PS4/PS5 controllers: could not remove the bridge ({error})."),
        });
    }
    if existing.as_deref() == Some(dll) {
        return None;
    }
    // Written beside it first, so a program never finds half a DLL.
    let partial = dir.join(format!("{FILE}.vilauncher-new"));
    let written = std::fs::write(&partial, dll).and_then(|_| std::fs::rename(&partial, &path));
    Some(match written {
        Ok(()) => "PS4/PS5 controllers: put the launcher's controller bridge beside the program; DualShock 4 and DualSense pads play as Xbox pads.".into(),
        Err(error) => {
            let _ = std::fs::remove_file(&partial);
            format!("PS4/PS5 controllers: could not put the bridge beside the program ({error}). PS pads only work if the game reads them itself.")
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "vilauncher-pad-bridge-{name}-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    const BRIDGE: &[u8] = b"MZ...VILAUNCHER-PAD-BRIDGE/1...";

    #[test]
    fn puts_the_bridge_and_keeps_it_current() {
        let dir = folder("put");
        assert!(prepare_with(&dir, true, BRIDGE).is_some());
        assert_eq!(std::fs::read(dir.join(FILE)).unwrap(), BRIDGE);
        // The same file: nothing to say.
        assert_eq!(prepare_with(&dir, true, BRIDGE), None);
        // An older bridge is replaced.
        let newer = b"MZ...VILAUNCHER-PAD-BRIDGE/2...";
        assert!(prepare_with(&dir, true, newer).is_some());
        assert_eq!(std::fs::read(dir.join(FILE)).unwrap(), newer);
        assert!(!dir.join(format!("{FILE}.vilauncher-new")).exists());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn turning_it_off_removes_only_the_launcher_s_file() {
        let dir = folder("off");
        assert_eq!(prepare_with(&dir, false, BRIDGE), None);
        prepare_with(&dir, true, BRIDGE);
        assert!(prepare_with(&dir, false, BRIDGE).is_some());
        assert!(!dir.join(FILE).exists());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_project_s_own_xinput_is_left_alone() {
        let dir = folder("own");
        std::fs::write(dir.join(FILE), b"MZ someone else's").unwrap();
        assert!(prepare_with(&dir, true, BRIDGE).is_some());
        assert_eq!(prepare_with(&dir, false, BRIDGE), None);
        assert_eq!(std::fs::read(dir.join(FILE)).unwrap(), b"MZ someone else's");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn no_bridge_changes_nothing() {
        let dir = folder("none");
        assert_eq!(prepare_with(&dir, true, b""), None);
        assert!(!dir.join(FILE).exists());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_windows_launcher_carries_a_marked_bridge() {
        if cfg!(windows) {
            assert!(available());
            assert!(ours(DLL));
        }
    }
}
