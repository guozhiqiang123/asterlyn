use std::collections::HashSet;
use std::ffi::OsString;

use super::{GitRepository, PushTargetContext};
use crate::{CancellationToken, GitError, PushMode, PushTagMode, PushTagSummary, PushTagWarning};

impl GitRepository {
    pub(super) fn publish_reviewed_refs(
        &self,
        target: &PushTargetContext,
        mode: PushMode,
        tag_mode: PushTagMode,
        tags: &[PushTagSummary],
        cancellation: &CancellationToken,
    ) -> Result<Option<PushTagWarning>, GitError> {
        let mut args: Vec<OsString> = [
            "-c",
            "push.followTags=false",
            "-c",
            "push.recurseSubmodules=no",
            "push",
            "--porcelain",
            "--no-progress",
            "--no-mirror",
            "--no-signed",
            "--recurse-submodules=no",
        ]
        .into_iter()
        .map(Into::into)
        .collect();
        let leased = mode == PushMode::ForceWithLease;
        if leased {
            let base = target
                .comparison_base_oid
                .as_deref()
                .expect("lease was validated");
            args.push(format!("--force-with-lease={}:{}", target.destination_ref, base).into());
        } else {
            args.push("--no-force".into());
        }
        let branch = format!("{}:{}", target.head_oid, target.destination_ref);
        let mut selected: Vec<_> = tags.iter().collect();
        let mut skipped = Vec::new();
        // Ask Git which annotated tags it would follow. Pin the actual write to the
        // approved object IDs even if a tag moves or appears during the remote read.
        // For a leased push, exclude known collisions before the atomic write so a
        // failed lease can never publish tags on its own.
        if !tags.is_empty() && (tag_mode == PushTagMode::CurrentBranch || leased) {
            let follow = tag_mode == PushTagMode::CurrentBranch;
            let mut probe = args.clone();
            probe.extend(
                [
                    "--dry-run",
                    "--no-verify",
                    if follow {
                        "--follow-tags"
                    } else {
                        "--no-follow-tags"
                    },
                ]
                .map(OsString::from),
            );
            probe.extend(["--", &target.remote, &branch].map(OsString::from));
            if !follow {
                probe.extend(selected.iter().map(|tag| tag_refspec(tag)));
            }
            let output = self.remote_output("push", probe, cancellation, false, false)?;
            let report = parse_report(&output.stdout, &target.destination_ref, &selected, follow);
            if !output.status.success()
                && (output.status.code() != Some(1)
                    || follow
                    || !report
                        .as_ref()
                        .is_some_and(|r| r.only_collisions && r.has_partial_success()))
            {
                return Self::checked_remote_output("push", &target.remote, output).map(|_| None);
            }
            let report = report.ok_or_else(|| GitError::Parse {
                context: "preview remote tag selection".into(),
                message:
                    "Git did not confirm the reviewed ref selection. Refresh and review Push again."
                        .into(),
            })?;
            selected.retain(|tag| report.published.contains(tag.full_ref.as_str()));
            skipped = report.rejected;
        }
        if leased && !selected.is_empty() {
            args.push("--atomic".into());
        }
        args.extend(["--no-follow-tags", "--", &target.remote, &branch].map(OsString::from));
        // Explicit refspecs are the reviewed equivalent of --tags. Never force a tag.
        args.extend(selected.iter().map(|tag| tag_refspec(tag)));
        let output = self.remote_output("push", args, cancellation, true, true)?;
        if output.status.success() && skipped.is_empty() {
            return Ok(None);
        }
        if (output.status.success() || (!leased && output.status.code() == Some(1)))
            && let Some(mut report) =
                parse_report(&output.stdout, &target.destination_ref, &selected, false)
        {
            report.rejected.extend(skipped);
            if report.has_partial_success() || output.status.success() {
                return Ok(Some(report.warning()));
            }
        }
        if output.status.success() {
            return Err(GitError::Parse {
                context: "push result".into(),
                message: "The push completed with skipped tags, but its individual results were unavailable. Inspect the remote before retrying.".into(),
            });
        }
        Self::checked_remote_output("push", &target.remote, output).map(|_| None)
    }
}

fn tag_refspec(tag: &PushTagSummary) -> OsString {
    format!("{}:{}", tag.object_oid, tag.full_ref).into()
}

struct RefReport<'a> {
    branch_updated: bool,
    published: HashSet<&'a str>,
    rejected: Vec<&'a str>,
    only_collisions: bool,
}

impl RefReport<'_> {
    fn has_partial_success(&self) -> bool {
        !self.rejected.is_empty() && (self.branch_updated || !self.published.is_empty())
    }

    fn warning(self) -> PushTagWarning {
        PushTagWarning {
            branch_updated: self.branch_updated,
            published: self.published.len(),
            rejected: self.rejected.len(),
            rejected_names: self
                .rejected
                .iter()
                .take(8)
                .map(|name| name.chars().take(256).collect())
                .collect(),
        }
    }
}

// Only stdout's complete Git porcelain records can prove a partial success. Never
// infer it from an exit code, free-form server diagnostics, or a truncated error list.
fn parse_report<'a>(
    stdout: &[u8],
    destination: &str,
    tags: &[&'a PushTagSummary],
    follow: bool,
) -> Option<RefReport<'a>> {
    let text = std::str::from_utf8(stdout).ok()?;
    let mut branch = None;
    let mut seen = HashSet::new();
    let mut published = HashSet::new();
    let mut rejected = Vec::new();
    let mut only_collisions = true;
    let mut done = false;
    for line in text.lines() {
        if done {
            return None;
        }
        if line == "Done" {
            done = true;
            continue;
        }
        if line.starts_with("To ") || line.is_empty() {
            continue;
        }
        let mut fields = line.splitn(3, '\t');
        let flag = fields.next()?;
        let (_, reference) = fields.next()?.rsplit_once(':')?;
        let summary = fields.next()?;
        if !seen.insert(reference) {
            return None;
        }
        if reference == destination {
            branch = Some(match flag {
                " " | "*" | "+" => true,
                "=" => false,
                _ => return None,
            });
            continue;
        }
        let index = tags
            .binary_search_by_key(&reference, |tag| tag.full_ref.as_str())
            .ok()?;
        let tag = tags[index];
        match flag {
            "*" => {
                published.insert(tag.full_ref.as_str());
            }
            "=" => {}
            "!" if summary.starts_with("[rejected]")
                || summary.starts_with("[remote rejected]") =>
            {
                only_collisions &= summary == "[rejected] (already exists)";
                rejected.push(tag.name.as_str());
            }
            _ => return None,
        }
    }
    if !done || (!follow && seen.len() != tags.len() + 1) {
        return None;
    }
    Some(RefReport {
        branch_updated: branch?,
        published,
        rejected,
        only_collisions,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn partial_success_needs_a_complete_unambiguous_report_for_the_reviewed_destination() {
        let tag = PushTagSummary {
            name: "v1".into(),
            full_ref: "refs/tags/v1".into(),
            object_oid: "a".repeat(40),
        };
        let branch = " \tHEAD:refs/heads/main\ta..b\n";
        let rejection = "!\ta:refs/tags/v1\t[rejected] (already exists)\n";
        let parse = |text: &str| parse_report(text.as_bytes(), "refs/heads/main", &[&tag], false);
        assert!(
            parse(&format!("{branch}{rejection}Done\n"))
                .unwrap()
                .has_partial_success()
        );
        for bad in [
            format!("{rejection}Done\n"),
            format!("{branch}{rejection}"),
            format!("{branch}{branch}{rejection}Done\n"),
            format!("{branch}{rejection}Done\n{branch}Done\n"),
            format!("{branch}{rejection}Done\n").replace("main", "other"),
            format!("{branch}{rejection}Done\n").replace("/v1", "/unknown"),
            format!("{branch}{rejection}Done\n").replace("[rejected]", "[remote failure]"),
        ] {
            assert!(parse(&bad).is_none());
        }
    }
}
