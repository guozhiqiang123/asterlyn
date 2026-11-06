import {
  cancelManagedLanguageInstall,
  cancelManagedLanguageInstallReview,
  confirmManagedLanguageInstall,
  listManagedLanguageRecipes,
  prepareManagedLanguageInstall,
  readManagedLanguageEnvironment,
  subscribeManagedLanguageInstallations,
} from "../adapters/tauri/tauri-managed-language-bridge.ts";
import type { PluginManagementSnapshot } from "../application/plugins/plugin-types.ts";
import type { EditorDocument } from "../editor-document.ts";
import type { ProjectFilesState } from "../features/files-editor/project-files-controller.ts";
import type { ManagedLanguageStatusCopy } from "../localization/language-service-copy.ts";
import type { ManagedLanguageRecommendationPreferences } from "../application/language-services/recommendation-preferences.ts";
import type { ApplicationConfirmationRequest } from "../shared/application-confirmation-dialog.ts";
import { managedLanguageInstallConfirmation } from "./managed-language-install-confirmation.ts";
import {
  ManagedLanguageStatusRuntime,
  managedLanguageStatusContext,
  type ManagedLanguageManagementHost,
} from "./managed-language-status-runtime.ts";

export interface ManagedLanguageStatusBootstrapPorts {
  readonly workspaceRoot: () => string | null;
  readonly document: () => EditorDocument;
  readonly files: () => ProjectFilesState;
  readonly locale: () => string;
  readonly copy: () => ManagedLanguageStatusCopy;
  readonly preferences: ManagedLanguageRecommendationPreferences;
  readonly confirm: (request: ApplicationConfirmationRequest) => Promise<boolean>;
  readonly notify: (kind: "info" | "success" | "warning", message: string) => void;
  readonly openManagement: (pluginId: string | null) => void;
  readonly restoreEditorFocus: () => void;
  readonly reportError: (error: unknown) => void;
}

export function startManagedLanguageStatus(
  root: HTMLElement,
  host: ManagedLanguageManagementHost & { readonly pluginManagementSnapshot: PluginManagementSnapshot },
  ports: ManagedLanguageStatusBootstrapPorts,
): ManagedLanguageStatusRuntime {
  return new ManagedLanguageStatusRuntime(root, {
    read: readManagedLanguageEnvironment,
    list: listManagedLanguageRecipes,
    prepare: prepareManagedLanguageInstall,
    confirm: confirmManagedLanguageInstall,
    cancelReview: cancelManagedLanguageInstallReview,
    cancel: cancelManagedLanguageInstall,
    subscribe: subscribeManagedLanguageInstallations,
  }, {
    workspaceRoot: ports.workspaceRoot,
    context: () => managedLanguageStatusContext(ports.workspaceRoot(), ports.document(), ports.files()),
    locale: ports.locale,
    copy: ports.copy,
    preferences: ports.preferences,
    reviewInstall: (review, serverLabel) => ports.confirm(managedLanguageInstallConfirmation(
      review, serverLabel, ports.locale(), ports.copy(),
    )),
    notify: ports.notify,
    openManagement: ports.openManagement,
    restoreEditorFocus: ports.restoreEditorFocus,
    reportError: ports.reportError,
  }).connectManagement(host);
}
