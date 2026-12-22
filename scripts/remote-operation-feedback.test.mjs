import assert from "node:assert/strict";
import test from "node:test";

import { remoteOperationCompletionFeedback } from "../src/features/remote-push/remote-operation-feedback.ts";
import { EN_US } from "../src/localization/en-US.ts";
import { ZH_CN } from "../src/localization/zh-CN.ts";

test("an unchanged Update receives prominent already-current feedback", () => {
  const before = repository("a");
  const result = remoteOperationCompletionFeedback(
    "pull",
    before,
    { snapshot: repository("a"), invalidatedSlices: [] },
    EN_US.remote,
  );

  assert.deepEqual(result, {
    message: EN_US.remote.alreadyUpToDate,
    prominent: true,
  });
});

test("a changed Update and Fetch retain ordinary completion feedback", () => {
  assert.deepEqual(
    remoteOperationCompletionFeedback(
      "pull",
      repository("a"),
      { snapshot: repository("b"), invalidatedSlices: [] },
      EN_US.remote,
    ),
    {
      message: EN_US.remote.operationCompleted(EN_US.remote.actionNames.pull),
      prominent: false,
    },
  );
  assert.equal(
    remoteOperationCompletionFeedback(
      "fetch",
      repository("a"),
      { snapshot: repository("a"), invalidatedSlices: [] },
      EN_US.remote,
    ).prominent,
    false,
  );
});

test("an interactive Push receives prominent completion feedback", () => {
  assert.deepEqual(
    remoteOperationCompletionFeedback(
      "push",
      repository("a"),
      { snapshot: repository("a"), invalidatedSlices: [] },
      EN_US.remote,
    ),
    {
      message: EN_US.remote.operationCompleted(EN_US.remote.actionNames.push),
      prominent: true,
    },
  );
});

test("a partial Push identifies skipped tags and the separate branch result", () => {
  const warning = { branchUpdated: true, published: 1, rejected: 1, rejectedNames: ["v1"] };
  const feedback = (copy, pushTagWarning) => remoteOperationCompletionFeedback(
    "push", repository("a"), { snapshot: repository("a"), invalidatedSlices: [], pushTagWarning }, copy,
  );
  const result = feedback(ZH_CN.remote, warning);
  assert.equal(result.prominent, true);
  assert.equal(result.warning, true);
  assert.match(result.message, /分支已推送.*1 个新标签.*1 个标签未推送（v1）.*未覆盖/);
  const unchanged = feedback(EN_US.remote, {
    ...warning, branchUpdated: false, rejected: 9, rejectedNames: Array.from("12345678"),
  });
  assert.match(unchanged.message, /Branch already up to date.*1 new tag.*9 tags were skipped.*8…/);
});

function repository(oid) {
  return { branch: { oid } };
}
