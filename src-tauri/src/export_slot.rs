//! The one export this process may run, and how to stop it.

use crate::errors::{DropCutError, Result};
use std::process::{Child, ExitStatus};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

#[derive(Clone, Default)]
pub struct ExportSlot(Arc<Slot>);

#[derive(Default)]
struct Slot {
    running: AtomicBool,
    cancelled: AtomicBool,
    /// Held here rather than as a process id: an id can be reused by Windows
    /// for another program between two FFmpeg passes.
    child: Mutex<Option<Child>>,
}

/// Frees the slot when the export ends, whichever way it ends.
pub struct ExportGuard(ExportSlot);

impl Drop for ExportGuard {
    fn drop(&mut self) {
        self.0 .0.running.store(false, Ordering::SeqCst);
    }
}

impl ExportSlot {
    pub fn begin(&self) -> Result<ExportGuard> {
        if self.0.running.swap(true, Ordering::SeqCst) {
            return Err(DropCutError::Busy);
        }
        self.0.cancelled.store(false, Ordering::SeqCst);
        Ok(ExportGuard(self.clone()))
    }

    pub fn is_running(&self) -> bool {
        self.0.running.load(Ordering::SeqCst)
    }

    /// Returns whether there was something to stop.
    pub fn cancel(&self) -> bool {
        if !self.is_running() {
            return false;
        }
        self.0.cancelled.store(true, Ordering::SeqCst);
        if let Some(child) = self.child().as_mut() {
            let _ = child.kill();
        }
        true
    }

    /// Stops the export and waits for it to clean up, for when the app closes.
    /// FFmpeg would otherwise outlive the window, unseen and using the whole CPU.
    pub fn shut_down(&self) {
        self.cancel();
        let deadline = Instant::now() + Duration::from_secs(5);
        while self.is_running() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    pub fn is_cancelled(&self) -> bool {
        self.0.cancelled.load(Ordering::SeqCst)
    }

    pub fn check_cancelled(&self) -> Result<()> {
        if self.is_cancelled() {
            return Err(DropCutError::Cancelled);
        }
        Ok(())
    }

    pub fn attach(&self, child: Child) {
        *self.child() = Some(child);
        // A cancel that arrived while the process was starting found no child.
        if self.is_cancelled() {
            if let Some(child) = self.child().as_mut() {
                let _ = child.kill();
            }
        }
    }

    /// Call after its output has ended, so this does not block a cancel.
    pub fn wait(&self) -> Result<ExitStatus> {
        let child = self.child().take();
        let mut child =
            child.ok_or_else(|| DropCutError::Message("FFmpeg was not running".to_string()))?;
        child
            .wait()
            .map_err(|error| DropCutError::Message(format!("Wait failed: {error}")))
    }

    fn child(&self) -> MutexGuard<'_, Option<Child>> {
        self.0
            .child
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_one_export_at_a_time() {
        let slot = ExportSlot::default();
        let first = slot.begin().expect("free");
        assert_eq!(slot.begin().err().map(|error| error.code()), Some("busy"));
        drop(first);
        assert!(slot.begin().is_ok());
    }

    #[test]
    fn a_new_export_forgets_the_last_cancel() {
        let slot = ExportSlot::default();
        assert!(!slot.cancel(), "nothing to cancel yet");
        let first = slot.begin().expect("free");
        assert!(slot.cancel());
        assert!(slot.check_cancelled().is_err());
        drop(first);
        let _second = slot.begin().expect("free");
        assert!(slot.check_cancelled().is_ok());
    }
}
