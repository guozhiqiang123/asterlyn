import type {
  BranchMutationPlan,
  BranchMutationRequest,
  CommitComparisonDetails,
  CommitComparisonDiffResult,
  CommitDetails,
  CommitDiffResult,
  CommitFileChange,
  CommitFilePreview,
  CommitFileComparison,
  CommitFileRestorePreview,
  CommitSelectedResult,
  DiffResult,
  FileChange,
  FileRestoreApplyResult,
  FileRestoreRecoverySummary,
  GitBlameResult,
  RestoreChangesPlan,
  GitWorktreeRecovery,
  GitConflictContent,
  GitOperationAction,
  GitOperationKind,
  GitOperationMutationOutcome,
  GitOperationPlan,
  GitOperationSnapshot,
  GitResetMode,
  GitResetPlan,
  HeadCommitMutationKind,
  HistoryPage,
  HistoryQuery,
  ImageDiffPreview,
  ImagePreview,
  OpenedProject,
  ProjectWindowMatch,
  ProjectWindowOpenResult,
  ProjectFileList,
  PushMode,
  PushPreview,
  FetchTagMode,
  PushTagMode,
  RemoteAuthenticationStatus,
  RemoteMutationPlan,
  RemoteMutationRequest,
  ReplacementApplyResult,
  ReplacementRecoverySummary,
  RepositoryMutationOutcome,
  RepositorySliceProject,
  RepositoryStateSlice,
  SaveTextFileResult,
  StashCatalog,
  StashMutationRequest,
  TagMutationRequest,
  TextFileSnapshot,
  TrackedChangeScan,
  WorkingDiffBase,
  WorkingTreeMutationOutcome,
  UntrackedScan,
  WorkspaceReplacementPreview,
  WorkspaceReplacementDiff,
  WorkspaceCollisionPolicy,
  WorkspaceMutationOperation,
  WorkspaceMutationOutcome,
  WorkspaceMutationPreview,
  WorkspaceMutationRecoverySummary,
  WorkspaceEntryInspection,
  WorkspaceEntryKind,
  SystemFileClipboardEntry,
  SystemFileClipboardImportResult,
  WorkspaceRevealResult,
  WorkspaceTextSearchOptions,
  WorkspaceTextSearchReport,
  AppUpdateCheckResult,
  AppUpdateInstallResult,
  WorktreeCreationPlan,
  WorktreeCreationRequest,
} from "../models";
import type { WindowChromeMode } from "./window-chrome.ts";
import type { TerminalBridge } from "./terminal.ts";
import type { TaskExecutionBridge } from "./task-execution.ts";
import type { TaskArtifactBridge } from "./task-artifacts.ts";
import type { PluginTaskCacheBridge } from "./plugin-task-cache.ts";
import type { PluginProcessQueryBridge } from "./plugin-process-query.ts";
import type { PluginToolOperationBridge } from "./plugin-tool-operation.ts";
import type { PluginMarketplaceBridge } from "./plugin-marketplace.ts";
import type { InstalledPluginRuntimeBridge } from "./plugin-runtime.ts";

export type DirectoryChoice =
  | { kind: "selected"; path: string }
  | { kind: "cancelled" }
  | { kind: "unsupported" };

export interface AppUpdateBridge {
  checkForAppUpdates(): Promise<AppUpdateCheckResult>;
  installAppUpdate(): Promise<AppUpdateInstallResult>;
  openAppUpdateRelease(releaseUrl: string): Promise<void>;
}

export interface DesktopShellBridge {
  readTextClipboard(): Promise<string>;
  writeTextClipboard(text: string): Promise<void>;
  readonly isDemo: boolean;
  windowChromeMode(): Promise<WindowChromeMode>;
  isLastProjectWindow(): Promise<boolean>;
  initialRepository(): Promise<string | null>;
  existingProjectDirectories(paths: string[]): Promise<string[]>;
  chooseRepositoryDirectory(defaultPath: string | null): Promise<DirectoryChoice>;
  openProject(path: string): Promise<OpenedProject>;
  readProject(path: string): Promise<OpenedProject>;
  focusExistingProjectWindow(path: string): Promise<ProjectWindowMatch>;
  openRepositoryWindow(path: string): Promise<ProjectWindowOpenResult>;
}

export interface WorkspaceBridge {
  listProjectFiles(repositoryRoot: string): Promise<ProjectFileList>;
  listIgnoredProjectDirectory(
    repositoryRoot: string,
    workspacePath: string,
  ): Promise<ProjectFileList>;
  revealWorkspaceEntry(
    repositoryRoot: string,
    workspacePath: string,
    kind: WorkspaceEntryKind,
  ): Promise<WorkspaceRevealResult>;
  revealRegisteredWorktree(
    repositoryRoot: string,
    sourceFullName: string,
    sourceOid: string,
  ): Promise<WorkspaceRevealResult>;
  inspectWorkspaceEntry(
    repositoryRoot: string,
    workspacePath: string,
  ): Promise<WorkspaceEntryInspection>;
  copyWorkspaceEntryToSystemClipboard(
    repositoryRoot: string,
    workspacePath: string,
    kind: WorkspaceEntryKind,
  ): Promise<SystemFileClipboardEntry>;
  readSystemFileClipboardEntry(): Promise<SystemFileClipboardEntry | null>;
  importSystemFileClipboardEntry(
    repositoryRoot: string,
    clipboardToken: string,
    destination: string,
  ): Promise<SystemFileClipboardImportResult>;
  planWorkspaceMutation(
    repositoryRoot: string,
    planId: string,
    operation: WorkspaceMutationOperation,
    collisionPolicy: WorkspaceCollisionPolicy,
  ): Promise<WorkspaceMutationPreview>;
  executeWorkspaceMutation(
    repositoryRoot: string,
    planId: string,
  ): Promise<WorkspaceMutationOutcome>;
  cancelWorkspaceMutation(repositoryRoot: string, planId: string): Promise<void>;
  listWorkspaceMutationRecoveries(
    repositoryRoot: string,
  ): Promise<WorkspaceMutationRecoverySummary[]>;
  rollbackWorkspaceMutation(repositoryRoot: string, recoveryId: string): Promise<void>;
  finalizeWorkspaceMutation(repositoryRoot: string, recoveryId: string): Promise<void>;
  acknowledgeWorkspaceMutationRecovery(
    repositoryRoot: string,
    recoveryId: string,
  ): Promise<void>;
  searchWorkspaceText(
    repositoryRoot: string,
    requestId: string,
    query: string,
    options: WorkspaceTextSearchOptions,
  ): Promise<WorkspaceTextSearchReport>;
  cancelWorkspaceTextSearch(repositoryRoot: string, requestId: string): Promise<void>;
  previewWorkspaceReplacement(
    repositoryRoot: string,
    planId: string,
    query: string,
    replacement: string,
    options: WorkspaceTextSearchOptions,
  ): Promise<WorkspaceReplacementPreview>;
  readWorkspaceReplacementDiff(
    repositoryRoot: string,
    planId: string,
    workspacePath: string,
    expanded: boolean,
  ): Promise<WorkspaceReplacementDiff>;
  applyWorkspaceReplacement(
    repositoryRoot: string,
    planId: string,
    selectedPaths: string[],
  ): Promise<ReplacementApplyResult>;
  cancelWorkspaceReplacement(repositoryRoot: string, operationId: string): Promise<void>;
  listWorkspaceReplacementRecoveries(
    repositoryRoot: string,
  ): Promise<ReplacementRecoverySummary[]>;
  rollbackWorkspaceReplacement(
    repositoryRoot: string,
    recoveryId: string,
  ): Promise<ReplacementApplyResult>;
  finalizeWorkspaceReplacement(repositoryRoot: string, recoveryId: string): Promise<void>;
  readTextFile(
    repositoryRoot: string,
    repositoryId: string,
    path: string,
  ): Promise<TextFileSnapshot>;
  saveTextFile(
    repositoryRoot: string,
    repositoryId: string,
    path: string,
    expectedRevision: string,
    content: string,
    utf8Bom: boolean,
    requestId: string,
  ): Promise<SaveTextFileResult>;
  readImageFile(
    repositoryRoot: string,
    repositoryId: string,
    path: string,
  ): Promise<ImagePreview>;
}

export interface GitReadBridge {
  readRepositorySlices(
    repositoryRoot: string,
    slices: RepositoryStateSlice[],
  ): Promise<RepositorySliceProject>;
  readTrackedChanges(repositoryRoot: string): Promise<TrackedChangeScan>;
  readHistoryPage(
    repositoryRoot: string,
    query: HistoryQuery,
    offset: number,
    limit: number,
  ): Promise<HistoryPage>;
  readHistoryCount(repositoryRoot: string, query: HistoryQuery): Promise<number>;
  scanUntracked(repositoryRoot: string, scanId: string): Promise<UntrackedScan>;
  cancelUntrackedScan(scanId: string): Promise<void>;
  readDiff(repositoryRoot: string, path: string, staged: boolean): Promise<DiffResult>;
  readLocalDiff(
    repositoryRoot: string,
    selected: FileChange,
    expandedUnchanged?: boolean,
  ): Promise<DiffResult>;
  readWorkingDiffBase(
    repositoryRoot: string,
    selected: FileChange,
  ): Promise<WorkingDiffBase>;
  readLocalImageDiff(
    repositoryRoot: string,
    selected: FileChange,
  ): Promise<ImageDiffPreview>;
  readCommitDetails(
    repositoryRoot: string,
    repositoryId: string,
    commitOid: string,
  ): Promise<CommitDetails>;
  readStashCatalog(repositoryRoot: string): Promise<StashCatalog>;
  readStashDetails(
    repositoryRoot: string,
    repositoryId: string,
    stashOid: string,
  ): Promise<CommitDetails>;
  readStashDiff(
    repositoryRoot: string,
    repositoryId: string,
    stashOid: string,
    path: string,
    originalPath: string | null,
    expandedUnchanged?: boolean,
  ): Promise<CommitDiffResult>;
  readCommitComparisonDetails(
    repositoryRoot: string,
    repositoryId: string,
    beforeOid: string,
    afterOid: string,
  ): Promise<CommitComparisonDetails>;
  readCommitFile(
    repositoryRoot: string,
    repositoryId: string,
    commitOid: string,
    selected: CommitFileChange,
  ): Promise<CommitFilePreview>;
  compareCommitFileToCurrent(
    repositoryRoot: string,
    repositoryId: string,
    commitOid: string,
    selected: CommitFileChange,
    currentContent: string | null,
    expectedCurrentRevision: string | null,
  ): Promise<CommitFileComparison>;
  prepareCommitFileRestore(
    repositoryRoot: string,
    planId: string,
    repositoryId: string,
    commitOid: string,
    selected: CommitFileChange,
  ): Promise<CommitFileRestorePreview>;
  executeCommitFileRestore(
    repositoryRoot: string,
    planId: string,
  ): Promise<FileRestoreApplyResult>;
  listCommitFileRestoreRecoveries(
    repositoryRoot: string,
  ): Promise<FileRestoreRecoverySummary[]>;
  rollbackCommitFileRestore(
    repositoryRoot: string,
    recoveryId: string,
  ): Promise<FileRestoreApplyResult>;
  finalizeCommitFileRestore(repositoryRoot: string, recoveryId: string): Promise<void>;
  readGitBlame(
    repositoryRoot: string,
    repositoryId: string,
    path: string,
    commitOid: string | null,
    parent: boolean,
  ): Promise<GitBlameResult>;
  readCommitDiff(
    repositoryRoot: string,
    repositoryId: string,
    commitOid: string,
    path: string,
    originalPath: string | null,
    expandedUnchanged?: boolean,
  ): Promise<CommitDiffResult>;
  readCommitComparisonDiff(
    repositoryRoot: string,
    repositoryId: string,
    beforeOid: string,
    afterOid: string,
    path: string,
    originalPath: string | null,
    expandedUnchanged?: boolean,
  ): Promise<CommitComparisonDiffResult>;
  readCommitImageDiff(
    repositoryRoot: string,
    repositoryId: string,
    commitOid: string,
    path: string,
    originalPath: string | null,
  ): Promise<ImageDiffPreview>;
  readCommitComparisonImageDiff(
    repositoryRoot: string,
    repositoryId: string,
    beforeOid: string,
    afterOid: string,
    path: string,
    originalPath: string | null,
  ): Promise<ImageDiffPreview>;
  readPushPreview(
    repositoryRoot: string,
    repositoryId: string,
    remote: string,
    tagMode: PushTagMode,
    offset: number,
    pageSize: number,
    destinationBranch?: string | null,
    sourceBranch?: string | null,
  ): Promise<PushPreview>;
  readPushFileCommit(
    repositoryRoot: string,
    repositoryId: string,
    remote: string,
    tagMode: PushTagMode,
    previewToken: string,
    path: string,
    destinationBranch?: string | null,
    sourceBranch?: string | null,
  ): Promise<CommitDetails | null>;
}

export interface GitOperationBridge {
  stagePaths(repositoryRoot: string, repositoryId: string, paths: string[]): Promise<WorkingTreeMutationOutcome>;
  trashUntrackedPaths(repositoryRoot: string, repositoryId: string, paths: string[]): Promise<WorkingTreeMutationOutcome>;
  unstagePaths(repositoryRoot: string, repositoryId: string, paths: string[]): Promise<WorkingTreeMutationOutcome>;
  commitChanges(
    repositoryRoot: string,
    message: string,
    selected: FileChange[],
  ): Promise<CommitSelectedResult>;
  stashChanges(
    repositoryRoot: string,
    message: string,
    selected: FileChange[],
    keepIndex: boolean,
  ): Promise<RepositoryMutationOutcome>;
  revertChanges(
    repositoryRoot: string,
    plan: RestoreChangesPlan,
  ): Promise<WorkingTreeMutationOutcome>;
  prepareRestoreChanges(repositoryRoot: string, selected: FileChange[]): Promise<RestoreChangesPlan>;
  listGitWorktreeRecoveries(repositoryRoot: string): Promise<GitWorktreeRecovery[]>;
  undoGitWorktreeRecovery(repositoryRoot: string, recoveryId: string): Promise<RepositoryMutationOutcome>;
  switchBranch(repositoryRoot: string, targetFullName: string): Promise<RepositoryMutationOutcome>;
  createBranch(repositoryRoot: string, name: string): Promise<RepositoryMutationOutcome>;
  prepareBranchMutation(
    repositoryRoot: string,
    repositoryId: string,
    request: BranchMutationRequest,
  ): Promise<BranchMutationPlan>;
  executeBranchMutation(
    repositoryRoot: string,
    repositoryId: string,
    plan: BranchMutationPlan,
    operationId: string,
  ): Promise<RepositoryMutationOutcome>;
  prepareWorktreeCreation(
    repositoryRoot: string,
    request: WorktreeCreationRequest,
  ): Promise<WorktreeCreationPlan>;
  executeWorktreeCreation(
    repositoryRoot: string,
    plan: WorktreeCreationPlan,
  ): Promise<RepositoryMutationOutcome>;
  executeTagMutation(
    repositoryRoot: string,
    repositoryId: string,
    request: TagMutationRequest,
    operationId: string,
  ): Promise<RepositoryMutationOutcome>;
  executeStashMutation(
    repositoryRoot: string,
    request: StashMutationRequest,
  ): Promise<RepositoryMutationOutcome>;
  prepareRemoteMutation(
    repositoryRoot: string,
    request: RemoteMutationRequest,
  ): Promise<RemoteMutationPlan>;
  executeRemoteMutation(
    repositoryRoot: string,
    plan: RemoteMutationPlan,
  ): Promise<RepositoryMutationOutcome>;
  prepareGitReset(repositoryRoot: string, repositoryId: string, targetOid: string): Promise<GitResetPlan>;
  executeGitReset(
    repositoryRoot: string,
    repositoryId: string,
    plan: GitResetPlan,
    mode: GitResetMode,
  ): Promise<RepositoryMutationOutcome>;
  prepareHeadCommitMutation(
    repositoryRoot: string,
    repositoryId: string,
    selectedHeadOid: string,
    kind: HeadCommitMutationKind,
  ): Promise<GitResetPlan>;
  executeHeadCommitMutation(
    repositoryRoot: string,
    repositoryId: string,
    plan: GitResetPlan,
    kind: HeadCommitMutationKind,
  ): Promise<RepositoryMutationOutcome>;
  readRemoteAuthentication(
    repositoryRoot: string,
    repositoryId: string,
    remote: string,
  ): Promise<RemoteAuthenticationStatus>;
  storeRemoteHttpsCredential(
    repositoryRoot: string,
    repositoryId: string,
    remote: string,
    username: string,
    token: string,
  ): Promise<RemoteAuthenticationStatus>;
  configureRemoteSsh(
    repositoryRoot: string,
    repositoryId: string,
    remote: string,
    sshUrl: string,
  ): Promise<RemoteAuthenticationStatus>;
  fetchRemote(
    repositoryRoot: string,
    remote: string,
    tagMode: FetchTagMode,
    operationId: string,
  ): Promise<RepositoryMutationOutcome>;
  pullCurrent(repositoryRoot: string, operationId: string): Promise<RepositoryMutationOutcome>;
  updateLocalBranch(
    repositoryRoot: string,
    sourceBranch: string,
    expectedOid: string,
    operationId: string,
  ): Promise<RepositoryMutationOutcome>;
  pushCurrent(
    repositoryRoot: string,
    repositoryId: string,
    remote: string,
    mode: PushMode,
    tagMode: PushTagMode,
    previewToken: string,
    operationId: string,
    destinationBranch?: string | null,
    sourceBranch?: string | null,
  ): Promise<RepositoryMutationOutcome>;
  cancelRemoteOperation(repositoryRoot: string, operationId: string): Promise<void>;
  readGitOperation(repositoryRoot: string): Promise<GitOperationSnapshot | null>;
  prepareGitOperation(
    repositoryRoot: string,
    repositoryId: string,
    kind: GitOperationKind,
    targetRefs: string[],
    message: string | null,
  ): Promise<GitOperationPlan>;
  executeGitOperation(
    repositoryRoot: string,
    repositoryId: string,
    plan: GitOperationPlan,
  ): Promise<RepositoryMutationOutcome>;
  runGitOperationAction(
    repositoryRoot: string,
    repositoryId: string,
    action: GitOperationAction,
  ): Promise<RepositoryMutationOutcome>;
  readConflictContent(repositoryRoot: string, repositoryId: string, path: string): Promise<GitConflictContent>;
  resolveConflict(
    repositoryRoot: string,
    repositoryId: string,
    path: string,
    expectedRevisionToken: string,
    content: string | null,
  ): Promise<GitOperationMutationOutcome>;
}

export type DesktopBridge = AppUpdateBridge & DesktopShellBridge & WorkspaceBridge & GitReadBridge & GitOperationBridge & TerminalBridge & TaskExecutionBridge & TaskArtifactBridge & PluginTaskCacheBridge & PluginProcessQueryBridge & PluginToolOperationBridge & PluginMarketplaceBridge & InstalledPluginRuntimeBridge;
