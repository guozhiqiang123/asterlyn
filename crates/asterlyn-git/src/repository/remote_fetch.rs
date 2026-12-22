use std::ffi::OsString;

use super::{GitRepository, canonical_fetch_refspec};
use crate::{CancellationToken, FetchTagMode, GitError, RemoteFailureKind};

impl GitRepository {
    pub fn fetch_remote(
        &self,
        remote: &str,
        cancellation: &CancellationToken,
    ) -> Result<(), GitError> {
        self.fetch_remote_with_tags(remote, FetchTagMode::All, cancellation)
    }

    pub fn fetch_remote_branches(
        &self,
        remote: &str,
        cancellation: &CancellationToken,
    ) -> Result<(), GitError> {
        self.fetch_remote_with_tags(remote, FetchTagMode::None, cancellation)
    }

    pub fn fetch_remote_with_tags(
        &self,
        remote: &str,
        mode: FetchTagMode,
        cancellation: &CancellationToken,
    ) -> Result<(), GitError> {
        self.ensure_no_repository_operation("fetch")?;
        let remote = self.validated_remote(remote, false)?;
        let mut args = vec![
            OsString::from("fetch"),
            OsString::from("--atomic"),
            OsString::from("--no-prune"),
            OsString::from("--no-prune-tags"),
            OsString::from("--no-recurse-submodules"),
        ];
        match mode {
            FetchTagMode::None => args.push("--no-tags".into()),
            // Git follows new tags for fetched history, respecting remote.<name>.tagOpt.
            FetchTagMode::Follow => {}
            FetchTagMode::All => args.push("--tags".into()),
        }
        args.extend([
            OsString::from("--"),
            OsString::from(&remote.name),
            OsString::from(canonical_fetch_refspec(&remote.name)),
        ]);
        match self.run_remote_operation("fetch", &remote.name, args, cancellation, true, false) {
            // A remote configured with --tags may reject the atomic fetch. Keep branch
            // updates available without overwriting a local tag or weakening manual Fetch.
            Err(GitError::RemoteFailed {
                reason: RemoteFailureKind::TagConflict,
                ..
            }) if mode == FetchTagMode::Follow => {
                self.fetch_remote_branches(&remote.name, cancellation)
            }
            result => result.map(|_| ()),
        }
    }
}
