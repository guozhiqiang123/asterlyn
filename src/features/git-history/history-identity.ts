import type { BranchSummary, CommitSummary } from "../../models";
import { historyRefKey } from "../../history-query.ts";

export {
  commitKey,
  historyPathKey,
  historyRefKey,
  parentCommitKey,
} from "../../history-query.ts";

export function branchKey(branch: Pick<BranchSummary, "repositoryId" | "fullName">): string {
  return historyRefKey(branch);
}

export function sameCommitSummaries(
  left: readonly CommitSummary[],
  right: readonly CommitSummary[],
): boolean {
  return left.length === right.length && left.every((commit, index) => {
    const candidate = right[index];
    if (!candidate) return false;
    return commit.repositoryId === candidate.repositoryId &&
      commit.oid === candidate.oid && commit.shortOid === candidate.shortOid &&
      commit.authorName === candidate.authorName && commit.authorEmail === candidate.authorEmail &&
      commit.authoredAt === candidate.authoredAt && commit.subject === candidate.subject &&
      Boolean(commit.outgoing) === Boolean(candidate.outgoing) &&
      sameStrings(commit.parents, candidate.parents) &&
      sameStrings(commit.decorations, candidate.decorations);
  });
}

export function sameStrings(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}
