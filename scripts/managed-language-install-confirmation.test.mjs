import assert from "node:assert/strict";
import test from "node:test";

import { managedLanguageInstallConfirmation } from
  "../src/composition/managed-language-install-confirmation.ts";
import { EN_US_LANGUAGE_SERVICE_COPY, ZH_CN_LANGUAGE_SERVICE_COPY } from
  "../src/localization/language-service-copy.ts";

const digest = character => `sha256:${character.repeat(64)}`;
const recipe = {
  reference: {
    server: { pluginId: "dev.asterlyn.lsp", serverId: "rust-analyzer" },
    target: "aarch64-apple-darwin",
    recipeDigest: digest("a"),
  },
  version: "2026.11.6",
  archiveDigest: digest("b"),
  contentDigest: digest("c"),
  downloadBytes: 1024,
  expandedBytes: 4096,
  source: "https://example.com/rust-analyzer.gz",
  license: { expression: "MIT", noticeUrl: "https://example.com/LICENSE", noticeDigest: digest("d") },
};
const review = {
  protocolVersion: 1,
  reviewId: "review-1",
  kind: "install",
  artifact: {
    server: recipe.reference.server,
    version: recipe.version,
    target: recipe.reference.target,
    recipeDigest: recipe.reference.recipeDigest,
    archiveDigest: recipe.archiveDigest,
    contentDigest: recipe.contentDigest,
  },
  indexRevision: 0,
  downloadBytes: recipe.downloadBytes,
  expandedBytes: recipe.expandedBytes,
  recipe,
  noticeText: "Copyright Example\nMIT license text",
};

test("managed install confirmation renders all reviewed evidence as plain localized text", () => {
  const request = managedLanguageInstallConfirmation(
    review, "rust-analyzer", "en-US", EN_US_LANGUAGE_SERVICE_COPY.management,
  );
  assert.equal(request.title, "Install rust-analyzer?");
  assert.equal(request.confirmLabel, "Install");
  assert.equal(request.cancelLabel, "Cancel");
  for (const evidence of [
    recipe.version, recipe.reference.target, "1,024 B (1 KiB)", "4,096 B (4 KiB)",
    recipe.source, recipe.license.expression, recipe.license.noticeUrl,
    recipe.reference.recipeDigest, recipe.archiveDigest, recipe.contentDigest, review.noticeText,
  ]) assert.match(request.message, new RegExp(evidence.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"), "u"));

  const chinese = managedLanguageInstallConfirmation(
    review, "rust-analyzer", "zh-CN", ZH_CN_LANGUAGE_SERVICE_COPY.management,
  );
  assert.equal(chinese.title, "安装 rust-analyzer？");
  assert.match(chinese.message, /上游许可原文/u);
});
