import { activeLanguageCatalogRegistrations } from "../application/language-services/catalog-registrations.ts";
import {
  LanguageCatalogIndex,
  type CatalogSelection,
  type CatalogSelectionContext,
} from "../application/language-services/catalog-selection.ts";
import {
  ManagedInstallationFacts,
  type InstallationFacts,
} from "../application/language-services/installation-facts.ts";
import { recommendManagedInstallation } from "../application/language-services/installation-recommendation.ts";
import {
  managedLanguageRecommendationIdentityKey,
  type ManagedLanguageRecommendationIdentity,
  type ManagedLanguageRecommendationPreferences,
} from "../application/language-services/recommendation-preferences.ts";
import { resolvePluginMessage } from "../application/plugins/index.ts";
import type { PluginManagementSnapshot } from "../application/plugins/plugin-types.ts";
import type { EditorDocument } from "../editor-document.ts";
import type { ProjectFilesState } from "../features/files-editor/project-files-controller.ts";
import type { ManagedLanguageStatusCopy } from "../localization/language-service-copy.ts";
import type { ManagedLanguageEnvironment } from "../protocol/managed-language-environment.ts";
import type {
  ManagedLanguageInstallCompletion,
  ManagedLanguageInstallReview,
  ManagedLanguageInstallStarted,
  ManagedLanguageRecipeCatalog,
  ManagedLanguageRecipeSummary,
} from "../protocol/managed-language-management.ts";
import {
  managedLanguageStatusPresentation,
  renderManagedLanguageStatus,
  type ManagedLanguageStatusPresentation,
} from "../features/language-services/managed-language-status-view.ts";

export type ManagedLanguageStatusContext = Omit<CatalogSelectionContext, "activePluginIds" | "platform" | "preferredProvider">;

export interface ManagedLanguageStatusProjection {
  readonly selection: CatalogSelection;
  readonly presentation: ManagedLanguageStatusPresentation;
  readonly pluginId: string | null;
  readonly serverLabel: string;
  readonly recipe: ManagedLanguageRecipeSummary | null;
  readonly operationId: string | null;
}

export interface ManagedLanguageEnvironmentBridge {
  read(): Promise<ManagedLanguageEnvironment>;
  list(pluginId: string): Promise<ManagedLanguageRecipeCatalog>;
  prepare(pluginId: string, serverId: string, recipeDigest: string): Promise<ManagedLanguageInstallReview>;
  confirm(pluginId: string, reviewId: string): Promise<ManagedLanguageInstallStarted>;
  cancelReview(pluginId: string, reviewId: string): Promise<void>;
  cancel(pluginId: string, operationId: string): Promise<void>;
  subscribe(listener: (event: ManagedLanguageInstallCompletion) => void): Promise<() => void>;
}

export interface ManagedLanguageStatusPorts {
  readonly workspaceRoot: () => string | null;
  readonly context: () => ManagedLanguageStatusContext;
  readonly locale: () => string;
  readonly copy: () => ManagedLanguageStatusCopy;
  readonly preferences: ManagedLanguageRecommendationPreferences;
  readonly reviewInstall: (review: ManagedLanguageInstallReview, serverLabel: string) => Promise<boolean>;
  readonly notify: (kind: "info" | "success" | "warning", message: string) => void;
  readonly openManagement: (pluginId: string | null) => void;
  readonly restoreEditorFocus: () => void;
  readonly reportError: (error: unknown) => void;
}

export interface ManagedLanguageManagementHost {
  readonly pluginManagementSnapshot: PluginManagementSnapshot;
  subscribePluginManagement(listener: (snapshot: PluginManagementSnapshot) => void): () => void;
}

export function managedLanguageStatusContext(
  workspaceRoot: string | null,
  document: EditorDocument,
  files: ProjectFilesState,
): ManagedLanguageStatusContext {
  const catalogCurrent = workspaceRoot !== null && files.root === workspaceRoot;
  return {
    source: workspaceRoot && document.kind === "project-file" && document.repositoryRoot === workspaceRoot
      ? { workspacePath: document.workspacePath, kind: document.readOnly === true ? "read-only-source" : "editable-source" }
      : null,
    hasWorkspace: workspaceRoot !== null,
    rootMarkers: new Set(catalogCurrent ? files.files.map(file => file.workspacePath).filter(path => !path.includes("/")) : []),
    rootMarkersComplete: catalogCurrent && !files.loading && files.error === null && !files.truncated,
  };
}

export function projectManagedLanguageStatus(
  management: PluginManagementSnapshot,
  index: LanguageCatalogIndex,
  context: ManagedLanguageStatusContext,
  environment: ManagedLanguageEnvironment,
  facts: InstallationFacts,
  locale: string,
  copy: ManagedLanguageStatusCopy,
  recipes: ManagedLanguageRecipeCatalog | null = null,
): ManagedLanguageStatusProjection {
  const activePluginIds = new Set(management.entries
    .filter(entry => entry.enabled && entry.active)
    .map(entry => entry.id));
  const selection = index.select({
    ...context,
    activePluginIds,
    platform: environment.platform,
    preferredProvider: null,
  });
  const recipe = matchingRecipe(selection, environment.target, recipes);
  const recommendation = recommendManagedInstallation(selection, facts, environment.target,
    selection.kind === "selected" && recipe ? {
      providerKey: selection.provider.key,
      target: recipe.reference.target,
      available: true,
    } : null);
  const labels = selectionLabels(selection, management, locale);
  return Object.freeze({
    selection,
    presentation: managedLanguageStatusPresentation(selection, recommendation, labels, copy),
    pluginId: labels.pluginId,
    serverLabel: labels.server,
    recipe,
    operationId: recommendation.kind === "installing" || recommendation.kind === "removing"
      ? recommendation.operation.id
      : null,
  });
}

interface ActiveInstallCandidate {
  readonly key: string;
  readonly pluginId: string;
  readonly serverId: string;
  readonly serverLabel: string;
  readonly recipe: ManagedLanguageRecipeSummary;
}

interface OperationLabel {
  readonly pluginId: string;
  readonly serverLabel: string;
}

/** Binds admitted catalog metadata and native installation facts to the shared footer host. */
export class ManagedLanguageStatusRuntime {
  private management: PluginManagementSnapshot = Object.freeze({ schemaVersion: 1, entries: Object.freeze([]) });
  private index = new LanguageCatalogIndex([]);
  private readonly facts = new ManagedInstallationFacts();
  private environment: ManagedLanguageEnvironment | null = null;
  private recipeCatalog: ManagedLanguageRecipeCatalog | null = null;
  private recipeCatalogKey: string | null = null;
  private recipeLoadingKey: string | null = null;
  private recipeRequest = 0;
  private disposed = false;
  private boundHost: HTMLElement | null = null;
  private activePluginId: string | null = null;
  private activeServerLabel = "Language service";
  private activeOperationId: string | null = null;
  private activeInstallCandidate: ActiveInstallCandidate | null = null;
  private activeRecommendation: ManagedLanguageRecommendationIdentity | null = null;
  private actionPending = false;
  private actionSequence = 0;
  private subscriptionSequence = 0;
  private readonly operationLabels = new Map<string, OperationLabel>();
  private readonly earlyCompletions = new Map<string, ManagedLanguageInstallCompletion>();
  private readonly transientDismissals = new Set<string>();
  private releaseManagement = (): void => undefined;
  private releasePreferences = (): void => undefined;
  private releaseInstallations = (): void => undefined;
  private readonly root: HTMLElement;
  private readonly bridge: ManagedLanguageEnvironmentBridge;
  private readonly ports: ManagedLanguageStatusPorts;

  constructor(
    root: HTMLElement,
    bridge: ManagedLanguageEnvironmentBridge,
    ports: ManagedLanguageStatusPorts,
  ) {
    this.root = root;
    this.bridge = bridge;
    this.ports = ports;
    this.releasePreferences = ports.preferences.subscribe(() => this.refresh());
    void this.connectInstallations();
    void this.reloadEnvironment();
  }

  connectManagement(host: ManagedLanguageManagementHost): this {
    this.releaseManagement();
    this.updateManagement(host.pluginManagementSnapshot);
    this.releaseManagement = host.subscribePluginManagement(snapshot => this.updateManagement(snapshot));
    return this;
  }

  updateManagement(snapshot: PluginManagementSnapshot): void {
    if (this.disposed) return;
    this.management = snapshot;
    this.index = new LanguageCatalogIndex(activeLanguageCatalogRegistrations(snapshot));
    this.recipeRequest += 1;
    this.recipeCatalog = null;
    this.recipeCatalogKey = null;
    this.recipeLoadingKey = null;
    this.refresh();
  }

  refresh(): void {
    if (this.disposed) return;
    const host = this.root.querySelector<HTMLElement>("#managed-language-status-host");
    if (!host) return;
    this.bind(host);
    if (!this.environment) {
      host.innerHTML = "";
      this.activePluginId = null;
      this.activeOperationId = null;
      this.activeInstallCandidate = null;
      this.activeRecommendation = null;
      return;
    }
    const projection = projectManagedLanguageStatus(
      this.management,
      this.index,
      this.ports.context(),
      this.environment,
      this.facts.read(),
      this.ports.locale(),
      this.ports.copy(),
      this.recipeCatalog,
    );
    this.activePluginId = projection.pluginId;
    this.activeServerLabel = projection.serverLabel;
    this.activeOperationId = projection.operationId;
    this.activeInstallCandidate = installCandidate(
      this.ports.workspaceRoot(), projection.selection, projection.serverLabel, projection.recipe,
    );
    this.activeRecommendation = managedLanguageRecommendationIdentity(
      this.ports.workspaceRoot(),
      projection.selection,
      projection.pluginId,
    );
    const identity = this.activeRecommendation;
    if (identity && (this.ports.preferences.isSuppressed(identity) ||
      this.transientDismissals.has(managedLanguageRecommendationIdentityKey(identity)))) {
      host.innerHTML = "";
      this.ensureRecipeCatalog(projection.selection);
      return;
    }
    host.innerHTML = renderManagedLanguageStatus(projection.presentation, this.ports.copy());
    if (this.actionPending) {
      for (const button of host.querySelectorAll<HTMLButtonElement>("[data-managed-language-action]")) {
        button.disabled = true;
      }
    }
    this.ensureRecipeCatalog(projection.selection);
  }

  dispose(): void {
    this.disposed = true;
    this.releaseManagement();
    this.releaseManagement = (): void => undefined;
    this.releasePreferences();
    this.releasePreferences = (): void => undefined;
    this.subscriptionSequence += 1;
    this.releaseInstallations();
    this.releaseInstallations = (): void => undefined;
    this.recipeRequest += 1;
    this.actionSequence += 1;
    this.facts.reset();
    this.environment = null;
    this.recipeCatalog = null;
    this.boundHost?.replaceChildren();
    this.boundHost = null;
    this.activeRecommendation = null;
    this.activeInstallCandidate = null;
    this.operationLabels.clear();
    this.earlyCompletions.clear();
  }

  private async reloadEnvironment(): Promise<void> {
    const request = this.facts.begin();
    this.refresh();
    try {
      const environment = await this.bridge.read();
      if (this.disposed) return;
      if (this.facts.accept(request, environment.installation)) this.environment = environment;
      else this.environment = null;
    } catch (error) {
      if (this.disposed) return;
      this.facts.fail(request);
      this.environment = null;
      this.ports.reportError(error);
    }
    this.refresh();
  }

  private bind(host: HTMLElement): void {
    if (this.boundHost === host) return;
    this.boundHost = host;
    host.addEventListener("click", (event) => {
      const target = event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>("[data-managed-language-action]")
        : null;
      if (!target || !host.contains(target)) return;
      const action = target.dataset.managedLanguageAction;
      if (this.actionPending) return;
      const identity = this.activeRecommendation;
      if (action === "dismiss" && identity) {
        const key = managedLanguageRecommendationIdentityKey(identity);
        this.transientDismissals.delete(key);
        this.transientDismissals.add(key);
        while (this.transientDismissals.size > 128) {
          const oldest = this.transientDismissals.values().next().value as string | undefined;
          if (oldest === undefined) break;
          this.transientDismissals.delete(oldest);
        }
        this.refresh();
        queueMicrotask(this.ports.restoreEditorFocus);
        return;
      }
      if (action === "suppress" && identity) {
        this.ports.preferences.suppress(identity);
        this.refresh();
        queueMicrotask(this.ports.restoreEditorFocus);
        return;
      }
      if (action === "install") {
        void this.install();
        return;
      }
      if (action === "cancel") {
        void this.cancelActiveOperation();
        return;
      }
      this.ports.openManagement(this.activePluginId);
    });
  }

  private ensureRecipeCatalog(selection: CatalogSelection): void {
    if (this.disposed || !this.environment || selection.kind !== "selected") return;
    const entry = this.management.entries.find(candidate =>
      candidate.id === selection.provider.pluginId && candidate.enabled && candidate.active);
    if (!entry) return;
    const key = `${entry.id}\u0000${entry.version}\u0000${this.environment.target}`;
    if (this.recipeCatalogKey === key || this.recipeLoadingKey === key) return;
    this.recipeLoadingKey = key;
    const request = ++this.recipeRequest;
    void this.bridge.list(entry.id).then((catalog) => {
      if (this.disposed || request !== this.recipeRequest) return;
      if (!this.environment || catalog.target !== this.environment.target) {
        throw new Error("Managed language recipe target changed during lookup");
      }
      this.recipeCatalog = catalog;
      this.recipeCatalogKey = key;
    }).catch((error) => {
      if (this.disposed || request !== this.recipeRequest) return;
      this.recipeCatalog = Object.freeze({
        protocolVersion: 1,
        target: this.environment?.target ?? "unavailable",
        recipes: Object.freeze([]),
      });
      this.recipeCatalogKey = key;
      this.ports.reportError(error);
    }).finally(() => {
      if (request !== this.recipeRequest) return;
      this.recipeLoadingKey = null;
      this.refresh();
    });
  }

  private async install(): Promise<void> {
    const candidate = this.activeInstallCandidate;
    if (!candidate || this.actionPending) return;
    const sequence = ++this.actionSequence;
    this.actionPending = true;
    this.refresh();
    let review: ManagedLanguageInstallReview | null = null;
    try {
      review = await this.bridge.prepare(
        candidate.pluginId,
        candidate.serverId,
        candidate.recipe.reference.recipeDigest,
      );
      if (!this.candidateIsCurrent(candidate, sequence)) {
        await this.bridge.cancelReview(candidate.pluginId, review.reviewId);
        review = null;
        return;
      }
      const confirmed = await this.ports.reviewInstall(review, candidate.serverLabel);
      if (!confirmed || !this.candidateIsCurrent(candidate, sequence)) {
        await this.bridge.cancelReview(candidate.pluginId, review.reviewId);
        review = null;
        return;
      }
      const started = await this.bridge.confirm(candidate.pluginId, review.reviewId);
      review = null;
      this.operationLabels.set(started.operationId, {
        pluginId: candidate.pluginId,
        serverLabel: candidate.serverLabel,
      });
      const early = this.earlyCompletions.get(started.operationId);
      if (early) {
        this.earlyCompletions.delete(started.operationId);
        this.announceCompletion(early);
      }
      await this.reloadEnvironment();
    } catch (error) {
      if (review) {
        try { await this.bridge.cancelReview(candidate.pluginId, review.reviewId); } catch (cleanupError) {
          this.ports.reportError(cleanupError);
        }
      }
      if (!this.disposed && sequence === this.actionSequence) {
        this.ports.reportError(error);
        this.ports.notify("warning", this.ports.copy().installFailed(candidate.serverLabel));
      }
    } finally {
      if (!this.disposed && sequence === this.actionSequence) {
        this.actionPending = false;
        this.refresh();
        queueMicrotask(this.ports.restoreEditorFocus);
      }
    }
  }

  private async cancelActiveOperation(): Promise<void> {
    const pluginId = this.activePluginId;
    const operationId = this.activeOperationId;
    const serverLabel = this.activeServerLabel;
    if (!pluginId || !operationId || this.actionPending) return;
    const sequence = ++this.actionSequence;
    this.actionPending = true;
    this.operationLabels.set(operationId, { pluginId, serverLabel });
    this.refresh();
    try {
      await this.bridge.cancel(pluginId, operationId);
      await this.reloadEnvironment();
    } catch (error) {
      this.operationLabels.delete(operationId);
      this.ports.reportError(error);
      this.ports.notify("warning", this.ports.copy().installFailed(serverLabel));
    } finally {
      if (!this.disposed && sequence === this.actionSequence) {
        this.actionPending = false;
        this.refresh();
        queueMicrotask(this.ports.restoreEditorFocus);
      }
    }
  }

  private candidateIsCurrent(candidate: ActiveInstallCandidate, sequence: number): boolean {
    return !this.disposed && sequence === this.actionSequence
      && this.activeInstallCandidate?.key === candidate.key;
  }

  private async connectInstallations(): Promise<void> {
    const sequence = ++this.subscriptionSequence;
    try {
      const release = await this.bridge.subscribe((event) => this.handleCompletion(event));
      if (this.disposed || sequence !== this.subscriptionSequence) release();
      else this.releaseInstallations = release;
    } catch (error) {
      if (!this.disposed && sequence === this.subscriptionSequence) this.ports.reportError(error);
    }
  }

  private handleCompletion(completion: ManagedLanguageInstallCompletion): void {
    if (this.disposed) return;
    if (completion.installation && this.environment) {
      const current = this.environment.installation;
      const incoming = completion.installation;
      if (incoming.epoch === current.epoch && incoming.revision >= current.revision
        && incoming.indexRevision >= current.indexRevision) {
        const request = this.facts.begin();
        if (this.facts.accept(request, incoming)) {
          this.environment = Object.freeze({ ...this.environment, installation: incoming });
        }
      } else if (incoming.epoch !== current.epoch) {
        void this.reloadEnvironment();
      }
    } else {
      void this.reloadEnvironment();
    }
    if (this.operationLabels.has(completion.operationId)) this.announceCompletion(completion);
    else {
      this.earlyCompletions.set(completion.operationId, completion);
      while (this.earlyCompletions.size > 32) {
        const oldest = this.earlyCompletions.keys().next().value as string | undefined;
        if (oldest === undefined) break;
        this.earlyCompletions.delete(oldest);
      }
    }
    this.refresh();
  }

  private announceCompletion(completion: ManagedLanguageInstallCompletion): void {
    const owner = this.operationLabels.get(completion.operationId);
    if (!owner) return;
    this.operationLabels.delete(completion.operationId);
    const copy = this.ports.copy();
    if (completion.outcome === "completed") {
      this.ports.notify("success", copy.installCompleted(owner.serverLabel));
    } else if (completion.outcome === "cancelled") {
      this.ports.notify("info", copy.installCancelled(owner.serverLabel));
    } else {
      this.ports.notify("warning", copy.installFailed(owner.serverLabel));
    }
  }
}

export function managedLanguageRecommendationIdentity(
  workspaceRoot: string | null,
  selection: CatalogSelection,
  pluginId: string | null,
): ManagedLanguageRecommendationIdentity | null {
  if (workspaceRoot === null || pluginId === null || !("languageId" in selection)) return null;
  return Object.freeze({
    workspaceRoot,
    pluginId: selection.kind === "selected" ? selection.provider.pluginId : pluginId,
    languageId: selection.languageId,
    providerKey: selection.kind === "selected" ? selection.provider.key : null,
  });
}

function selectionLabels(
  selection: CatalogSelection,
  management: PluginManagementSnapshot,
  locale: string,
): { readonly language: string; readonly server: string; readonly pluginId: string | null } {
  const languageIds = selection.kind === "language-conflict"
    ? selection.languageIds
    : "languageId" in selection ? [selection.languageId] : [];
  const selectedPluginId = selection.kind === "selected" ? selection.provider.pluginId : null;
  const languageOwners = languageIds.map(languageId => management.entries.find(entry =>
    entry.enabled && entry.active && entry.languageServerCatalog?.languages.some(language => language.id === languageId)));
  const language = languageIds.map((languageId, index) => {
    const entry = languageOwners[index];
    const descriptor = entry?.languageServerCatalog?.languages.find(candidate => candidate.id === languageId);
    return entry && descriptor
      ? resolvePluginMessage(entry.localization, locale, descriptor.labelKey)
      : languageId;
  }).join(" / ") || "Language";
  if (selection.kind !== "selected") {
    return { language, server: language, pluginId: selectedPluginId ?? languageOwners.find(Boolean)?.id ?? null };
  }
  const entry = management.entries.find(candidate => candidate.id === selection.provider.pluginId);
  const server = entry
    ? resolvePluginMessage(entry.localization, locale, selection.provider.server.labelKey)
    : selection.provider.server.id;
  return { language, server, pluginId: selection.provider.pluginId };
}

function matchingRecipe(
  selection: CatalogSelection,
  target: string,
  catalog: ManagedLanguageRecipeCatalog | null,
): ManagedLanguageRecipeSummary | null {
  if (selection.kind !== "selected" || !catalog || catalog.target !== target) return null;
  return catalog.recipes.find(recipe =>
    recipe.reference.target === target
      && recipe.reference.server.pluginId === selection.provider.pluginId
      && recipe.reference.server.serverId === selection.provider.server.id) ?? null;
}

function installCandidate(
  workspaceRoot: string | null,
  selection: CatalogSelection,
  serverLabel: string,
  recipe: ManagedLanguageRecipeSummary | null,
): ActiveInstallCandidate | null {
  if (!workspaceRoot || selection.kind !== "selected" || !recipe) return null;
  const pluginId = selection.provider.pluginId;
  const serverId = selection.provider.server.id;
  return Object.freeze({
    key: `${workspaceRoot}\u0000${pluginId}\u0000${serverId}\u0000${recipe.reference.recipeDigest}`,
    pluginId,
    serverId,
    serverLabel,
    recipe,
  });
}
