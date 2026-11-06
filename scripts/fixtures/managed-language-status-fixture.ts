import "../../src/styles.css";
import "../../src/features/language-services/managed-language-status.css";
import { ManagedLanguageRecommendationPreferences } from
  "../../src/application/language-services/recommendation-preferences.ts";
import { ManagedLanguageStatusRuntime } from
  "../../src/composition/managed-language-status-runtime.ts";
import { managedLanguageInstallConfirmation } from
  "../../src/composition/managed-language-install-confirmation.ts";
import { EN_US_LANGUAGE_SERVICE_COPY } from
  "../../src/localization/language-service-copy.ts";
import { ApplicationConfirmationDialog } from
  "../../src/shared/application-confirmation-dialog.ts";

const unconfiguredCatalog = {
  schemaVersion: 1 as const,
  languages: [{ id: "rust", labelKey: "language.rust", extensions: [".rs"], fileNames: [] }],
  servers: [],
};
const configuredCatalog = {
  ...unconfiguredCatalog,
  servers: [{
    id: "rust-analyzer",
    labelKey: "server.rust",
    languageIds: ["rust"],
    upstream: { repository: "https://github.com/rust-lang/rust-analyzer", affiliation: "language-official" as const },
    platforms: ["macos-arm64"],
    rootMarkers: ["Cargo.toml"],
    requireRootMarker: true,
  }],
};
const baseEntry = {
  id: "dev.asterlyn.lsp",
  version: "0.3.19",
  origin: "installed" as const,
  nameKey: "name",
  descriptionKey: "description",
  localization: {
    defaultLocale: "en-US",
    locales: { "en-US": { name: "Language services", description: "Language services", "language.rust": "Rust", "server.rust": "rust-analyzer" } },
  },
  enabled: true,
  matched: true,
  active: true,
  settingDescriptors: [],
  settings: {},
  diagnostics: [],
};
let configured = false;
let entry = { ...baseEntry, languageServerCatalog: unconfiguredCatalog };
let management = { schemaVersion: 1 as const, entries: [entry] };
let managementListener = (_snapshot: typeof management): void => undefined;
let workspaceRoot = "/repo";
let source: { workspacePath: string; kind: "editable-source" | "read-only-source" } | null = {
  workspacePath: "src/main.rs",
  kind: "editable-source",
};
const opened: Array<string | null> = [];
if (sessionStorage.getItem("managed-language-status-fixture.initialized") !== "true") {
  localStorage.removeItem("asterlyn.managedLanguageRecommendations.v1");
  sessionStorage.setItem("managed-language-status-fixture.initialized", "true");
}
const preferences = new ManagedLanguageRecommendationPreferences(localStorage, window);
const confirmation = new ApplicationConfirmationDialog(document.body);
const editor = document.querySelector<HTMLInputElement>("#editor")!;
const digest = (character: string): string => `sha256:${character.repeat(64)}`;
const server = { pluginId: entry.id, serverId: "rust-analyzer" };
const recipe = {
  reference: { server, target: "aarch64-apple-darwin", recipeDigest: digest("a") },
  version: "2026.11.6",
  archiveDigest: digest("b"),
  contentDigest: digest("c"),
  downloadBytes: 1024,
  expandedBytes: 4096,
  source: "https://github.com/rust-lang/rust-analyzer/releases/download/2026-11-06/rust-analyzer.gz",
  license: {
    expression: "MIT OR Apache-2.0",
    noticeUrl: "https://github.com/rust-lang/rust-analyzer/blob/2026-11-06/LICENSE-MIT",
    noticeDigest: digest("d"),
  },
};
let installation = {
  protocolVersion: 1 as const,
  epoch: "fixture-host",
  revision: 0,
  indexRevision: 0,
  artifacts: [],
  selections: [],
  operations: [] as Array<{
    id: string; server: typeof server; artifactId: string; kind: "install"; phase: "acquiring" | "cancelled";
    completedBytes: number; totalBytes: number; failure: null;
  }>,
};
let installationListener = (_event: unknown): void => undefined;
const cancelledReviews: string[] = [];
const notifications: Array<{ kind: string; message: string }> = [];
let operationCounter = 0;
const runtime = new ManagedLanguageStatusRuntime(document.body, {
  read: async () => ({
    protocolVersion: 1,
    platform: "macos-arm64",
    target: "aarch64-apple-darwin",
    installation,
  }),
  list: async () => ({ protocolVersion: 1, target: recipe.reference.target, recipes: [recipe] }),
  prepare: async () => ({
    protocolVersion: 1, reviewId: `review-${cancelledReviews.length + operationCounter + 1}`, kind: "install",
    artifact: { server, version: recipe.version, target: recipe.reference.target, recipeDigest: recipe.reference.recipeDigest,
      archiveDigest: recipe.archiveDigest, contentDigest: recipe.contentDigest },
    indexRevision: installation.indexRevision, downloadBytes: recipe.downloadBytes,
    expandedBytes: recipe.expandedBytes, recipe, noticeText: "Copyright rust-analyzer contributors\nMIT license text",
  }),
  cancelReview: async (_pluginId, reviewId) => { cancelledReviews.push(reviewId); },
  confirm: async () => {
    const operationId = `operation-${++operationCounter}`;
    installation = { ...installation, revision: installation.revision + 1, operations: [{
      id: operationId, server, artifactId: digest("f"), kind: "install", phase: "acquiring",
      completedBytes: 128, totalBytes: recipe.downloadBytes, failure: null,
    }] };
    return { protocolVersion: 1, operationId };
  },
  cancel: async (_pluginId, operationId) => {
    installation = { ...installation, revision: installation.revision + 1, operations: installation.operations.map(operation =>
      operation.id === operationId ? { ...operation, phase: "cancelled" as const } : operation) };
    installationListener({
      protocolVersion: 1, operationId, outcome: "cancelled", failure: "cancelled", installation,
    });
  },
  subscribe: async (listener) => {
    installationListener = listener;
    return () => { installationListener = () => undefined; };
  },
}, {
  workspaceRoot: () => workspaceRoot,
  context: () => ({
    source,
    hasWorkspace: true,
    rootMarkers: new Set(["Cargo.toml"]),
    rootMarkersComplete: true,
  }),
  locale: () => "en-US",
  copy: () => EN_US_LANGUAGE_SERVICE_COPY.management,
  preferences,
  reviewInstall: (review, serverLabel) => confirmation.confirm(managedLanguageInstallConfirmation(
    review, serverLabel, "en-US", EN_US_LANGUAGE_SERVICE_COPY.management,
  )),
  notify: (kind, message) => { notifications.push({ kind, message }); },
  openManagement: (pluginId) => opened.push(pluginId),
  restoreEditorFocus: () => editor.focus(),
  reportError: (error) => { throw error; },
}).connectManagement({
  get pluginManagementSnapshot() { return management; },
  subscribePluginManagement(listener) {
    managementListener = listener;
    return () => { managementListener = () => undefined; };
  },
});

(window as typeof window & { managedLanguageStatusFixture: unknown }).managedLanguageStatusFixture = {
  setSource(kind: "editable-source" | "read-only-source" | "none", root = workspaceRoot) {
    workspaceRoot = root;
    source = kind === "none" ? null : { workspacePath: "src/main.rs", kind };
    runtime.refresh();
  },
  setEnabled(enabled: boolean) {
    entry = { ...entry, enabled, active: enabled };
    management = { schemaVersion: 1, entries: [entry] };
    managementListener(management);
  },
  setConfigured(value: boolean) {
    configured = value;
    entry = { ...baseEntry, languageServerCatalog: configured ? configuredCatalog : unconfiguredCatalog };
    management = { schemaVersion: 1, entries: [entry] };
    managementListener(management);
  },
  resetRecommendations(root = workspaceRoot) {
    preferences.clear(root, entry.id);
  },
  snapshot() {
    return {
      opened: [...opened],
      workspaceRoot,
      suppressed: preferences.count(workspaceRoot, entry.id),
      cancelledReviews: [...cancelledReviews],
      notifications: [...notifications],
      operationCount: operationCounter,
      activeElement: document.activeElement?.id || document.activeElement?.getAttribute("data-managed-language-action"),
    };
  },
  dispose() {
    runtime.dispose();
    confirmation.dispose();
    preferences.dispose();
  },
};
