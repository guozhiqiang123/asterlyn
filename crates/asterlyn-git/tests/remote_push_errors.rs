use std::fs;
use std::path::Path;
use std::process::Command;

use asterlyn_git::{
    CancellationToken, GitError, GitRepository, PushMode, PushTagMode, RemoteFailureKind,
    RemoteRefFailureReason, RemoteRefKind,
};

fn conflicting_tag_fixture() -> (tempfile::TempDir, std::path::PathBuf, std::path::PathBuf) {
    let directory = tempfile::tempdir().expect("remote temp directory");
    let remote = directory.path().join("remote.git");
    let seed = directory.path().join("seed");
    let local = directory.path().join("local");

    git(directory.path(), &["init", "--bare", path(&remote)]);
    git(directory.path(), &["init", "-b", "main", path(&seed)]);
    configure_identity(&seed);
    fs::write(seed.join("base.txt"), "base\n").expect("seed file");
    git(&seed, &["add", "base.txt"]);
    git(&seed, &["commit", "-m", "Root"]);
    git(&seed, &["remote", "add", "origin", path(&remote)]);
    git(&seed, &["push", "--set-upstream", "origin", "main"]);
    git(&remote, &["symbolic-ref", "HEAD", "refs/heads/main"]);
    git(directory.path(), &["clone", path(&remote), path(&local)]);
    configure_identity(&local);

    let remote_base = git_stdout(&local, &["rev-parse", "HEAD"]);
    git(&local, &["tag", "existing-tag", remote_base.as_str()]);
    git(&local, &["push", "origin", "refs/tags/existing-tag"]);
    fs::write(local.join("local.txt"), "local\n").expect("outgoing file");
    git(&local, &["add", "local.txt"]);
    git(&local, &["commit", "-m", "Local outgoing"]);
    let local_oid = git_stdout(&local, &["rev-parse", "HEAD"]);
    git(
        &local,
        &["tag", "--force", "existing-tag", local_oid.as_str()],
    );
    (directory, remote, local)
}

fn push(
    local: &Path,
    mode: PushMode,
    tags: PushTagMode,
) -> Result<Option<asterlyn_git::PushTagWarning>, GitError> {
    let repository = GitRepository::open(local).unwrap();
    let preview = repository
        .push_preview_with_tags("origin", tags, 0, 100)
        .unwrap();
    repository.push_current_with_options(
        "origin",
        mode,
        tags,
        &preview.preview_token,
        &CancellationToken::new(),
    )
}

#[test]
fn tag_collision_does_not_block_branch_or_new_tags() {
    for mode in [PushMode::Ordinary, PushMode::ForceWithLease] {
        let (_dir, remote, local) = conflicting_tag_fixture();
        let previous = git_stdout(&remote, &["rev-parse", "main"]);
        let tip = git_stdout(&local, &["rev-parse", "HEAD"]);
        git(&local, &["tag", "new-tag"]);
        git(&local, &["tag", "-a", "new-annotated", "-m", "new"]);
        let warning = push(&local, mode, PushTagMode::All).unwrap().unwrap();
        assert!(warning.branch_updated);
        assert_eq!(warning.published, 2);
        assert_eq!(warning.rejected, 1);
        assert_eq!(warning.rejected_names, ["existing-tag"]);
        assert_eq!(git_stdout(&remote, &["rev-parse", "main"]), tip);
        assert_eq!(git_stdout(&remote, &["rev-parse", "new-tag"]), tip);
        assert_eq!(
            git_stdout(&remote, &["rev-parse", "new-annotated"]),
            git_stdout(&local, &["rev-parse", "new-annotated"])
        );
        assert_eq!(
            git_stdout(&remote, &["rev-parse", "existing-tag"]),
            previous
        );
        assert_eq!(git_stdout(&local, &["rev-parse", "existing-tag"]), tip);
    }
}

#[test]
fn a_single_rejected_tag_without_any_update_is_still_a_failure() {
    let (_dir, _remote, local) = conflicting_tag_fixture();
    git(&local, &["push", "origin", "main"]);
    let error = push(&local, PushMode::Ordinary, PushTagMode::All).unwrap_err();
    let GitError::RemoteFailed {
        reason,
        ref_failures,
        ..
    } = error
    else {
        panic!("expected tagged push failure")
    };
    assert_eq!(reason, RemoteFailureKind::Rejected);
    assert!(ref_failures.iter().any(|f| f.primary
        && f.ref_kind == RemoteRefKind::Tag
        && f.ref_name == "existing-tag"
        && f.reason == RemoteRefFailureReason::AlreadyExists));
    git(&local, &["tag", "independent"]);
    let warning = push(&local, PushMode::Ordinary, PushTagMode::All)
        .unwrap()
        .unwrap();
    assert!(!warning.branch_updated);
    assert_eq!(warning.published, 1);
}

#[test]
fn first_publication_configures_the_upstream_even_if_a_tag_is_rejected() {
    let (_dir, remote, local) = conflicting_tag_fixture();
    git(&local, &["checkout", "-b", "publish-me"]);
    let warning = push(&local, PushMode::Ordinary, PushTagMode::All)
        .unwrap()
        .unwrap();
    assert!(warning.branch_updated);
    assert_eq!(warning.published, 0);
    assert_eq!(
        git_stdout(&local, &["rev-parse", "--abbrev-ref", "@{upstream}"]),
        "origin/publish-me"
    );
    assert_eq!(
        git_stdout(&remote, &["rev-parse", "publish-me"]),
        git_stdout(&local, &["rev-parse", "HEAD"])
    );
}

#[test]
fn follow_tags_publishes_only_missing_reachable_annotated_tags() {
    let (_dir, remote, local) = conflicting_tag_fixture();
    let previous = git_stdout(&remote, &["rev-parse", "existing-tag"]);
    git(
        &local,
        &["tag", "-f", "-a", "existing-tag", "-m", "collision"],
    );
    git(&local, &["tag", "lightweight"]);
    git(&local, &["tag", "-a", "release/v1", "-m", "new"]);
    assert_eq!(
        push(&local, PushMode::Ordinary, PushTagMode::CurrentBranch).unwrap(),
        None
    );
    assert_eq!(
        git_stdout(&remote, &["tag", "--list"]),
        "existing-tag\nrelease/v1"
    );
    assert_eq!(
        git_stdout(&remote, &["rev-parse", "existing-tag"]),
        previous
    );
    assert_eq!(
        git_stdout(&remote, &["rev-parse", "main"]),
        git_stdout(&local, &["rev-parse", "HEAD"])
    );
    assert_eq!(
        push(&local, PushMode::Ordinary, PushTagMode::CurrentBranch).unwrap(),
        None
    );
}

#[test]
fn branch_rejection_cannot_be_mistaken_for_partial_push_success() {
    let (_dir, remote, local) = conflicting_tag_fixture();
    let base = git_stdout(&remote, &["rev-parse", "main"]);
    git(&local, &["tag", "new-tag"]);
    git(&remote, &["config", "receive.denyCurrentBranch", "refuse"]);
    git(&remote, &["config", "core.bare", "false"]);
    let error = push(&local, PushMode::Ordinary, PushTagMode::All).unwrap_err();
    assert!(matches!(error, GitError::RemoteFailed { .. }));
    assert_eq!(git_stdout(&remote, &["rev-parse", "main"]), base);
}

fn configure_identity(repository: &Path) {
    git(repository, &["config", "user.name", "Asterlyn Test"]);
    git(
        repository,
        &["config", "user.email", "test@asterlyn.invalid"],
    );
}

fn git(repository: &Path, args: &[&str]) {
    let output = Command::new("git")
        .args(args)
        .current_dir(repository)
        .output()
        .expect("git starts");
    assert!(
        output.status.success(),
        "git {args:?} failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
}

fn git_stdout(repository: &Path, args: &[&str]) -> String {
    let output = Command::new("git")
        .args(args)
        .current_dir(repository)
        .output()
        .expect("git starts");
    assert!(
        output.status.success(),
        "git {args:?} failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8_lossy(&output.stdout).trim().to_string()
}

fn path(path: &Path) -> &str {
    path.to_str().expect("fixture path is UTF-8")
}
