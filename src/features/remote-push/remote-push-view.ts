import { fileTypeIcon } from "../../file-icons.ts";
import { icon } from "../../icons.ts";
import { identifyDiffSides, type DiffSideLabels } from "../../diff-presentation.ts";
import type { EditorCopy } from "../../localization/catalog.ts";
import { READ_ONLY_DIFF_CAPABILITIES } from "../../shared/diff-review/diff-review-model.ts";
import { renderDiffReviewToolbar } from "../../shared/diff-review/diff-review-toolbar.ts";
import { renderSelectControl } from "../../shared/select-control.ts";
import { DEFAULT_LOCALIZATION, type Localization } from "../../localization/localization.ts";
import type { OperationErrorPresentation } from "../../localization/error-message.ts";
import type {
  ChangeKind,
  CommitFileChange,
  ImagePreview,
  PushPreview,
  RepositorySnapshot,
} from "../../models.ts";
import { remotePolicy, requiresRemoteConfiguration } from "../../remote-policy.ts";
import { repositoryBranch, repositoryRemotes } from "./git-root-scope.ts";
import {
  buildCommitFileTree,
  type CommitFileTreeNode,
} from "../../presentation/git-presentation.ts";
import { compactDirectoryChain } from "../../presentation/compact-file-tree.ts";
import { sortFilesByName } from "../../presentation/file-name-order.ts";
import { isImagePreviewPath } from "../../presentation/image-preview.ts";
import { formatPresentationDateTime } from "../../presentation/date-time.ts";
import { renderHierarchicalCollectionToolbar } from "../../presentation/hierarchical-collection-toolbar.ts";
import type { AppPreferences } from "../../preferences.ts";
import {
  filesForPushReview,
  isPushPreviewActionable,
  pushConfirmationAvailability,
} from "./push-review.ts";
import { isValidGitBranchName } from "./git-branch-name.ts";
import type { RemoteAuthenticationState } from "./remote-authentication-controller.ts";
import {
  isRemoteUpdateStrategyAvailable,
  type RemotePushState,
} from "./remote-push-state.ts";

export interface RemotePushDialogViewModel {
  readonly snapshot: RepositorySnapshot;
  readonly state: RemotePushState;
  readonly workspaceRoot: string | null;
  readonly preferences: AppPreferences;
  readonly selectedProjectFileAvailable: boolean;
  readonly authentication?: RemoteAuthenticationState;
  readonly localization?: Localization;
}

export function renderRemoteToolbarView(
  root: ParentNode,
  snapshot: RepositorySnapshot | null,
  state: RemotePushState,
  loading: boolean,
  localization: Localization = DEFAULT_LOCALIZATION,
): void {
  const toolbar = query(root, "#remote-toolbar");
  const select = query<HTMLSelectElement>(root, "#topbar-remote-select");
  const cancel = query<HTMLButtonElement>(root, "#cancel-remote-operation");
  toolbar.classList.toggle("git-unavailable", !snapshot);
  if (!snapshot) {
    renderUnavailableToolbar(root, select, cancel, localization);
    return;
  }

  const copy = localization.catalog.remote;
  const policy = remotePolicy(snapshot, state.selectedRemote, localization);
  const mainRemotes = repositoryRemotes(snapshot, ".");
  const configuresMissingRemote = requiresRemoteConfiguration(snapshot);
  const operation = state.operation?.root === snapshot.root ? state.operation : null;
  select.innerHTML = mainRemotes.length
    ? mainRemotes.map((remote) => `<option value="${escapeAttribute(remote.name)}" ${remote.name === policy.selectedRemote?.name ? "selected" : ""}>${escapeHtml(remote.name)}${remote.fetchSupported ? "" : ` · ${escapeHtml(copy.unsupported)}`}</option>`).join("")
    : `<option>${escapeHtml(copy.noRemote)}</option>`;
  select.disabled = Boolean(operation) || loading || mainRemotes.length === 0;

  const branchName = snapshot.branch.head ?? copy.noBranch;
  const selectedName = policy.selectedRemote?.name ?? copy.noRemote;
  const sourceRef = snapshot.branch.head ? `refs/heads/${snapshot.branch.head}` : copy.noCheckedOutBranch;
  const destinationRef = snapshot.branch.upstreamRef ?? sourceRef;
  const remoteScope = copy.selectedRemoteScope(selectedName);
  select.title = remoteScope;
  select.setAttribute("aria-label", remoteScope);
  const tracksSelected = snapshot.branch.upstreamRemote === policy.selectedRemote?.name;
  const actions = [
    { kind: "pull", button: "#remote-update", hint: "#remote-update-hint", policy: policy.pull, iconName: "download" },
    { kind: "push", button: "#remote-push", hint: "#remote-push-hint", policy: policy.push, iconName: "upload" },
  ] as const;
  for (const action of actions) {
    const button = query<HTMLButtonElement>(root, action.button);
    const exactScope = remoteActionDescription(
      action.kind,
      snapshot,
      selectedName,
      sourceRef,
      destinationRef,
      tracksSelected,
      localization,
    );
    const transientBlock = operation
      ? copy.operationInProgress(copy.actionNames[operation.kind])
      : loading
        ? copy.workbenchBusy
        : null;
    const policyDetail = action.policy.enabled
      ? action.policy.detail
      : copy.unavailable(action.policy.detail);
    const title = `${exactScope} ${transientBlock ? copy.unavailable(transientBlock) : policyDetail}`;
    const unavailable = Boolean(operation) || loading ||
      (!action.policy.enabled && !configuresMissingRemote);
    button.disabled = false;
    button.setAttribute("aria-disabled", String(unavailable));
    button.classList.toggle("unavailable", unavailable);
    button.title = title;
    button.setAttribute("aria-label", title);
    button.classList.toggle("running", operation?.kind === action.kind);
    const visual = operation?.kind === action.kind && !operation.cancelling
      ? '<span class="spinner" aria-hidden="true"></span>'
      : `${icon(action.iconName, 18)}${remoteCountBadge(action.kind, snapshot, tracksSelected)}`;
    button.innerHTML = visual;
    if (action.hint) {
      const hint = query<HTMLElement>(root, action.hint);
      hint.title = title;
      hint.setAttribute("aria-label", title);
    }
  }

  cancel.classList.toggle("hidden", !operation || operation.background);
  cancel.disabled = !operation || operation.background || operation.cancelling;
  cancel.title = operation
    ? copy.cancelOperation(copy.actionNames[operation.kind], branchName, selectedName)
    : copy.cancelRemoteOperation;
  cancel.setAttribute("aria-label", cancel.title);
}

export function renderRemoteDialogContent(model: RemotePushDialogViewModel): string {
  const body = model.state.dialog === "update"
    ? renderUpdateDialog(model)
    : `${renderPushDialog(model)}${renderPushDiffDialog(model)}`;
  return `${body}${renderRemoteAuthenticationDialog(model)}`;
}

export function pushReviewFiles(
  preview: PushPreview,
  state: RemotePushState,
): CommitFileChange[] {
  return filesForPushReview(preview.files, state.pushSelectedCommit, state.pushCommitDetails);
}

function renderUnavailableToolbar(
  root: ParentNode,
  select: HTMLSelectElement,
  cancel: HTMLButtonElement,
  localization: Localization,
): void {
  const copy = localization.catalog.remote;
  select.innerHTML = `<option>${escapeHtml(copy.noRemote)}</option>`;
  select.disabled = true;
  select.title = copy.selectionUnavailable;
  select.setAttribute("aria-label", select.title);
  cancel.classList.add("hidden");
  const unavailable = [
    ["#remote-update", copy.updateUnavailable],
    ["#remote-push", copy.pushUnavailable],
  ] as const;
  for (const [selector, description] of unavailable) {
    const button = query<HTMLButtonElement>(root, selector);
    button.disabled = false;
    button.setAttribute("aria-disabled", "true");
    button.classList.add("unavailable");
    button.title = description;
    button.setAttribute("aria-label", description);
    const hint = button.closest<HTMLElement>(".topbar-remote-action");
    hint?.setAttribute("aria-label", description);
    if (hint) {
      hint.title = description;
    }
  }
}

function remoteActionDescription(
  kind: "pull" | "push",
  snapshot: RepositorySnapshot,
  selectedName: string,
  sourceRef: string,
  destinationRef: string,
  tracksSelected: boolean,
  localization: Localization,
): string {
  const copy = localization.catalog.remote;
  if (kind === "pull") {
    return copy.updateDescription(sourceRef, selectedName, destinationRef);
  }
  const ahead = tracksSelected ? snapshot.branch.ahead : 0;
  return copy.pushDescription(sourceRef, selectedName, destinationRef, ahead);
}

function remoteCountBadge(
  kind: "pull" | "push",
  snapshot: RepositorySnapshot,
  tracksSelected: boolean,
): string {
  if (kind === "pull" && tracksSelected && snapshot.branch.behind > 0) {
    return `<span class="remote-count-badge" aria-hidden="true">${compactCount(snapshot.branch.behind)}</span>`;
  }
  if (kind === "push" && tracksSelected && snapshot.branch.ahead > 0) {
    return `<span class="remote-count-badge" aria-hidden="true">${compactCount(snapshot.branch.ahead)}</span>`;
  }
  return "";
}

function renderUpdateDialog(model: RemotePushDialogViewModel): string {
  const { snapshot, state } = model;
  const localization = model.localization ?? DEFAULT_LOCALIZATION;
  const copy = localization.catalog.remote;
  const policy = remotePolicy(snapshot, state.selectedRemote, localization);
  const remote = policy.selectedRemote?.name ?? copy.noRemote;
  const branch = snapshot.branch.head ?? copy.noBranch;
  const source = snapshot.branch.head ? `refs/heads/${snapshot.branch.head}` : copy.noBranch;
  const destination = snapshot.branch.upstreamRef ?? copy.noUpstream;
  const operation = state.operation?.kind === "pull" ? state.operation : null;
  const strategy = state.updateStrategy;
  const fastForwardAvailable = isRemoteUpdateStrategyAvailable(snapshot, "ffOnly");
  const rebaseAvailable = isRemoteUpdateStrategyAvailable(snapshot, "rebase");
  const strategyLabel = copy.strategies[strategy];
  const busyLabel = operation?.cancelling
    ? copy.cancelling
    : operation
      ? copy.updating
      : strategy === "ffOnly"
        ? copy.update
        : copy.fetchAndReview(strategyLabel);
  const error = state.dialogError ? renderRemoteError(state.dialogError, localization) : "";
  return `<section class="dialog remote-action-dialog update-dialog" role="dialog" aria-modal="true" aria-labelledby="remote-dialog-title" aria-describedby="remote-dialog-description">
    <div class="dialog-heading"><h2 id="remote-dialog-title">${escapeHtml(copy.updateBranch(branch))}</h2><button class="icon-button" id="remote-dialog-close" type="button" aria-label="${escapeAttribute(copy.cancelUpdateConfirmation)}" title="${escapeAttribute(localization.catalog.common.cancel)}" ${operation ? "disabled" : ""}>${icon("close", 18)}</button></div>
    <p id="remote-dialog-description">${escapeHtml(copy.updateDescriptionText)}</p>
    <div class="remote-dialog-route" aria-label="${escapeAttribute(copy.updateRoute)}"><code>${escapeHtml(source)}</code><span>←</span><code>${escapeHtml(`${remote}:${destination}`)}</code></div>
    ${error}
    <fieldset class="remote-strategy-list" ${operation ? "disabled" : ""}><legend>${escapeHtml(copy.updateMethod)}</legend><label class="remote-strategy-card ${strategy === "ffOnly" ? "selected" : ""} ${fastForwardAvailable ? "" : "unavailable"}"><input type="radio" name="update-strategy" value="ffOnly" ${strategy === "ffOnly" ? "checked" : ""} ${fastForwardAvailable ? "" : "disabled"}/><span><strong>${escapeHtml(copy.fastForwardOnly)}</strong><small>${escapeHtml(copy.fastForwardDetail)}</small></span></label><label class="remote-strategy-card ${strategy === "merge" ? "selected" : ""}"><input type="radio" name="update-strategy" value="merge" ${strategy === "merge" ? "checked" : ""}/><span><strong>${escapeHtml(copy.mergeIncoming)}</strong><small>${escapeHtml(copy.mergeIncomingDetail)}</small></span></label><label class="remote-strategy-card ${strategy === "rebase" ? "selected" : ""} ${rebaseAvailable ? "" : "unavailable"}"><input type="radio" name="update-strategy" value="rebase" ${strategy === "rebase" ? "checked" : ""} ${rebaseAvailable ? "" : "disabled"}/><span><strong>${escapeHtml(copy.rebaseCurrent)}</strong><small>${escapeHtml(copy.rebaseCurrentDetail)}</small></span></label></fieldset>
    <p class="remote-dialog-note">${escapeHtml(copy.updateSafetyNote)}</p>
    <div class="remote-update-footer"><label class="remote-update-memory"><input id="remote-update-remember-strategy" type="checkbox" ${state.rememberUpdateStrategy ? "checked" : ""} ${operation ? "disabled" : ""}/><span>${escapeHtml(copy.dontAskAgain)}</span></label><div class="dialog-actions">${operation ? `<button class="secondary-button" id="remote-dialog-cancel-operation" type="button" ${operation.cancelling ? "disabled" : ""}>${escapeHtml(operation.cancelling ? copy.cancelling : copy.cancelUpdate)}</button>` : `<button class="secondary-button" id="remote-dialog-cancel" type="button">${escapeHtml(localization.catalog.common.cancel)}</button>`}<button class="primary-button" id="remote-dialog-confirm-update" type="button" aria-label="${escapeAttribute(strategy === "ffOnly" ? copy.updateFastForwardAria(source, remote, destination) : copy.updateReviewAria(remote, strategyLabel, destination, source))}" ${operation || !policy.pull.enabled ? "disabled" : ""}>${escapeHtml(busyLabel)}</button></div></div>
  </section>`;
}

function renderPushDialog(model: RemotePushDialogViewModel): string {
  const { snapshot, state } = model;
  const localization = model.localization ?? DEFAULT_LOCALIZATION;
  const copy = localization.catalog.remote;
  const preview = state.pushPreview;
  const sourceBranch = pushSourceBranch(snapshot, state, preview) ?? copy.currentBranchFallback;
  const operation = state.operation?.kind === "push" ? state.operation : null;
  const authentication = model.authentication;
  const authenticationDialogOpen = Boolean(authentication?.dialog);
  const authenticationChecking = Boolean(authentication?.checking);
  const dialogError = state.dialogError ?? (!authenticationDialogOpen ? authentication?.error : null);
  const error = dialogError ? renderRemoteError(dialogError, localization) : "";
  const body = preview
    ? renderPushPreviewBody(model, preview)
    : state.pushPreviewLoading
      ? `<div class="remote-dialog-loading" role="status"><span class="spinner"></span><span>${escapeHtml(copy.readingPushPreview)}</span></div>`
      : `<div class="remote-dialog-empty">${escapeHtml(copy.pushPreviewUnavailable)}</div>`;
  const route = preview ? copy.route(preview.sourceRef, preview.remote, preview.destinationRef) : copy.selectedRoute;
  const forceSelected = state.pushMode === "forceWithLease";
  const modeAllowed = Boolean(preview && (forceSelected ? preview.forceWithLeaseAllowed : preview.ordinaryAllowed));
  const branchValid = !state.pushCustomBranch || isValidGitBranchName(state.pushCustomBranchInput.trim());
  const actionable = isPushPreviewActionable(preview) && branchValid;
  const modeMenuAvailable = Boolean(
    preview &&
    actionable &&
    (preview.ordinaryAllowed || preview.forceWithLeaseAllowed) &&
    !operation &&
    !authenticationChecking
  );
  const modeBlocker = preview ? forceSelected ? preview.forceWithLeaseBlockReason : preview.ordinaryBlockReason : null;
  const actionLabel = forceSelected ? copy.forcePushWithLease : preview?.publish ? copy.publish : copy.push;
  const tagsLabel = preview?.tags.length ? copy.tags(preview.tags.length) : copy.noMatchingTags;
  const confirmation = pushConfirmationAvailability({ operationActive: Boolean(operation) || authenticationChecking, previewLoading: state.pushPreviewLoading, previewRefreshing: state.pushPreviewRefreshing, actionable, modeAllowed });
  return `<section class="dialog remote-action-dialog push-dialog" role="dialog" aria-modal="${state.pushDiff || authenticationDialogOpen ? "false" : "true"}" aria-labelledby="remote-dialog-title" aria-describedby="remote-dialog-description" ${state.pushDiff || authenticationDialogOpen ? 'aria-hidden="true" inert' : ""}>
    <div class="dialog-heading"><div><h2 id="remote-dialog-title">${escapeHtml(copy.pushCommitsTo(sourceBranch))}</h2></div><button class="icon-button" id="remote-dialog-close" type="button" aria-label="${escapeAttribute(copy.cancelPushConfirmation)}" title="${escapeAttribute(localization.catalog.common.cancel)}" ${operation ? "disabled" : ""}>${icon("close", 18)}</button></div>
    <p id="remote-dialog-description" class="visually-hidden">${escapeHtml(copy.pushReviewDescription)}</p>${error}${renderPushRepositories(model)}${renderPushRoute(model, preview)}${body}${modeBlocker ? `<div class="remote-dialog-warning" role="status">${escapeHtml(localization.catalog.errors.translate(modeBlocker))}</div>` : ""}
    <p class="remote-dialog-note">${escapeHtml(forceSelected ? copy.forcePushNote : copy.ordinaryPushNote)} ${escapeHtml(copy.tagsAndRetryNote)}</p>
    <div class="push-dialog-footer"><div class="push-tags-control"><label><input id="push-tags-enabled" type="checkbox" ${state.pushTagsEnabled ? "checked" : ""} ${operation ? "disabled" : ""}/><span>${escapeHtml(copy.pushTags)}</span></label>${renderSelectControl(`<select id="push-tag-mode" aria-label="${escapeAttribute(copy.tagScope)}" ${!state.pushTagsEnabled || operation ? "disabled" : ""}><option value="all" ${state.pushTagMode === "all" ? "selected" : ""}>${escapeHtml(copy.all)}</option><option value="currentBranch" ${state.pushTagMode === "currentBranch" ? "selected" : ""}>${escapeHtml(copy.currentBranch)}</option></select>`)}<span class="push-tag-count" aria-live="polite">${state.pushPreviewRefreshing ? `<span class="spinner" aria-hidden="true"></span> ${escapeHtml(copy.refreshingReview)}` : state.pushTagsEnabled && preview ? escapeHtml(tagsLabel) : ""}</span></div>
      <div class="push-dialog-actions">${operation ? `<button class="secondary-button" id="remote-dialog-cancel-operation" type="button" ${operation.cancelling ? "disabled" : ""}>${escapeHtml(operation.cancelling ? copy.cancelling : copy.cancelPush)}</button>` : `<button class="secondary-button" id="remote-dialog-cancel" type="button">${escapeHtml(localization.catalog.common.cancel)}</button>`}<div class="push-split-action"><button class="primary-button push-primary-action" id="remote-dialog-confirm-push" type="button" aria-label="${escapeAttribute(copy.pushConfirmationAria(actionLabel, preview?.totalCommits ?? 0, preview?.tags.length ?? 0, route))}" aria-disabled="${confirmation.ariaDisabled}" data-refreshing="${state.pushPreviewRefreshing}" ${confirmation.nativeDisabled ? "disabled" : ""}>${escapeHtml(operation?.cancelling ? copy.cancelling : operation ? copy.pushing : authenticationChecking ? copy.checkingAuthentication : actionLabel)}</button><button class="primary-button push-mode-toggle" id="push-mode-toggle" type="button" aria-label="${escapeAttribute(copy.choosePushMode)}" aria-haspopup="menu" aria-expanded="${state.pushModeMenuOpen}" ${modeMenuAvailable ? "" : "disabled"}><span class="push-mode-chevron" aria-hidden="true"></span></button><div class="push-mode-menu ${state.pushModeMenuOpen ? "" : "hidden"}" role="menu" aria-label="${escapeAttribute(copy.pushMode)}"><button type="button" role="menuitemradio" data-push-mode="ordinary" aria-checked="${!forceSelected}" ${preview?.ordinaryAllowed ? "" : "disabled"}><span><strong>${escapeHtml(copy.push)}</strong><small>${escapeHtml(copy.ordinaryNonForce)}</small></span>${!forceSelected ? icon("check", 13) : ""}</button><button type="button" role="menuitemradio" data-push-mode="forceWithLease" aria-checked="${forceSelected}" ${preview?.forceWithLeaseAllowed ? "" : "disabled"}><span><strong>${escapeHtml(copy.forcePushWithLease)}</strong><small>${escapeHtml(copy.forceLeaseDetail)}</small></span>${forceSelected ? icon("check", 13) : ""}</button></div></div></div>
    </div>
  </section>`;
}

function renderPushRepositories(model: RemotePushDialogViewModel): string {
  const { snapshot, state } = model;
  if (snapshot.repositoryRoots.length <= 1) return "";
  const localization = model.localization ?? DEFAULT_LOCALIZATION;
  const copy = localization.catalog.remote;
  const buttons = snapshot.repositoryRoots.map((root) => {
    const branch = repositoryBranch(snapshot, root.id);
    const branchName = branch?.head ?? copy.noCheckedOutBranch;
    const outgoing = branch?.ahead ?? 0;
    const available = Boolean(branch?.head && repositoryRemotes(snapshot, root.id).some((remote) => remote.pushSupported));
    const selected = root.id === state.pushRepositoryId;
    const outgoingLabel = copy.outgoingCommitCount(outgoing);
    return `<button class="push-repository-option ${selected ? "selected" : ""}" type="button" role="radio" aria-checked="${selected}" aria-label="${escapeAttribute(`${root.displayName}: ${branchName}, ${outgoingLabel}`)}" data-push-repository-id="${escapeAttribute(root.id)}" ${available && !state.operation ? "" : "disabled"}>${icon("branch", 14)}<span><strong>${escapeHtml(root.displayName)}</strong><small>${escapeHtml(branchName)}</small></span><em>${escapeHtml(outgoingLabel)}</em></button>`;
  }).join("");
  const label = localization.catalog.history.roots(snapshot.repositoryRoots.length);
  return `<div class="push-repository-selector" role="radiogroup" aria-label="${escapeAttribute(label)}"><span class="push-repository-label">${escapeHtml(label)}</span>${buttons}</div>`;
}

function renderPushRoute(model: RemotePushDialogViewModel, preview: PushPreview | null): string {
  const { snapshot, state } = model;
  const localization = model.localization ?? DEFAULT_LOCALIZATION;
  const copy = localization.catalog.remote;
  const branch = pushSourceBranch(snapshot, state, preview) ?? copy.currentBranchFallback;
  const selectedRemote = preview?.remote ?? state.selectedRemote ?? "";
  const destination = preview?.destinationRef ?? `refs/heads/${state.destinationBranch ?? branch}`;
  const destinationBranch = destination.replace(/^refs\/heads\//, "");
  const outgoingCount = preview?.totalCommits ?? 0;
  const options = repositoryRemotes(snapshot, state.pushRepositoryId).map((remote) => `<option value="${escapeAttribute(remote.name)}" ${remote.name === selectedRemote ? "selected" : ""} ${remote.pushSupported ? "" : "disabled"}>${escapeHtml(remote.name)}${remote.pushSupported ? "" : ` · ${escapeHtml(copy.unsupported)}`}</option>`).join("");

  const existingRemoteBranches = new Set<string>();
  const remotePrefix = `refs/remotes/${selectedRemote}/`;
  for (const b of snapshot.branches) {
    if ((b.repositoryId ?? ".") === state.pushRepositoryId && b.kind === "remote") {
      let branchName = "";
      if (b.fullName.startsWith(remotePrefix)) {
        branchName = b.fullName.slice(remotePrefix.length);
      } else {
        const slash = b.name.indexOf("/");
        if (slash >= 0 && b.name.slice(0, slash) === selectedRemote) {
          branchName = b.name.slice(slash + 1);
        }
      }
      if (branchName) {
        existingRemoteBranches.add(branchName);
      }
    }
  }

  const candidates: string[] = [branch];
  if (destinationBranch && !candidates.includes(destinationBranch)) {
    candidates.push(destinationBranch);
  }
  const sortedRemotes = Array.from(existingRemoteBranches).sort((a, b) => a.localeCompare(b));
  for (const rb of sortedRemotes) {
    if (!candidates.includes(rb)) candidates.push(rb);
  }
  const showNewBadge = !existingRemoteBranches.has(destinationBranch);
  const branchOptions = [
    `<option value="__new__" data-editable="branch" data-placeholder="${escapeAttribute(copy.newBranchPlaceholder)}" data-error="${escapeAttribute(copy.invalidBranchName)}">${escapeHtml(copy.newBranchOption)}</option>`,
    ...candidates.map((candidate) => {
      return `<option value="${escapeAttribute(candidate)}" ${candidate === destinationBranch ? "selected" : ""}>${escapeHtml(candidate)}</option>`;
    }),
  ].join("");
  const branchControl = `<span class="push-branch-control" data-selected-value="${escapeAttribute(destinationBranch)}">${renderSelectControl(`<select id="push-branch-select" aria-label="${escapeAttribute(copy.remoteBranch)}" title="${escapeAttribute(destinationBranch)}" ${state.pushPreviewRefreshing || state.operation ? "disabled" : ""}>${branchOptions}</select>`)}</span>`;

  return `<div class="push-route-row" aria-label="${escapeAttribute(copy.pushRouteAria(branch, `${selectedRemote}/${destinationBranch}`))}"><button class="push-route-endpoint push-route-scope ${state.pushSelectedCommit ? "" : "selected"}" id="push-all-commits" type="button" aria-pressed="${state.pushSelectedCommit === null}" title="${escapeAttribute(copy.showAllOutgoingFiles)}"><span class="push-route-kind">${escapeHtml(copy.localBranch)}</span><span class="push-route-name">${icon("branch", 14)}<strong>${escapeHtml(branch)}</strong></span><small>${escapeHtml(copy.outgoingCommitCount(outgoingCount))} · ${escapeHtml(copy.showAllFiles)}</small></button><span class="push-route-arrow" aria-hidden="true"><small>${escapeHtml(copy.push)}</small><strong>→</strong></span><div class="push-route-endpoint push-remote-target"><span class="push-route-kind">${escapeHtml(copy.remoteBranch)}</span><span class="push-route-name push-route-destination">${icon("upload", 14)}${renderSelectControl(`<select id="push-remote-select" aria-label="${escapeAttribute(copy.pushRemote)}" ${state.pushPreviewRefreshing || state.operation ? "disabled" : ""}>${options}</select>`)}<span class="push-route-separator">/</span>${branchControl}${showNewBadge ? `<span class="push-branch-badge new">${escapeHtml(copy.newBadge)}</span>` : ""}</span><small>${escapeHtml(copy.selectedDestination)}</small></div></div>`;
}

function pushSourceBranch(
  snapshot: RepositorySnapshot,
  state: RemotePushState,
  preview: PushPreview | null,
): string | null {
  if (preview?.branch) return preview.branch;
  if (state.sourceBranch?.startsWith("refs/heads/")) {
    return state.sourceBranch.slice("refs/heads/".length);
  }
  return repositoryBranch(snapshot, state.pushRepositoryId)?.head ?? null;
}

function renderPushPreviewBody(model: RemotePushDialogViewModel, preview: PushPreview): string {
  const { state } = model;
  const localization = model.localization ?? DEFAULT_LOCALIZATION;
  const copy = localization.catalog.remote;
  const commits = preview.commits.length
    ? preview.commits.map((commit) => { const selected = state.pushSelectedCommit === commit.oid; return `<button class="push-commit-row ${selected ? "selected" : ""}" type="button" role="option" data-push-commit="${escapeAttribute(commit.oid)}" aria-selected="${selected}" aria-pressed="${selected}" title="${escapeAttribute(commit.oid)}"><span>${escapeHtml(commit.subject)}</span><small>${escapeHtml(commit.authorName)} · ${escapeHtml(formatPresentationDateTime(commit.authoredAt, localization))}</small></button>`; }).join("")
    : `<div class="remote-dialog-empty">${escapeHtml(copy.noNewCommitObjects)}${preview.publish ? ` ${escapeHtml(copy.publishCreatesDestination)}` : ""}</div>`;
  const reviewFiles = pushReviewFiles(preview, state);
  const files = renderPushFiles(model, preview, reviewFiles);
  const fileScope = state.pushSelectedCommit ? copy.filesInSelectedCommit : copy.filesInAllCommits;
  const paging = renderPushCommitPaging(model, preview);
  return `<div class="push-preview-grid"><section class="push-preview-commits" aria-labelledby="push-commits-title"><div class="push-preview-pane-heading"><h3 id="push-commits-title">${escapeHtml(copy.outgoingCommits)}</h3><span>${localization.number.format(preview.commits.length)}/${localization.number.format(preview.totalCommits)}</span></div><div class="push-commit-list" role="listbox" aria-label="${escapeAttribute(copy.outgoingListAria)}">${commits}${paging}</div>${!preview.hasMore && preview.truncated ? `<p class="push-preview-limit">${escapeHtml(copy.truncatedCommits(localization.number.format(preview.totalCommits)))}</p>` : ""}</section><div class="workbench-splitter vertical push-preview-splitter" id="push-preview-splitter" aria-label="${escapeAttribute(copy.resizePushPreview)}"></div><section class="push-preview-files" aria-labelledby="push-files-title"><div class="push-preview-pane-heading push-files-heading"><h3 id="push-files-title">${escapeHtml(fileScope)}</h3><span>${localization.number.format(reviewFiles.length)}${preview.filesTruncated && !state.pushSelectedCommit ? "+" : ""}</span>${pushFileToolbar(model, Boolean(state.pushSelectedFile))}</div><div class="push-file-list compact-file-tree" role="tree">${files}</div></section></div>`;
}

function renderPushCommitPaging(
  model: RemotePushDialogViewModel,
  preview: PushPreview,
): string {
  const { state } = model;
  if (!preview.hasMore && !state.pushPreviewLoadingMore && !state.pushPreviewPagingError) {
    return "";
  }
  const localization = model.localization ?? DEFAULT_LOCALIZATION;
  const copy = localization.catalog.remote;
  if (state.pushPreviewLoadingMore) {
    return `<div class="push-commit-page-status loading" id="push-commit-page-status" role="status"><span class="spinner" aria-hidden="true"></span><span>${escapeHtml(copy.loading)}</span></div>`;
  }
  if (state.pushPreviewPagingError) {
    const message = state.pushPreviewPagingError.detail ?? state.pushPreviewPagingError.summary;
    return `<div class="push-commit-page-status error" id="push-commit-page-status" role="status"><span>${escapeHtml(message)}</span><button type="button" id="push-commit-page-retry">${escapeHtml(localization.catalog.common.retry)}</button></div>`;
  }
  return `<div class="push-commit-page-status idle" id="push-commit-page-status" aria-hidden="true"></div>`;
}

function renderPushFiles(model: RemotePushDialogViewModel, preview: PushPreview, reviewFiles: CommitFileChange[]): string {
  const { state } = model;
  const localization = model.localization ?? DEFAULT_LOCALIZATION;
  const copy = localization.catalog.remote;
  if (state.pushCommitDetailsLoading) return `<div class="remote-dialog-loading compact" role="status"><span class="spinner"></span><span>${escapeHtml(copy.readingSelectedFiles)}</span></div>`;
  if (state.pushCommitDetailsError) return renderRemoteError(state.pushCommitDetailsError, localization, "remote-dialog-empty error");
  if (!reviewFiles.length) return `<div class="remote-dialog-empty">${escapeHtml(preview.filesTruncated && !state.pushSelectedCommit ? copy.pushedRangeExceeded : state.pushSelectedCommit ? copy.noSelectedCommitFiles : copy.noNetFileChanges)}</div>`;
  if (state.pushFileView === "flat") return sortFilesByName(reviewFiles).map((file) => pushFileRow(file, file.path === state.pushSelectedFile, null, localization)).join("");
  const rootExpanded = !state.pushCollapsedFileDirectories.has(".");
  const repositoryName = model.snapshot.repositoryRoots.find((root) => root.id === (preview.repositoryId ?? state.pushRepositoryId))?.displayName ?? basename(model.workspaceRoot ?? preview.branch);
  return `<details class="push-file-directory push-file-root" data-push-directory="." ${rootExpanded ? "open" : ""}><summary style="--tree-depth:0"><span class="tree-chevron">${icon("chevron", 12)}</span>${icon("folder", 15)}<span>${escapeHtml(repositoryName)}</span><small class="compact-file-tree-count">${escapeHtml(localization.catalog.history.fileCount(reviewFiles.length))}</small></summary><div role="group">${rootExpanded ? buildCommitFileTree(reviewFiles).map((node) => renderPushFileTreeNode(node, 1, model)).join("") : ""}</div></details>`;
}

function pushFileToolbar(model: RemotePushDialogViewModel, selected: boolean): string {
  const { state } = model;
  const localization = model.localization ?? DEFAULT_LOCALIZATION;
  const copy = localization.catalog.remote;
  const nextView = state.pushFileView === "tree" ? copy.flatList : copy.folderTree;
  return renderHierarchicalCollectionToolbar({
    mode: state.pushFileView,
    ariaLabel: copy.pushedFileToolbar,
    className: "push-file-toolbar",
    leadingHtml: `<button class="compact-icon-button" type="button" data-push-file-action="diff" title="${escapeAttribute(copy.openOutgoingDiff)}" aria-label="${escapeAttribute(copy.openOutgoingDiff)}" ${selected && !state.pushFileActionLoading ? "" : "disabled"}>${state.pushFileActionLoading ? '<span class="spinner"></span>' : icon("diff", 14)}</button><button class="compact-icon-button" type="button" data-push-file-action="open" title="${escapeAttribute(localization.catalog.editor.openSource)}" aria-label="${escapeAttribute(localization.catalog.editor.openSource)}" ${selected && model.selectedProjectFileAvailable ? "" : "disabled"}>${icon("locate", 14)}</button>`,
    commands: [
      { id: "view", label: copy.showPushedFilesAs(nextView), icon: "eye", pressed: state.pushFileView === "tree", active: state.pushFileView === "tree" },
      { id: "expand", label: copy.expandPushedFolders, icon: "expand", disabled: state.pushFileView === "flat" },
      { id: "collapse", label: copy.collapsePushedFolders, icon: "collapse", disabled: state.pushFileView === "flat" },
    ],
  });
}

function renderPushFileTreeNode(node: CommitFileTreeNode, depth: number, model: RemotePushDialogViewModel): string {
  const { state } = model;
  if (node.kind === "directory") {
    const chain = compactDirectoryChain(node);
    const localization = model.localization ?? DEFAULT_LOCALIZATION;
    const expanded = !state.pushCollapsedFileDirectories.has(chain.terminal.path);
    const count = localization.catalog.history.fileCount(chain.fileCount);
    return `<details class="push-file-directory" data-push-directory="${escapeAttribute(chain.terminal.path)}" ${expanded ? "open" : ""}><summary style="--tree-depth:${depth}" title="${escapeAttribute(chain.terminal.path)}"><span class="tree-chevron">${icon("chevron", 12)}</span>${icon("folder", 15)}<span>${escapeHtml(chain.label)}</span><small class="compact-file-tree-count">${escapeHtml(count)}</small></summary><div role="group">${expanded ? chain.terminal.children.map((child) => renderPushFileTreeNode(child, depth + 1, model)).join("") : ""}</div></details>`;
  }
  const file = node.file!;
  return pushFileRow(file, file.path === state.pushSelectedFile, depth, model.localization ?? DEFAULT_LOCALIZATION);
}

function pushFileRow(file: CommitFileChange, selected: boolean, depth: number | null, localization: Localization): string {
  return `<button class="push-file-row file-status-${file.status} ${selected ? "selected" : ""}" type="button" role="treeitem" ${depth === null ? "" : `style="--tree-depth:${depth}"`} data-push-file="${escapeAttribute(file.path)}" aria-selected="${selected}" title="${escapeAttribute(file.path)}"><span class="change-status status-${file.status}" title="${escapeAttribute(localization.catalog.changes.changeLabels[file.status])}">${changeCode(file.status)}</span><span class="commit-file-glyph">${fileTypeIcon(file.path)}</span><span>${escapeHtml(basename(file.path))}</span>${depth === null ? `<small>${escapeHtml(dirname(file.path))}</small>` : ""}</button>`;
}

function renderRemoteAuthenticationDialog(model: RemotePushDialogViewModel): string {
  const authentication = model.authentication;
  const entry = authentication?.dialog;
  if (!entry || model.state.dialog !== "push") return "";
  const localization = model.localization ?? DEFAULT_LOCALIZATION;
  const copy = localization.catalog.remote;
  const { status } = entry;
  const host = status.host ?? status.remote;
  const busy = authentication.checking || authentication.saving !== null;
  const error = authentication.error
    ? renderRemoteError(authentication.error, localization, "remote-authentication-error")
    : "";
  const helperWarning = !status.credentialHelperConfigured
    ? `<div class="remote-dialog-warning" role="status">${escapeHtml(copy.credentialHelperMissing)}</div>`
    : "";
  const httpWarning = status.transport === "http"
    ? `<div class="remote-dialog-warning" role="status">${escapeHtml(copy.httpCredentialWarning)}</div>${helperWarning}`
    : "";
  const https = status.transport === "https"
    ? `<form id="remote-https-auth-form" class="remote-authentication-method">
        <div><h3>${escapeHtml(copy.httpsCredentialTitle)}</h3><p>${escapeHtml(copy.passwordUnsupported)}</p></div>
        ${helperWarning}
        <label><span>${escapeHtml(copy.username)}</span><input id="remote-auth-username" type="text" autocomplete="username" placeholder="${escapeAttribute(copy.usernamePlaceholder)}" ${busy ? "disabled" : ""}/></label>
        <label><span>${escapeHtml(copy.personalAccessToken)}</span><input id="remote-auth-token" type="password" autocomplete="off" spellcheck="false" placeholder="${escapeAttribute(copy.tokenPlaceholder)}" ${busy ? "disabled" : ""}/></label>
        <p class="remote-authentication-notice">${escapeHtml(copy.credentialStorageNotice)}</p>
        <button class="primary-button" type="submit" ${busy ? "disabled" : ""}>${escapeHtml(authentication.saving === "https" ? copy.savingCredential : copy.saveCredentialAndPush)}</button>
      </form>`
    : "";
  const sshUrl = status.suggestedSshUrl ?? "";
  const sshWarning = status.transport === "ssh" && !status.credentialAvailable
    ? `<div class="remote-dialog-warning" role="status">${escapeHtml(copy.sshIdentityMissing)}</div>`
    : "";
  const ssh = `<form id="remote-ssh-auth-form" class="remote-authentication-method">
      <div><h3>${escapeHtml(copy.sshCredentialTitle)}</h3><p>${escapeHtml(copy.sshCredentialDescription)}</p></div>
      ${sshWarning}
      <label><span>${escapeHtml(copy.sshUrl)}</span><input id="remote-auth-ssh-url" type="text" autocomplete="off" spellcheck="false" value="${escapeAttribute(sshUrl)}" placeholder="${escapeAttribute(copy.sshUrlPlaceholder)}" ${busy ? "disabled" : ""}/></label>
      <button class="secondary-button" type="submit" ${busy ? "disabled" : ""}>${escapeHtml(authentication.saving === "ssh" ? copy.configuringSsh : copy.configureSshAndPush)}</button>
    </form>`;
  return `<div class="remote-authentication-backdrop" role="presentation"><section class="dialog remote-authentication-dialog" role="dialog" aria-modal="true" aria-labelledby="remote-authentication-title" aria-describedby="remote-authentication-description">
    <div class="dialog-heading"><div><h2 id="remote-authentication-title">${escapeHtml(copy.authenticationTitle(host))}</h2></div><button class="icon-button" id="remote-authentication-close" type="button" aria-label="${escapeAttribute(localization.catalog.common.cancel)}" title="${escapeAttribute(localization.catalog.common.cancel)}" ${busy ? "disabled" : ""}>${icon("close", 18)}</button></div>
    <p id="remote-authentication-description">${escapeHtml(copy.authenticationDescription(status.remote))}</p>
    ${error}${httpWarning}<div class="remote-authentication-methods">${https}${ssh}</div>
    <div class="dialog-actions"><button class="secondary-button" id="remote-authentication-recheck" type="button" ${busy ? "disabled" : ""}>${escapeHtml(authentication.checking ? copy.checkingAuthentication : copy.recheckAuthentication)}</button><button class="secondary-button" id="remote-authentication-cancel" type="button" ${busy ? "disabled" : ""}>${escapeHtml(localization.catalog.common.cancel)}</button></div>
  </section></div>`;
}

function renderPushDiffDialog(model: RemotePushDialogViewModel): string {
  const { state, preferences } = model;
  const localization = model.localization ?? DEFAULT_LOCALIZATION;
  const copy = localization.catalog.remote;
  const editor = localization.catalog.editor;
  const diff = state.pushDiff;
  if (!diff) return "";
  const paths = state.pushPreview
    ? pushReviewFiles(state.pushPreview, state).map((file) => file.path)
    : [];
  const index = paths.indexOf(diff.file.path);
  const hasPrevious = index > 0;
  const hasNext = index >= 0 && index < paths.length - 1;
  const image = isImagePreviewPath(diff.file.path);
  const sideLabels = pushDiffSideLabels(state, editor);
  const body = diff.loading
    ? loadingBlock(copy.loadingPushedDiff)
    : diff.error
      ? renderRemoteError(diff.error, localization, "remote-dialog-empty error")
      : diff.image
        ? `<section class="image-diff-surface" aria-label="${escapeAttribute(editor.imageDiff)}">${diff.image.before ? imagePreviewCard(diff.image.before, sideLabels.before, localization) : emptyImageSide(sideLabels.before, editor.fileDidNotExist)}${diff.image.after ? imagePreviewCard(diff.image.after, sideLabels.after, localization) : emptyImageSide(sideLabels.after, editor.fileRemoved)}</section>`
        : '<div class="push-diff-editor-host" id="push-diff-editor-host"></div>';
  const toolbar = renderDiffReviewToolbar({
    namespace: "push",
    capabilities: READ_ONLY_DIFF_CAPABILITIES,
    ready: Boolean(diff.patch),
    image,
    layout: preferences.diffLayout,
    showWhitespace: preferences.showWhitespace,
    expandedUnchanged: diff.expandedUnchanged,
    previousFileAvailable: hasPrevious,
    nextFileAvailable: hasNext,
    sourceAvailable: model.selectedProjectFileAvailable,
    className: "push-diff-toolbar",
    copy: {
      toolbar: copy.pushedDiffToolbar,
      navigation: editor.diffNavigation,
      previousBlock: editor.previousChange,
      nextBlock: editor.nextChange,
      previousFile: copy.previousPushedFile,
      nextFile: copy.nextPushedFile,
      openSource: editor.openSource,
      collapseUnchanged: editor.collapseUnchanged,
      expandUnchanged: editor.expandUnchanged,
      presentation: editor.diffPresentation,
      unified: editor.unified,
      unifiedTitle: editor.unifiedTitle,
      split: editor.sideBySide,
      splitTitle: editor.sideBySideTitle,
      whitespace: editor.whitespace,
      whitespaceTitle: editor.whitespaceTitle,
    },
  });
  return `<div class="push-diff-backdrop" id="push-diff-backdrop" role="presentation"><section class="dialog push-diff-dialog" role="dialog" aria-modal="true" aria-labelledby="push-diff-title"><div class="dialog-heading push-diff-heading"><div><h2 id="push-diff-title">${escapeHtml(basename(diff.file.path))}</h2><small>${escapeHtml(diff.file.path)}${diff.oid ? ` · ${escapeHtml(diff.oid.slice(0, 8))}` : ""}</small></div><button class="icon-button" id="push-diff-close" type="button" aria-label="${escapeAttribute(copy.closePushedDiff)}" title="${escapeAttribute(localization.catalog.common.close)}">${icon("close", 18)}</button></div>${toolbar}<div class="push-diff-body ${image ? "image-surface" : "diff-surface"}" id="push-diff-body">${body}</div></section></div>`;
}

export function pushDiffSideLabels(
  state: RemotePushState,
  copy: EditorCopy,
): DiffSideLabels {
  const oid = state.pushDiff?.oid;
  if (!oid) return identifyDiffSides(copy.before, copy.after);
  const commit = state.pushPreview?.commits?.find((candidate) =>
    candidate.repositoryId === state.pushDiff?.repositoryId && candidate.oid === oid
  );
  const parentOid = state.pushDiff?.parentOid ?? commit?.parents[0] ?? null;
  return identifyDiffSides(
    copy.before,
    copy.after,
    parentOid ? parentOid.slice(0, 8) : copy.emptyTree,
    oid.slice(0, 8),
  );
}

function imagePreviewCard(image: ImagePreview, label: string, localization: Localization): string {
  return `<figure class="image-preview-card"><figcaption><strong>${escapeHtml(label)}</strong><span>${escapeHtml(image.mediaType)} · ${formatBytes(image.byteLength, localization)}${image.width && image.height ? ` · ${localization.number.format(image.width)}×${localization.number.format(image.height)}` : ""}</span></figcaption><div class="image-preview-stage"><img src="${escapeAttribute(image.dataUrl)}" alt="${escapeAttribute(localization.catalog.remote.imagePreviewAlt(label))}" /></div></figure>`;
}

function renderRemoteError(
  message: string | OperationErrorPresentation,
  localization: Localization,
  className = "remote-dialog-error",
): string {
  const presentation = typeof message === "string"
    ? {
        summary: localization.catalog.remote.unexpectedError,
        detail: localization.catalog.errors.translate(message),
      }
    : message;
  const detail = presentation.detail && presentation.detail !== presentation.summary
    ? `<span class="remote-dialog-error-detail">${escapeHtml(presentation.detail)}</span>`
    : "";
  const guidance = presentation.guidance
    ? `<span class="remote-dialog-error-guidance">${escapeHtml(presentation.guidance)}</span>`
    : "";
  const recovery = presentation.recovery
    ? `<div class="remote-dialog-error-actions"><button class="secondary-button" type="button" data-remote-error-action="${escapeAttribute(presentation.recovery.kind)}">${escapeHtml(presentation.recovery.label)}</button></div>`
    : "";
  return `<div class="${className}" role="alert"><strong>${escapeHtml(presentation.summary)}</strong>${detail}${guidance}${recovery}</div>`;
}

function emptyImageSide(label: string, message: string): string {
  return `<figure class="image-preview-card empty"><figcaption><strong>${escapeHtml(label)}</strong></figcaption><div class="image-preview-stage"><span>${escapeHtml(message)}</span></div></figure>`;
}

function loadingBlock(label: string): string {
  return `<div class="loading-block"><span class="spinner"></span><span>${escapeHtml(label)}</span></div>`;
}

function changeCode(kind: ChangeKind): string {
  const codes: Record<ChangeKind, string> = {
    unmodified: "·",
    added: "A",
    modified: "M",
    deleted: "D",
    renamed: "R",
    copied: "C",
    typeChanged: "T",
    unmerged: "U",
    untracked: "?",
    ignored: "!",
    unknown: "·",
  };
  return codes[kind];
}

function basename(path: string): string {
  return path.split("/").filter(Boolean).at(-1) ?? path;
}

function dirname(path: string): string {
  const parts = path.split("/").filter(Boolean);
  parts.pop();
  return parts.join("/");
}

function formatBytes(bytes: number, localization: Localization): string {
  if (bytes < 1024) return `${localization.number.format(bytes)} B`;
  if (bytes < 1024 * 1024) return `${localization.number.format(bytes / 1024)} KB`;
  return `${localization.number.format(bytes / (1024 * 1024))} MB`;
}

function compactCount(count: number): string {
  return count > 99 ? "99+" : String(count);
}

function query<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Missing required remote UI element: ${selector}`);
  return element;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character] ?? character);
}

function escapeAttribute(value: string): string {
  return escapeHtml(value);
}
