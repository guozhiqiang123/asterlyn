export type ChangeKind =
  | "unmodified"
  | "added"
  | "modified"
  | "deleted"
  | "renamed"
  | "copied"
  | "typeChanged"
  | "unmerged"
  | "untracked"
  | "ignored"
  | "unknown";

export interface BranchState {
  head: string | null;
  oid: string | null;
  upstream: string | null;
  upstreamRemote: string | null;
  upstreamRef: string | null;
  ahead: number;
  behind: number;
  detached: boolean;
  unborn: boolean;
}

export interface RemoteSummary {
  repositoryId?: string;
  name: string;
  url: string | null;
  fetchSupported: boolean;
  pushSupported: boolean;
}

export interface AppUpdateCheckResult {
  ok: boolean;
  currentVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  releaseUrl: string;
  checkedAtEpochMs: number;
  assetName: string | null;
  assetSizeBytes: number | null;
  canInstall: boolean;
  error: string | null;
}

export interface AppUpdateInstallResult {
  ok: boolean;
  message: string;
  error: string | null;
}

export type { BranchMutationKind, BranchMutationPlan, BranchMutationRequest, GitResetMode, GitResetPlan, HeadCommitMutationKind, RemoteBranchDeletionTarget, RemoteMutationKind, RemoteMutationPlan, RemoteMutationRequest, TagMutationKind, TagMutationRequest, WorktreeCreationPlan, WorktreeCreationRequest, WorktreeRemovalReview } from "./git-reviewed-models.ts";

export type RemoteTransport = "http" | "https" | "ssh" | "local" | "other";

export interface RemoteAuthenticationStatus {
  remote: string;
  transport: RemoteTransport;
  host: string | null;
  credentialAvailable: boolean;
  credentialHelperConfigured: boolean;
  suggestedSshUrl: string | null;
}

export interface FileChange {
  repositoryId: string;
  path: string;
  workspacePath: string;
  originalPath: string | null;
  indexStatus: ChangeKind;
  worktreeStatus: ChangeKind;
  conflicted: boolean;
  submodule: boolean;
}

export interface CommitSelectedResult {
  oid: string | null;
  snapshot: RepositorySnapshot | null;
  invalidatedSlices: RepositoryStateSlice[];
  refreshError: string | null;
  verificationWarning: string | null;
}

export interface CommitSummary {
  repositoryId: string;
  oid: string;
  shortOid: string;
  parents: string[];
  authorName: string;
  authorEmail: string;
  authoredAt: number;
  decorations: string[];
  subject: string;
  /** Reachable from the current local branch but not its configured upstream. */
  outgoing?: boolean;
}

export interface PushPreview {
  repositoryId?: string;
  remote: string;
  branch: string;
  sourceRef: string;
  destinationRef: string;
  headOid: string;
  comparisonBaseOid: string | null;
  publish: boolean;
  ordinaryAllowed: boolean;
  ordinaryBlockReason: string | null;
  forceWithLeaseAllowed: boolean;
  forceWithLeaseBlockReason: string | null;
  tagMode: PushTagMode;
  tags: PushTagSummary[];
  files: CommitFileChange[];
  filesTruncated: boolean;
  commits: CommitSummary[];
  offset: number;
  totalCommits: number;
  hasMore: boolean;
  truncated: boolean;
  previewToken: string;
}

export type PushMode = "ordinary" | "forceWithLease";
export type FetchTagMode = "none" | "follow" | "all";
export type PushTagMode = "none" | "all" | "currentBranch";

export interface PushTagSummary {
  name: string;
  fullRef: string;
  objectOid: string;
}

export type HistoryOrder = "topological" | "date";

export interface HistoryQuery {
  repositoryIds: string[];
  refs: HistoryRef[];
  startCommit: HistoryCommitStart | null;
  authorEmails: string[];
  currentAuthor: boolean;
  sinceEpoch: number | null;
  paths: HistoryPath[];
  firstParent: boolean;
  excludeMerges: boolean;
  order: HistoryOrder;
}

export interface HistoryCommitStart {
  repositoryId: string;
  oid: string;
}

export interface HistoryRef {
  repositoryId: string;
  fullName: string;
}

export interface HistoryPath {
  repositoryId: string;
  path: string;
}

export interface HistoryPage {
  commits: CommitSummary[];
  offset: number;
  hasMore: boolean;
}

export interface CommitDetails {
  repositoryId: string;
  oid: string;
  parentOid: string | null;
  files: CommitFileChange[];
  containingBranches: BranchSummary[];
}

export interface CommitComparisonDetails {
  repositoryId: string;
  beforeOid: string;
  afterOid: string;
  relation: CommitComparisonRelation;
  files: CommitFileChange[];
}

export type CommitComparisonRelation =
  | "beforeIsAncestor"
  | "afterIsAncestor"
  | "divergent";

export interface CommitFileChange {
  path: string;
  originalPath: string | null;
  status: ChangeKind;
}

export interface CommitFilePreview {
  repositoryId: string;
  commitOid: string;
  revisionOid: string;
  path: string;
  sourcePath: string;
  blobOid: string;
  fileMode: string;
  byteLength: number;
  kind: "text" | "image";
  content: string | null;
  utf8Bom: boolean | null;
  image: ImagePreview | null;
}

export interface CommitFileComparison {
  repositoryId: string;
  commitOid: string;
  revisionOid: string;
  path: string;
  sourcePath: string;
  blobOid: string;
  fileMode: string;
  currentRevision: string;
  currentSource: "disk" | "buffer";
  currentByteLength: number;
  kind: "text" | "image";
  patch: string | null;
  image: ImageDiffPreview | null;
  truncated: boolean;
}

export type FileRestoreAction = "create" | "overwrite" | "unchanged";
export type FileRestoreRecoveryStatus = "applied" | "unchanged" | "rolledBack" | "needsRecovery";
export type FileRestoreFileState = "original" | "restored" | "conflict" | "unavailable";

export interface CommitFileRestorePreview {
  planId: string;
  workspacePath: string;
  action: FileRestoreAction;
  expectedRevision: string | null;
  currentMode: number;
  restoredMode: number;
  currentByteLength: number | null;
  restoredByteLength: number;
  repositoryId: string;
  commitOid: string;
  revisionOid: string;
  sourcePath: string;
  blobOid: string;
  fileMode: string;
}

export interface FileRestoreRecoverySummary {
  recoveryId: string;
  workspacePath: string;
  status: FileRestoreRecoveryStatus;
  fileState: FileRestoreFileState;
}

export interface FileRestoreApplyResult {
  recoveryId: string | null;
  workspacePath: string;
  status: FileRestoreRecoveryStatus;
  fileState: FileRestoreFileState;
}

export interface CommitDiffResult {
  repositoryId: string;
  oid: string;
  path: string;
  patch: string;
  binary: boolean;
  truncated: boolean;
}
export type { StashCatalog, StashEntry, StashMutationKind, StashMutationRequest } from "./stash-models.ts";
export interface CommitComparisonDiffResult {
  repositoryId: string;
  beforeOid: string;
  afterOid: string;
  path: string;
  patch: string;
  binary: boolean;
  truncated: boolean;
}

export interface GitBlameHunk {
  oid: string;
  originalStartLine: number;
  finalStartLine: number;
  lineCount: number;
  authorName: string;
  authorEmail: string;
  authoredAt: number;
  summary: string;
  uncommitted: boolean;
}

export interface GitBlameResult {
  repositoryId: string;
  path: string;
  revision: string | null;
  hunks: GitBlameHunk[];
  truncated: boolean;
}

export type BranchKind = "local" | "remote" | "tag";

export interface BranchSummary {
  repositoryId: string;
  fullName: string;
  name: string;
  oid: string;
  current: boolean;
  kind: BranchKind;
  upstream: string | null;
  tracking: string | null;
  upstreamRemote?: string | null;
  upstreamRef?: string | null;
  ahead?: number;
  behind?: number;
  committedAt: number;
  subject: string;
  primaryWorktreePath: string | null;
  linkedWorktreePath: string | null;
}

export interface RepositorySnapshot {
  root: string;
  gitDir: string;
  repositoryRoots: GitRootDescriptor[];
  branch: BranchState;
  operation: GitOperationSnapshot | null;
  changes: FileChange[];
  commits: CommitSummary[];
  branches: BranchSummary[];
  remotes: RemoteSummary[];
  untrackedState: "pending" | "complete" | "failed";
}

export type GitOperationKind =
  | "merge"
  | "cherryPick"
  | "rebase"
  | "squash"
  | "revert"
  | "bisect";

export type GitOperationPhase = "conflicted" | "paused";
export type GitOperationAction = "continue" | "skip" | "abort";

export interface GitConflictFile {
  path: string;
  baseOid: string | null;
  oursOid: string | null;
  theirsOid: string | null;
}

export interface GitOperationProgress {
  current: number | null;
  total: number | null;
  detail: string | null;
}

export interface GitOperationSnapshot {
  repositoryId: string;
  kind: GitOperationKind;
  phase: GitOperationPhase;
  originalHeadOid: string | null;
  currentHeadOid: string | null;
  headRef: string | null;
  targetOids: string[];
  conflicts: GitConflictFile[];
  progress: GitOperationProgress;
  allowedActions: GitOperationAction[];
}

export interface GitOperationPlan {
  kind: GitOperationKind;
  repositoryRoot: string;
  startHeadOid: string;
  startHeadRef: string;
  targetRefs: string[];
  targetOids: string[];
  commitCount: number;
  summary: string;
  message: string | null;
  previewToken: string;
}

export interface GitConflictContent {
  repositoryId: string;
  path: string;
  base: string | null;
  ours: string | null;
  theirs: string | null;
  oursCommitOid?: string | null;
  theirsCommitOid?: string | null;
  worktree: string | null;
  binary: boolean;
  revisionToken: string;
}

export type RepositoryStateSlice =
  | "workspaceCatalog"
  | "openDocuments"
  | "repositoryCapability"
  | "workingTree"
  | "head"
  | "refs"
  | "history"
  | "operation";

export interface WorkspaceWatchStatus {
  available: boolean;
  message: string | null;
  watchInstance: number | null;
  verificationRequired: boolean;
}

export interface WorkspaceWatchInvalidation {
  root: string;
  generation: number;
  watchInstance: number;
  slices: RepositoryStateSlice[];
  paths: string[];
  causes: Array<"watcher" | "overflowRecovery">;
  recovery: WorkspaceWatchRecovery;
}

export interface RepositorySliceSnapshot {
  root: string;
  gitDir: string;
  repositoryRoots?: GitRootDescriptor[];
  branch?: BranchState;
  operation?: GitOperationSnapshot | null;
  changes?: FileChange[];
  commits?: CommitSummary[];
  branches?: BranchSummary[];
  remotes?: RemoteSummary[];
  untrackedState?: RepositorySnapshot["untrackedState"];
}

export interface RepositorySliceProject {
  root: string;
  repository: RepositorySliceSnapshot | null;
}

export type WorkspaceWatchRecovery =
  | "none"
  | "pathsTruncated"
  | "rootAmbiguous"
  | "backendOverflow";

export interface RepositoryMutationOutcome {
  snapshot: RepositorySnapshot;
  invalidatedSlices: RepositoryStateSlice[];
  pushTagWarning?: PushTagWarning;
}

export interface PushTagWarning {
  branchUpdated: boolean;
  published: number;
  rejected: number;
  rejectedNames: string[];
}

export interface WorkingTreeMutationOutcome {
  tracked: TrackedChangeScan;
  invalidatedSlices: RepositoryStateSlice[];
}

export interface RestoreChangesPlan {
  root: string;
  selected: FileChange[];
  paths: string[];
  headOid: string;
  token: string;
}

export interface GitWorktreeRecovery {
  id: string;
  operation: string;
  paths: string[];
  status: string;
  canUndo: boolean;
  backupPath: string;
}

export interface GitOperationMutationOutcome {
  tracked: TrackedChangeScan;
  operation: GitOperationSnapshot | null;
  invalidatedSlices: RepositoryStateSlice[];
}

export interface OpenedProject {
  root: string;
  repository: RepositorySnapshot | null;
}

export type ProjectWindowMatch = "notOpen" | "current" | "focusedExisting";

export interface ProjectWindowOpenResult {
  windowLabel: string;
  focusedExisting: boolean;
}

export interface TerminalStarted {
  protocolVersion: 1;
  sessionId: string;
  shell: string;
  cwd: string;
}

export type TerminalEvent =
  | { protocolVersion: 1; kind: "output"; sessionId: string; sequence: number; dataBase64: string }
  | { protocolVersion: 1; kind: "truncated"; sessionId: string; sequence: number; omittedBytes: number }
  | { protocolVersion: 1; kind: "exited"; sessionId: string; exitCode: number; signal: string | null }
  | { protocolVersion: 1; kind: "error"; sessionId: string; message: string };

export type WorkspaceTrustState = "unknown" | "trusted" | "denied";

export interface TaskExecutionRequest {
  pluginId: string;
  providerId: string;
  taskId: string;
  label: string;
  executablePath: string;
  args: string[];
}

export interface WorkspaceTrustResult {
  protocolVersion: 1;
  workspaceRoot: string;
  pluginId: string;
  state: WorkspaceTrustState;
}

export interface TaskConfirmationResult {
  protocolVersion: 1;
  reviewId: string;
  remembered: boolean;
}

export interface TaskExecutionReview {
  protocolVersion: 1;
  reviewId: string;
  workspaceRoot: string;
  pluginId: string;
  providerId: string;
  taskId: string;
  label: string;
  executablePath: string;
  canonicalExecutablePath: string;
  args: string[];
  cwd: string;
  trust: WorkspaceTrustState;
}

export interface TaskExecutionStarted {
  protocolVersion: 1;
  runId: string;
  reviewId: string;
  workspaceRoot: string;
}

export type TaskArtifactKind = "apk" | "aab";

export interface TaskArtifact {
  workspacePath: string;
  kind: TaskArtifactKind;
  byteLength: number;
}

export interface TaskArtifactSidecar {
  workspacePath: string;
  byteLength: number;
  dataBase64: string;
}

export interface TaskArtifactDiscovery {
  protocolVersion: 1 | 2;
  workspaceRoot: string;
  artifacts: TaskArtifact[];
  sidecars: TaskArtifactSidecar[];
  truncated: boolean;
}

export type TaskSessionEvent =
  | { protocolVersion: 1; kind: "output"; runId: string; workspaceRoot: string; sequence: number; stream: "stdout" | "stderr"; dataBase64: string }
  | { protocolVersion: 1; kind: "truncated"; runId: string; workspaceRoot: string; sequence: number; stream: "stdout" | "stderr"; omittedBytes: number }
  | { protocolVersion: 1; kind: "status"; runId: string; workspaceRoot: string; sequence: number; status: "queued" | "running" | "succeeded" | "failed" | "cancelled" | "crashed"; message: string | null; exitCode: number | null };

export interface ImagePreview {
  path: string;
  mediaType: string;
  dataUrl: string;
  width: number;
  height: number;
  byteLength: number;
}

export interface ImageDiffPreview {
  path: string;
  before: ImagePreview | null;
  after: ImagePreview | null;
}

export interface UntrackedScan {
  root: string;
  changes: FileChange[];
}

export interface ProjectFileList {
  root: string;
  paths: string[];
  files: ProjectFile[];
  ignoredEntries: ProjectIgnoredEntry[];
  repositoryRoots: GitRootDescriptor[];
  truncated: boolean;
}

export interface ProjectFile {
  repositoryId: string;
  path: string;
  workspacePath: string;
  readOnly?: boolean;
  ignored?: boolean;
}

export interface ProjectIgnoredEntry {
  workspacePath: string;
  kind: "file" | "directory";
}

export interface TextFileSnapshot {
  workspacePath: string;
  content: string;
  utf8Bom: boolean;
  revision: string;
  byteLength: number;
}

export interface SaveTextFileResult {
  workspacePath: string;
  revision: string;
  byteLength: number;
  requestId: string;
  alreadySaved: boolean;
}

export interface TrackedChangeScan {
  root: string;
  changes: FileChange[];
}

export type SearchCoverageReason =
  | "catalogTruncated"
  | "candidateLimit"
  | "byteLimit"
  | "matchLimit"
  | "skippedFiles";

export type SearchSkipReason =
  | "tooLarge"
  | "invalidUtf8"
  | "binaryNul"
  | "notFound"
  | "permissionDenied"
  | "unsafePath"
  | "unsupportedType"
  | "changedDuringRead"
  | "io";

export type WorkspaceTextSearchMode = "literal" | "regex";

export interface WorkspaceTextSearchOptions {
  mode: WorkspaceTextSearchMode; newLine: boolean;
  caseSensitive: boolean; wholeWord: boolean; excludeIgnored: boolean;
  includeGlobs: string[];
  excludeGlobs: string[];
  contextLines: number;
}

export interface WorkspaceTextSearchMatch {
  repositoryId: string; path: string;
  workspacePath: string; readOnly: boolean; ignored: boolean;
  revision: string;
  fromUtf16: number;
  toUtf16: number;
  line: number;
  columnUtf16: number;
  preview: string;
  previewFromUtf16: number;
  previewToUtf16: number;
  leadingClipped: boolean;
  trailingClipped: boolean;
}

export interface WorkspaceTextSearchSkippedFile {
  repositoryId: string;
  path: string;
  workspacePath: string;
  reason: SearchSkipReason;
}

export interface WorkspaceTextSearchReport {
  requestId: string;
  matches: WorkspaceTextSearchMatch[];
  catalogCandidates: number;
  eligibleCandidates: number;
  indexPrunedCandidates: number;
  filesSearched: number;
  bytesRead: number;
  skippedCount: number;
  skippedFiles: WorkspaceTextSearchSkippedFile[];
  coverageReasons: SearchCoverageReason[];
}

export interface WorkspaceReplacementFilePreview {
  repositoryId: string;
  path: string;
  workspacePath: string;
  matchCount: number;
  byteDelta: number;
  occurrences: WorkspaceReplacementOccurrencePreview[];
}

export interface WorkspaceReplacementOccurrencePreview {
  line: number;
  beforePreview: string;
  afterPreview: string;
}

export interface WorkspaceReplacementPreview {
  planId: string;
  files: WorkspaceReplacementFilePreview[];
  totalMatches: number;
  skippedCount: number;
  coverageReasons: SearchCoverageReason[];
}

export interface WorkspaceReplacementDiff {
  workspacePath: string;
  patch: string;
  truncated: boolean;
  originalContent: string;
  proposedContent: string;
}

export type WorkspaceEntryKind = "file" | "directory";
export type WorkspaceCollisionPolicy = "cancel" | "renameTarget";

export interface WorkspaceEntryIdentity {
  workspacePath: string;
  kind: WorkspaceEntryKind;
  revision: string;
  mode: number;
  byteLength: number;
}

export interface WorkspaceEntryInspection {
  source: WorkspaceEntryIdentity;
  entryCount: number;
  totalBytes: number;
  hiddenEntryCount: number;
  symlinkPaths: string[];
  nestedRepositoryPaths: string[];
  multipleLinkPaths: string[];
  truncated: boolean;
  fingerprint: string;
}

export interface SystemFileClipboardEntry {
  token: string;
  name: string;
  kind: WorkspaceEntryKind;
}

export type SystemFileClipboardImportResult =
  | { status: "completed"; destination: string; outcome: WorkspaceMutationOutcome }
  | { status: "destinationExists"; destination: string };

export interface WorkspaceRevealResult {
  selected: boolean;
}

export type WorkspaceMutationOperation =
  | { kind: "createFile"; destination: string }
  | { kind: "copy"; source: string; destination: string }
  | { kind: "move"; source: string; destination: string }
  | { kind: "trash"; source: string; sources?: never }
  | { kind: "trash"; source?: string; sources: string[] };

export type WorkspaceMutationBlocker =
  | { kind: "destinationExists"; path: string }
  | { kind: "destinationInsideSource"; path: string }
  | { kind: "symlink"; paths: string[] }
  | { kind: "nestedRepository"; paths: string[] }
  | { kind: "multipleHardLinks"; paths: string[] }
  | { kind: "inventoryTruncated" };

export interface WorkspaceMutationPreview {
  planId: string;
  operation: WorkspaceMutationOperation;
  collisionPolicy: WorkspaceCollisionPolicy;
  source: WorkspaceEntryIdentity | null;
  entryCount: number;
  totalBytes: number;
  hiddenEntryCount: number;
  fingerprint: string | null;
  blockers: WorkspaceMutationBlocker[];
}

export type WorkspaceMutationStatus =
  | "completed"
  | "noOp"
  | "cancelledBeforeWrite"
  | "failedWithoutChange"
  | "failedWithRecovery"
  | "uncertain";

export type WorkspaceMutationInvalidation =
  | "workspaceCatalog"
  | "openDocuments"
  | "workingTree";

export interface WorkspacePathRemap {
  source: string;
  destination: string;
}

export interface WorkspaceMutationOutcome {
  planId: string; status: WorkspaceMutationStatus;
  affectedPaths: string[]; pathRemaps: WorkspacePathRemap[];
  invalidatedSlices: WorkspaceMutationInvalidation[]; recoveryId: string | null;
  error: string | null;
}

export interface WorkspaceMutationRecoverySummary {
  recoveryId: string; workspaceRoot: string;
  operation: WorkspaceMutationOperation; phase: string;
  sourceStates: WorkspaceMutationRecoveryPathState[]; destination: string | null;
  destinationState: WorkspaceMutationRecoveryPathStateKind | null; heldSourceState: WorkspaceMutationRecoveryPathStateKind | null; supportedActions: WorkspaceMutationRecoveryAction[];
}
export type WorkspaceMutationRecoveryAction = "rollback" | "finalize" | "acknowledge";
export type WorkspaceMutationRecoveryPathStateKind = "missing" | "matchesReviewed" | "changedOrUnknown";
export interface WorkspaceMutationRecoveryPathState { path: string; state: WorkspaceMutationRecoveryPathStateKind; }

export type ReplacementRecoveryStatus = "applied" | "rolledBack" | "needsRecovery";
export type ReplacementFileState = "original" | "replaced" | "conflict" | "unavailable";

export interface ReplacementRecoveryFile {
  workspacePath: string;
  state: ReplacementFileState;
}

export interface ReplacementRecoverySummary {
  recoveryId: string;
  status: ReplacementRecoveryStatus;
  files: ReplacementRecoveryFile[];
}

export interface ReplacementApplyResult extends ReplacementRecoverySummary {
  message: string | null;
}

export type GitRootKind = "main" | "submodule";

export interface GitRootDescriptor {
  id: string;
  relativePath: string;
  displayName: string;
  kind: GitRootKind;
}

export interface DiffResult {
  path: string; staged: boolean; headOid: string | null;
  patch: string; binary: boolean; truncated: boolean;
}

export interface WorkingDiffBase {
  path: string; originalPath: string | null; headOid: string | null;
  blobOid: string | null; content: string; utf8Bom: boolean; byteLength: number;
}

export type WorkspaceView = "changes" | "history" | "branches";

export interface ChangeSelection {
  repositoryId: string;
  path: string;
  staged: boolean;
}
