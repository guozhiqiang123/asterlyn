import type { RepositoryMutationOutcome, RepositorySnapshot } from "../../models.ts";
import type { RemoteCopy } from "../../localization/catalog.ts";

export interface RemoteOperationCompletionFeedback {
  message: string;
  prominent: boolean;
  warning?: boolean;
}

export function remoteOperationCompletionFeedback(
  kind: "fetch" | "pull" | "push",
  before: RepositorySnapshot,
  outcome: RepositoryMutationOutcome,
  copy: RemoteCopy,
): RemoteOperationCompletionFeedback {
  if (kind === "push" && outcome.pushTagWarning) {
    const { branchUpdated, published, rejected, rejectedNames } = outcome.pushTagWarning;
    const names = rejectedNames.join(", ") + (rejectedNames.length < rejected ? "…" : "");
    return {
      message: copy.pushTagWarning(branchUpdated, published, rejected, names),
      prominent: true,
      warning: true,
    };
  }
  const unchangedUpdate = kind === "pull" &&
    before.branch.oid === outcome.snapshot.branch.oid;
  return {
    message: unchangedUpdate
      ? copy.alreadyUpToDate
      : copy.operationCompleted(copy.actionNames[kind]),
    prominent: kind === "push" || unchangedUpdate,
  };
}
