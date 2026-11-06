import type { ManagedLanguageInstallReview } from "../protocol/managed-language-management.ts";
import type { ApplicationConfirmationRequest } from "../shared/application-confirmation-dialog.ts";
import type { ManagedLanguageStatusCopy } from "../localization/language-service-copy.ts";

/** Host-authored presentation of the exact native review; plugin text is never interpreted as markup. */
export function managedLanguageInstallConfirmation(
  review: ManagedLanguageInstallReview,
  serverLabel: string,
  locale: string,
  copy: ManagedLanguageStatusCopy,
): ApplicationConfirmationRequest {
  const labels = copy.review;
  const recipe = review.recipe;
  const message = [
    labels.introduction,
    "",
    `${labels.version}: ${recipe.version}`,
    `${labels.target}: ${recipe.reference.target}`,
    `${labels.downloadSize}: ${formatBytes(review.downloadBytes, locale)}`,
    `${labels.installedSize}: ${formatBytes(review.expandedBytes, locale)}`,
    `${labels.source}: ${recipe.source}`,
    `${labels.license}: ${recipe.license.expression}`,
    `${labels.licensePage}: ${recipe.license.noticeUrl}`,
    `${labels.recipeDigest}: ${recipe.reference.recipeDigest}`,
    `${labels.archiveDigest}: ${recipe.archiveDigest}`,
    `${labels.contentDigest}: ${recipe.contentDigest}`,
    "",
    labels.notice,
    review.noticeText,
  ].join("\n");
  return Object.freeze({
    title: labels.title(serverLabel),
    message,
    confirmLabel: labels.confirm,
    cancelLabel: labels.cancel,
  });
}

function formatBytes(bytes: number, locale: string): string {
  const exact = `${new Intl.NumberFormat(locale).format(bytes)} B`;
  if (bytes < 1024) return exact;
  const units = ["KiB", "MiB", "GiB"];
  let value = bytes;
  let unit = "B";
  for (const candidate of units) {
    value /= 1024;
    unit = candidate;
    if (value < 1024) break;
  }
  const compact = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
  return `${exact} (${compact} ${unit})`;
}
