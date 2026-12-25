//! Makes FFmpeg end together with DropCut, whatever ends DropCut.
//!
//! Closing the window stops the export, but Task Manager, a crash or the
//! installer of a new version give the app no time to do it. FFmpeg went on
//! alone, and kept its own file locked for the update.

use std::io::{Error, Result};
use std::mem::size_of;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::process::Child;
use std::sync::OnceLock;
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
    SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};

/// Windows ends every process of a job when the last handle to it closes, and it
/// closes the handles of a process that dies.
struct Job(OwnedHandle);

impl Job {
    fn new() -> Result<Self> {
        // SAFETY: both pointers may be null, and the result is checked.
        let handle = unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) };
        if handle.is_null() {
            return Err(Error::last_os_error());
        }
        // SAFETY: the handle is valid, and nothing else owns it.
        let job = Self(unsafe { OwnedHandle::from_raw_handle(handle) });

        let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        // SAFETY: the pointer and the size describe `limits`, which outlives the call.
        let accepted = unsafe {
            SetInformationJobObject(
                job.0.as_raw_handle(),
                JobObjectExtendedLimitInformation,
                std::ptr::from_ref(&limits).cast(),
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            )
        };
        if accepted == 0 {
            return Err(Error::last_os_error());
        }
        Ok(job)
    }

    fn add(&self, child: &Child) -> Result<()> {
        // SAFETY: both handles are open for as long as the two borrows.
        let added =
            unsafe { AssignProcessToJobObject(self.0.as_raw_handle(), child.as_raw_handle()) };
        if added == 0 {
            return Err(Error::last_os_error());
        }
        Ok(())
    }
}

/// Failing here only loses the safety net, so the export goes on.
pub fn end_with_the_app(child: &Child) {
    static JOB: OnceLock<Option<Job>> = OnceLock::new();
    let job = JOB.get_or_init(|| {
        Job::new()
            .inspect_err(|error| log::warn!("FFmpeg may outlive the app: {error}"))
            .ok()
    });
    if let Some(Err(error)) = job.as_ref().map(|job| job.add(child)) {
        log::warn!("This FFmpeg may outlive the app: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};

    #[test]
    fn a_child_ends_when_the_job_closes() {
        let job = Job::new().expect("job");
        let mut child = Command::new("ping")
            .args(["-n", "60", "127.0.0.1"])
            .stdout(Stdio::null())
            .spawn()
            .expect("ping");
        job.add(&child).expect("add");
        assert!(child.try_wait().expect("running").is_none());

        drop(job);
        let deadline = Instant::now() + Duration::from_secs(10);
        while child.try_wait().expect("status").is_none() {
            assert!(Instant::now() < deadline, "the child is still running");
            std::thread::sleep(Duration::from_millis(50));
        }
    }
}
