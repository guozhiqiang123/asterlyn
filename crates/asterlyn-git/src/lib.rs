mod credential;
mod error;
mod model;
mod operation;
mod parser;
mod process;
mod remote_failure;
mod repository;
mod text_diff;

pub use error::{
    GitError, RemoteFailureKind, RemoteRefFailure, RemoteRefFailureReason, RemoteRefKind,
};
pub use model::PushTagWarning;
pub use model::{
    BinaryDiffResult, BranchKind, BranchMutationKind, BranchMutationPlan, BranchMutationRequest,
    BranchMutationSourceKind, BranchState, BranchSummary, ChangeKind, CommitComparisonDetails,
    CommitComparisonDiffResult, CommitComparisonRelation, CommitDetails, CommitDiffResult,
    CommitFileChange, CommitFileVersion, CommitSummary, DiffResult, FetchTagMode, FileChange,
    GitBlameHunk, GitBlameResult, GitConflictContent, GitConflictFile, GitOperationAction,
    GitOperationKind, GitOperationPhase, GitOperationPlan, GitOperationProgress,
    GitOperationSnapshot, GitResetMode, GitResetPlan, GitRootDescriptor, GitRootKind,
    HeadCommitMutationKind, HistoryCommitStart, HistoryOrder, HistoryPage, HistoryPath,
    HistoryQuery, HistoryRef, ProjectEntryKind, ProjectFile, ProjectFileList, ProjectIgnoredEntry,
    PushMode, PushPreview, PushTagMode, PushTagSummary, RemoteAuthenticationStatus,
    RemoteBranchDeletionTarget, RemoteMutationKind, RemoteMutationPlan, RemoteMutationRequest,
    RemoteSummary, RemoteTransport, RepositoryReadPlan, RepositorySliceSnapshot,
    RepositorySnapshot, SelectedCommitResult, StashCatalog, StashEntry, StashMutationKind,
    StashMutationRequest, TagMutationKind, TagMutationRequest, TrackedChangeScan, UntrackedScan,
    UntrackedState, WorkingDiffBaseVersion, WorktreeCreationPlan, WorktreeCreationRequest,
    WorktreeRemovalReview,
};
pub use process::CancellationToken;
pub use repository::{BranchPushTarget, GitRepository, RepositoryPushTarget};
pub use text_diff::{BoundedTextDiff, bounded_text_diff, bounded_text_diff_expanded};
