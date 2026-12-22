#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RepositorySnapshot {
    pub root: String,
    pub git_dir: String,
    pub repository_roots: Vec<GitRootDescriptor>,
    pub branch: BranchState,
    pub operation: Option<GitOperationSnapshot>,
    pub changes: Vec<FileChange>,
    pub commits: Vec<CommitSummary>,
    pub branches: Vec<BranchSummary>,
    pub remotes: Vec<RemoteSummary>,
    pub untracked_state: UntrackedState,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct RepositoryReadPlan {
    pub working_tree: bool,
    pub head: bool,
    pub refs: bool,
    pub history: bool,
    pub operation: bool,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RepositorySliceSnapshot {
    pub root: String,
    pub git_dir: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repository_roots: Option<Vec<GitRootDescriptor>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub branch: Option<BranchState>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub operation: Option<Option<GitOperationSnapshot>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub changes: Option<Vec<FileChange>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub commits: Option<Vec<CommitSummary>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub branches: Option<Vec<BranchSummary>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub remotes: Option<Vec<RemoteSummary>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub untracked_state: Option<UntrackedState>,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum GitOperationKind {
    Merge,
    CherryPick,
    Rebase,
    Squash,
    Revert,
    Bisect,
}

impl GitOperationKind {
    pub fn label(self) -> &'static str {
        match self {
            Self::Merge => "merge",
            Self::CherryPick => "cherry-pick",
            Self::Rebase => "rebase",
            Self::Squash => "squash",
            Self::Revert => "revert",
            Self::Bisect => "bisect",
        }
    }
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum GitOperationPhase {
    Conflicted,
    Paused,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum GitOperationAction {
    Continue,
    Skip,
    Abort,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitConflictFile {
    pub path: String,
    pub base_oid: Option<String>,
    pub ours_oid: Option<String>,
    pub theirs_oid: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitOperationProgress {
    pub current: Option<u32>,
    pub total: Option<u32>,
    pub detail: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitOperationSnapshot {
    #[serde(default = "primary_repository_id")]
    pub repository_id: String,
    pub kind: GitOperationKind,
    pub phase: GitOperationPhase,
    pub original_head_oid: Option<String>,
    pub current_head_oid: Option<String>,
    pub head_ref: Option<String>,
    pub target_oids: Vec<String>,
    pub conflicts: Vec<GitConflictFile>,
    pub progress: GitOperationProgress,
    pub allowed_actions: Vec<GitOperationAction>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitOperationPlan {
    pub kind: GitOperationKind,
    pub repository_root: String,
    pub start_head_oid: String,
    pub start_head_ref: String,
    pub target_refs: Vec<String>,
    pub target_oids: Vec<String>,
    pub commit_count: usize,
    pub summary: String,
    pub message: Option<String>,
    pub preview_token: String,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum GitResetMode {
    Soft,
    Mixed,
    Hard,
    Keep,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum HeadCommitMutationKind {
    UndoCommit,
    DropCommit,
}

impl HeadCommitMutationKind {
    pub fn label(self) -> &'static str {
        match self {
            Self::UndoCommit => "undoCommit",
            Self::DropCommit => "dropCommit",
        }
    }

    pub fn reset_mode(self) -> GitResetMode {
        match self {
            Self::UndoCommit => GitResetMode::Mixed,
            Self::DropCommit => GitResetMode::Hard,
        }
    }
}

impl GitResetMode {
    pub fn argument(self) -> &'static str {
        match self {
            Self::Soft => "--soft",
            Self::Mixed => "--mixed",
            Self::Hard => "--hard",
            Self::Keep => "--keep",
        }
    }
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitResetPlan {
    pub repository_root: String,
    pub start_head_ref: String,
    pub start_head_oid: String,
    pub target_oid: String,
    pub preview_token: String,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitConflictContent {
    #[serde(default = "primary_repository_id")]
    pub repository_id: String,
    pub path: String,
    pub base: Option<String>,
    pub ours: Option<String>,
    pub theirs: Option<String>,
    pub ours_commit_oid: Option<String>,
    pub theirs_commit_oid: Option<String>,
    pub worktree: Option<String>,
    pub binary: bool,
    pub revision_token: String,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum UntrackedState {
    Pending,
    Complete,
    Failed,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UntrackedScan {
    pub root: String,
    pub changes: Vec<FileChange>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TrackedChangeScan {
    pub root: String,
    pub changes: Vec<FileChange>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFileList {
    pub root: String,
    pub paths: Vec<String>,
    pub files: Vec<ProjectFile>,
    pub ignored_entries: Vec<ProjectIgnoredEntry>,
    pub repository_roots: Vec<GitRootDescriptor>,
    pub truncated: bool,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFile {
    pub repository_id: String,
    pub path: String,
    pub workspace_path: String,
    #[serde(default)]
    pub read_only: bool,
    #[serde(default)]
    pub ignored: bool,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectIgnoredEntry {
    pub workspace_path: String,
    pub kind: ProjectEntryKind,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ProjectEntryKind {
    File,
    Directory,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitRootDescriptor {
    pub id: String,
    pub relative_path: String,
    pub display_name: String,
    pub kind: GitRootKind,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum GitRootKind {
    Main,
    Submodule,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct BranchState {
    pub head: Option<String>,
    pub oid: Option<String>,
    pub upstream: Option<String>,
    pub upstream_remote: Option<String>,
    pub upstream_ref: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub detached: bool,
    pub unborn: bool,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteSummary {
    #[serde(default)]
    pub repository_id: String,
    pub name: String,
    pub url: Option<String>,
    pub fetch_supported: bool,
    pub push_supported: bool,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum RemoteMutationKind {
    Add,
    Edit,
    Delete,
}

impl RemoteMutationKind {
    pub fn label(self) -> &'static str {
        match self {
            Self::Add => "add",
            Self::Edit => "edit",
            Self::Delete => "delete",
        }
    }
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteMutationRequest {
    pub kind: RemoteMutationKind,
    pub source_name: Option<String>,
    pub name: String,
    pub url: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteMutationPlan {
    pub repository_root: String,
    pub kind: RemoteMutationKind,
    pub source_name: Option<String>,
    pub target_name: String,
    pub source_url: Option<String>,
    pub target_url: Option<String>,
    pub configuration_token: String,
    pub preview_token: String,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum RemoteTransport {
    Http,
    Https,
    Ssh,
    Local,
    Other,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteAuthenticationStatus {
    pub remote: String,
    pub transport: RemoteTransport,
    pub host: Option<String>,
    pub credential_available: bool,
    pub credential_helper_configured: bool,
    pub suggested_ssh_url: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    #[serde(default = "primary_repository_id")]
    pub repository_id: String,
    pub path: String,
    #[serde(default)]
    pub workspace_path: String,
    pub original_path: Option<String>,
    pub index_status: ChangeKind,
    pub worktree_status: ChangeKind,
    pub conflicted: bool,
    pub submodule: bool,
}

fn primary_repository_id() -> String {
    ".".to_string()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SelectedCommitResult {
    pub oid: Option<String>,
    pub verification_warning: Option<String>,
}

impl FileChange {
    pub fn is_submodule_worktree_only_change(&self) -> bool {
        self.submodule
            && !self.conflicted
            && self.index_status == ChangeKind::Unmodified
            && self.worktree_status == ChangeKind::Modified
    }

    pub fn has_staged_change(&self) -> bool {
        !matches!(
            self.index_status,
            ChangeKind::Unmodified | ChangeKind::Ignored
        )
    }

    pub fn has_worktree_change(&self) -> bool {
        !matches!(
            self.worktree_status,
            ChangeKind::Unmodified | ChangeKind::Ignored
        )
    }
}

pub(crate) fn top_level_mutation_blockers(changes: Vec<FileChange>) -> Vec<String> {
    changes
        .into_iter()
        .filter(|change| !change.is_submodule_worktree_only_change())
        .map(|change| change.path)
        .collect()
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ChangeKind {
    Unmodified,
    Added,
    Modified,
    Deleted,
    Renamed,
    Copied,
    TypeChanged,
    Unmerged,
    Untracked,
    Ignored,
    Unknown,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommitSummary {
    pub repository_id: String,
    pub oid: String,
    pub short_oid: String,
    pub parents: Vec<String>,
    pub author_name: String,
    pub author_email: String,
    pub authored_at: i64,
    pub decorations: Vec<String>,
    pub subject: String,
    #[serde(default)]
    pub outgoing: bool,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PushPreview {
    #[serde(default)]
    pub repository_id: String,
    pub remote: String,
    pub branch: String,
    pub source_ref: String,
    pub destination_ref: String,
    pub head_oid: String,
    pub comparison_base_oid: Option<String>,
    pub publish: bool,
    pub ordinary_allowed: bool,
    pub ordinary_block_reason: Option<String>,
    pub force_with_lease_allowed: bool,
    pub force_with_lease_block_reason: Option<String>,
    pub tag_mode: PushTagMode,
    pub tags: Vec<PushTagSummary>,
    pub files: Vec<CommitFileChange>,
    pub files_truncated: bool,
    pub commits: Vec<CommitSummary>,
    pub offset: usize,
    pub total_commits: usize,
    pub has_more: bool,
    pub truncated: bool,
    pub preview_token: String,
}

#[derive(Debug, Clone, Copy, Default, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum PushMode {
    #[default]
    Ordinary,
    ForceWithLease,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum FetchTagMode {
    None,
    Follow,
    All,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PushTagWarning {
    pub branch_updated: bool,
    pub published: usize,
    pub rejected: usize,
    pub rejected_names: Vec<String>,
}

#[derive(Debug, Clone, Copy, Default, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum PushTagMode {
    #[default]
    None,
    All,
    CurrentBranch,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PushTagSummary {
    pub name: String,
    pub full_ref: String,
    pub object_oid: String,
}

#[derive(Debug, Clone, Copy, Default, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum HistoryOrder {
    #[default]
    Topological,
    Date,
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryQuery {
    pub repository_ids: Vec<String>,
    pub refs: Vec<HistoryRef>,
    pub start_commit: Option<HistoryCommitStart>,
    pub author_emails: Vec<String>,
    pub current_author: bool,
    pub since_epoch: Option<i64>,
    pub paths: Vec<HistoryPath>,
    pub first_parent: bool,
    pub exclude_merges: bool,
    pub order: HistoryOrder,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryCommitStart {
    pub repository_id: String,
    pub oid: String,
}

#[derive(
    Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq, Hash, PartialOrd, Ord,
)]
#[serde(rename_all = "camelCase")]
pub struct HistoryRef {
    pub repository_id: String,
    pub full_name: String,
}

#[derive(
    Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq, Hash, PartialOrd, Ord,
)]
#[serde(rename_all = "camelCase")]
pub struct HistoryPath {
    pub repository_id: String,
    pub path: String,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryPage {
    pub commits: Vec<CommitSummary>,
    pub offset: usize,
    pub has_more: bool,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommitDetails {
    pub repository_id: String,
    pub oid: String,
    pub parent_oid: Option<String>,
    pub files: Vec<CommitFileChange>,
    #[serde(default)]
    pub containing_branches: Vec<BranchSummary>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommitComparisonDetails {
    pub repository_id: String,
    pub before_oid: String,
    pub after_oid: String,
    pub relation: CommitComparisonRelation,
    pub files: Vec<CommitFileChange>,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum CommitComparisonRelation {
    BeforeIsAncestor,
    AfterIsAncestor,
    Divergent,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommitFileChange {
    pub path: String,
    pub original_path: Option<String>,
    pub status: ChangeKind,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CommitFileVersion {
    pub repository_id: String,
    pub commit_oid: String,
    pub revision_oid: String,
    pub path: String,
    pub source_path: String,
    pub blob_oid: String,
    pub file_mode: String,
    pub bytes: Vec<u8>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommitDiffResult {
    pub repository_id: String,
    pub oid: String,
    pub path: String,
    pub patch: String,
    pub binary: bool,
    pub truncated: bool,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StashEntry {
    pub repository_id: String,
    pub reference: String,
    pub oid: String,
    pub parent_oid: String,
    pub authored_at: i64,
    pub subject: String,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StashCatalog {
    pub entries: Vec<StashEntry>,
    pub truncated_repository_ids: Vec<String>,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum StashMutationKind {
    Apply,
    Pop,
    Drop,
    Clear,
    Branch,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StashMutationRequest {
    pub kind: StashMutationKind,
    pub repository_id: String,
    pub reference: Option<String>,
    pub oid: Option<String>,
    pub reinstate_index: bool,
    pub branch_name: Option<String>,
    pub expected_oids: Vec<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommitComparisonDiffResult {
    pub repository_id: String,
    pub before_oid: String,
    pub after_oid: String,
    pub path: String,
    pub patch: String,
    pub binary: bool,
    pub truncated: bool,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitBlameHunk {
    pub oid: String,
    pub original_start_line: u32,
    pub final_start_line: u32,
    pub line_count: u32,
    pub author_name: String,
    pub author_email: String,
    pub authored_at: i64,
    pub summary: String,
    pub uncommitted: bool,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitBlameResult {
    pub repository_id: String,
    pub path: String,
    pub revision: Option<String>,
    pub hunks: Vec<GitBlameHunk>,
    pub truncated: bool,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BranchSummary {
    pub repository_id: String,
    pub full_name: String,
    pub name: String,
    pub oid: String,
    pub current: bool,
    pub kind: BranchKind,
    pub upstream: Option<String>,
    pub tracking: Option<String>,
    pub upstream_remote: Option<String>,
    pub upstream_ref: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub committed_at: i64,
    pub subject: String,
    #[serde(default)]
    pub primary_worktree_path: Option<String>,
    #[serde(default)]
    pub linked_worktree_path: Option<String>,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum BranchKind {
    Local,
    Remote,
    Tag,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum BranchMutationKind {
    Switch,
    Create,
    CheckoutRemote,
    Rename,
    Delete,
    RemoveWorktree,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum TagMutationKind {
    Create,
    Checkout,
    Push,
    DeleteLocal,
    DeleteRemote,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TagMutationRequest {
    pub kind: TagMutationKind,
    pub tag_name: String,
    pub commit_oid: String,
    pub remote: Option<String>,
}

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum BranchMutationSourceKind {
    Local,
    Remote,
    Commit,
}

impl BranchMutationSourceKind {
    pub fn label(self) -> &'static str {
        match self {
            Self::Local => "local",
            Self::Remote => "remote",
            Self::Commit => "commit",
        }
    }
}

impl BranchMutationKind {
    pub fn label(self) -> &'static str {
        match self {
            Self::Switch => "switch",
            Self::Create => "create",
            Self::CheckoutRemote => "checkout-remote",
            Self::Rename => "rename",
            Self::Delete => "delete",
            Self::RemoveWorktree => "remove-worktree",
        }
    }
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BranchMutationRequest {
    pub kind: BranchMutationKind,
    pub source_full_name: String,
    pub source_oid: String,
    pub new_name: Option<String>,
    pub delete_remote: bool,
    #[serde(default)]
    pub force_worktree_removal: bool,
    #[serde(default)]
    pub reviewed_worktree_token: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteBranchDeletionTarget {
    pub remote: String,
    pub branch_full_name: String,
    pub tracking_full_name: String,
    pub oid: String,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeRemovalReview {
    pub path: String,
    pub changed_paths: Vec<String>,
    pub total_changed_paths: u32,
    pub changes_truncated: bool,
    pub primary_head_ref: Option<String>,
    pub primary_head_oid: String,
    pub unmerged_commit_count: u32,
    pub force_required: bool,
    pub force_authorized: bool,
    pub review_token: String,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeCreationRequest {
    pub source_full_name: String,
    pub source_oid: String,
    pub parent_directory: String,
    pub project_name: String,
    pub new_branch: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeCreationPlan {
    pub repository_root: String,
    pub source_full_name: String,
    pub source_name: String,
    pub source_oid: String,
    pub parent_directory: String,
    pub project_name: String,
    pub destination_path: String,
    pub new_branch: Option<String>,
    pub start_head_ref: String,
    pub start_head_oid: String,
    pub preview_token: String,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BranchMutationPlan {
    pub repository_root: String,
    pub kind: BranchMutationKind,
    pub source_full_name: String,
    pub source_oid: String,
    pub source_kind: BranchMutationSourceKind,
    pub source_name: String,
    pub target_full_name: Option<String>,
    pub new_name: Option<String>,
    pub start_head_ref: String,
    pub start_head_oid: String,
    pub upstream: Option<String>,
    pub merged_into_current: Option<bool>,
    pub worktree_review: Option<WorktreeRemovalReview>,
    pub delete_remote: bool,
    pub remote_deletion: Option<RemoteBranchDeletionTarget>,
    pub preview_token: String,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiffResult {
    pub path: String,
    pub staged: bool,
    pub head_oid: Option<String>,
    pub patch: String,
    pub binary: bool,
    pub truncated: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorkingDiffBaseVersion {
    pub path: String,
    pub original_path: Option<String>,
    pub head_oid: Option<String>,
    pub blob_oid: Option<String>,
    pub bytes: Vec<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BinaryDiffResult {
    pub path: String,
    pub before: Option<Vec<u8>>,
    pub after: Option<Vec<u8>>,
}
