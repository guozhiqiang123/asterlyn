import assert from "node:assert/strict";
import test from "node:test";

import {
  GitHistoryDetailsController,
} from "../src/features/git-history/history-details-controller.ts";
import { defaultHistoryQuery } from "../src/history-query.ts";
import { commitKey } from "../src/features/git-history/history-identity.ts";

test("latest history query owns completion and rejects stale responses", async () => {
  const first = deferred();
  const second = deferred();
  const gateway = gatewayWithHistory([first.promise, second.promise]);
  const controller = createController(gateway);
  const query = defaultHistoryQuery();

  controller.loadQuery("/workspace", {
    ...query,
    refs: [{ repositoryId: ".", fullName: "refs/heads/first" }],
  });
  controller.loadQuery("/workspace", {
    ...query,
    refs: [{ repositoryId: ".", fullName: "refs/heads/second" }],
  });

  first.resolve(page([commit("stale")], 0, false));
  await settle();
  assert.equal(controller.state.history.status, "loading");
  assert.deepEqual(controller.state.history.commits, []);

  second.resolve(page([commit("second")], 0, false));
  await settle();
  assert.equal(controller.state.history.status, "ready");
  assert.deepEqual(controller.state.history.commits.map(({ oid }) => oid), ["second"]);
  assert.equal(controller.state.selectedCommit, commitKey(commit("second")));
});

test("latest history query also owns the repository-wide total count", async () => {
  const firstCount = deferred();
  const secondCount = deferred();
  const counts = [firstCount.promise, secondCount.promise];
  const gateway = gatewayWithHistory([
    Promise.resolve(page([commit("first")], 0, false)),
    Promise.resolve(page([commit("second")], 0, false)),
  ]);
  gateway.readHistoryCount = () => counts.shift();
  const controller = createController(gateway);
  const query = defaultHistoryQuery();

  controller.loadQuery("/workspace", { ...query, refs: [{ repositoryId: ".", fullName: "refs/heads/first" }] });
  controller.loadQuery("/workspace", { ...query, refs: [{ repositoryId: ".", fullName: "refs/heads/second" }] });
  firstCount.resolve(99);
  secondCount.resolve(7);
  await settle();

  assert.equal(controller.state.totalCount, 7);
});

test("paging preserves selection and refresh drops details only when selection disappears", async () => {
  const historyResponses = [
    Promise.resolve(page([commit("b"), commit("c")], 2, false)),
    Promise.resolve(page([commit("new"), commit("a"), commit("b"), commit("c")], 0, false)),
    Promise.resolve(page([commit("replacement")], 0, false)),
  ];
  const gateway = gatewayWithHistory(historyResponses);
  const controller = createController(gateway);
  const query = defaultHistoryQuery();
  controller.installSnapshot("/workspace", [commit("a"), commit("b")], query, true);
  assert.equal(controller.state.hasMore, true);
  const selected = controller.state.selectedCommit;

  await controller.loadOlder();
  assert.deepEqual(controller.state.history.commits.map(({ oid }) => oid), ["a", "b", "c"]);
  assert.equal(controller.state.selectedCommit, selected);

  await controller.refreshLoaded();
  assert.equal(controller.state.selectedCommit, selected);

  await controller.refreshLoaded();
  assert.equal(controller.state.selectedCommit, commitKey(commit("replacement")));
  assert.equal(controller.state.details, null);
  assert.equal(controller.state.selectedFile, null);
});

test("a tag on a paged commit refreshes the loaded window and selected details without jumping to the tip", async () => {
  const query = defaultHistoryQuery();
  const commits = ["a", "b", "c", "d"].map(commit);
  const snapshot = { root: "/workspace", commits: commits.slice(0, 2), branches: [] };
  const tag = { kind: "tag", fullName: "refs/tags/release", repositoryId: ".", oid: "tag-object" };
  const tagged = commits.map((item) => item.oid === "d" ? { ...item, decorations: ["tag: release"] } : item);
  const gateway = gatewayWithHistory([Promise.resolve(page(commits.slice(2), 2, false))]);
  const controller = createController(gateway);
  controller.reconcileHistory(snapshot, query, false);
  await controller.loadOlder();
  controller.selectCommit(snapshot.root, commitKey(commits[3]), true);
  await settle();
  const changes = [];
  controller.subscribe((change) => changes.push(change));
  gateway.readHistoryPage = async (root, current, offset, limit) => {
    assert.equal(root, snapshot.root);
    assert.deepEqual(current, query);
    assert.deepEqual([offset, limit], [0, 4]);
    return page(tagged, 0, false);
  };
  controller.reconcileHistory({ ...snapshot, branches: [tag] }, query, false);
  await settle();
  assert.equal(controller.state.selectedCommit, commitKey(commits[3]));
  assert.deepEqual(controller.state.history.commits, tagged);
  assert.equal(controller.state.nextOffset, 4);
  assert.ok(changes.some((change) => change.reason === "refresh-complete" && change.detailsChanged && change.historyChanged));
  controller.dispose();
});

test("filtered tag refresh ignores superseded responses and preserves a selection made during the read", async () => {
  const query = { ...defaultHistoryQuery(), refs: [{ repositoryId: ".", fullName: "refs/heads/main" }] };
  const older = deferred();
  const newer = deferred();
  const commits = [commit("a"), commit("b")];
  const gateway = gatewayWithHistory([Promise.resolve(page(commits, 0, false)), older.promise, newer.promise]);
  const controller = createController(gateway);
  controller.loadQuery("/workspace", query);
  await settle();
  const reconcile = (name) => controller.reconcileHistory({
    root: "/workspace", commits: [commit("other")],
    branches: [{ kind: "tag", repositoryId: ".", fullName: "refs/tags/" + name, oid: "b" }],
  }, query, false);
  reconcile("old");
  reconcile("fresh");
  controller.selectCommit("/workspace", commitKey(commits[1]), false);
  newer.resolve(page([commits[0], { ...commits[1], decorations: ["tag: fresh"] }], 0, false));
  await settle();
  older.resolve(page(commits, 0, false));
  await settle();
  assert.equal(controller.state.selectedCommit, commitKey(commits[1]));
  assert.deepEqual(controller.state.history.commits[1].decorations, ["tag: fresh"]);
  assert.equal(controller.state.history.source.kind, "query");
  assert.equal(controller.state.refreshing, false);
  controller.dispose();
});

test("an identical snapshot is a silent semantic no-op", () => {
  const controller = createController(gatewayWithHistory([]));
  const commits = [commit("a"), commit("b")];
  controller.installSnapshot("/workspace", commits, defaultHistoryQuery(), false);
  const generation = controller.state.history.generation;
  const changes = [];
  controller.subscribe((change) => changes.push(change));

  controller.installSnapshot(
    "/workspace",
    commits.map((item) => ({ ...item, parents: [...item.parents], decorations: [...item.decorations] })),
    defaultHistoryQuery(),
    false,
  );

  assert.equal(controller.state.history.generation, generation);
  assert.deepEqual(changes, []);
});

test("tag decorations update in place without changing history identity or selection", () => {
  const controller = createController(gatewayWithHistory([]));
  controller.installSnapshot("/workspace", [commit("a"), commit("b")], defaultHistoryQuery(), false);
  const generation = controller.state.history.generation;
  const source = controller.state.history.source;
  const selection = controller.state.selectedCommit;
  const changes = [];
  controller.subscribe((change) => changes.push(change));

  controller.applyTagMutation({
    kind: "create", tagName: "release/v1", commitOid: "a", remote: null,
  });

  assert.equal(controller.state.history.generation, generation);
  assert.equal(controller.state.history.source, source);
  assert.equal(controller.state.selectedCommit, selection);
  assert.deepEqual(controller.state.history.commits[0].decorations, ["tag: release/v1"]);
  assert.deepEqual(changes, [{
    reason: "tag-decoration", historyChanged: true, detailsChanged: true,
  }]);

  controller.applyTagMutation({
    kind: "deleteRemote", tagName: "release/v1", commitOid: "a", remote: "origin",
  });
  assert.equal(changes.length, 1);
  controller.applyTagMutation({
    kind: "push", tagName: "release/v1", commitOid: "a", remote: "origin",
  });
  controller.applyTagMutation({
    kind: "checkout", tagName: "release/v1", commitOid: "a", remote: null,
  });
  assert.equal(changes.length, 1);
  controller.applyTagMutation({
    kind: "deleteLocal", tagName: "release/v1", commitOid: "a", remote: null,
  });
  assert.deepEqual(controller.state.history.commits[0].decorations, []);
  assert.equal(controller.state.selectedCommit, selection);
});

test("commit detail cache avoids native reads and late detail responses are ignored", async () => {
  const detailB = deferred();
  const detailCalls = [];
  const gateway = {
    async readHistoryCount() {
      return 2;
    },
    async readHistoryPage() {
      throw new Error("history not expected");
    },
    readCommitDetails(root, repositoryId, oid) {
      detailCalls.push({ root, repositoryId, oid });
      return oid === "a" ? Promise.resolve(details("a", ["a.txt"])) : detailB.promise;
    },
  };
  const controller = createController(gateway);
  controller.installSnapshot(
    "/workspace",
    [commit("a"), commit("b")],
    defaultHistoryQuery(),
    true,
  );

  controller.ensureSelectedDetails("/workspace");
  await settle();
  assert.equal(controller.state.details?.oid, "a");
  controller.selectCommit("/workspace", commitKey(commit("b")), true);
  controller.selectCommit("/workspace", commitKey(commit("a")), true);
  detailB.resolve(details("b", ["b.txt"]));
  await settle();
  assert.equal(controller.state.details?.oid, "a");
  assert.equal(controller.state.selectedFile, "a.txt");
  assert.equal(detailCalls.length, 2);
});

test("branch reference changes invalidate cached commit containment", async () => {
  let reads = 0;
  const gateway = {
    async readHistoryCount() {
      return 1;
    },
    async readHistoryPage() {
      throw new Error("history not expected");
    },
    async readCommitDetails(_root, _repositoryId, oid) {
      reads += 1;
      return details(oid, [`read-${reads}.txt`]);
    },
  };
  const controller = createController(gateway);
  const commits = [commit("a")];
  controller.installSnapshot("/workspace", commits, defaultHistoryQuery(), false, "refs-v1");
  controller.ensureSelectedDetails("/workspace");
  await settle();
  assert.equal(reads, 1);
  assert.equal(controller.state.selectedFile, "read-1.txt");

  controller.installSnapshot("/workspace", commits, defaultHistoryQuery(), false, "refs-v2");
  assert.equal(controller.state.details, null);
  controller.ensureSelectedDetails("/workspace");
  await settle();
  assert.equal(reads, 2);
  assert.equal(controller.state.selectedFile, "read-2.txt");
});

test("dispose invalidates requests and removes listeners", async () => {
  const response = deferred();
  const controller = createController(gatewayWithHistory([response.promise]));
  let changes = 0;
  controller.subscribe(() => changes += 1);
  controller.loadQuery("/workspace", defaultHistoryQuery());
  assert.equal(changes, 1);
  controller.dispose();
  response.resolve(page([commit("late")], 0, false));
  await settle();
  assert.equal(changes, 1);
  assert.equal(controller.state.history.status, "loading");
});

test("scrolling appends older commits without turning a return to the top into refresh intent", async () => {
  const gateway = gatewayWithHistory([Promise.resolve(page([commit("c")], 2, false))]);
  const controller = new GitHistoryDetailsController(gateway, {
    pageSize: 2,
    rowLimit: 10,
  });
  controller.installSnapshot(
    "/workspace",
    [commit("a"), commit("b")],
    defaultHistoryQuery(),
    true,
  );

  controller.handleScroll({ scrollTop: 200, scrollHeight: 300, clientHeight: 100 });
  await settle();
  assert.deepEqual(controller.state.history.commits.map(({ oid }) => oid), ["a", "b", "c"]);

  controller.handleScroll({ scrollTop: 0, scrollHeight: 300, clientHeight: 100 });
  await settle();
  assert.deepEqual(controller.state.history.commits.map(({ oid }) => oid), ["a", "b", "c"]);
});

function createController(gateway) {
  return new GitHistoryDetailsController(gateway, {
    pageSize: 2,
    rowLimit: 10,
    detailsCacheLimit: 4,
  });
}

function gatewayWithHistory(responses) {
  let index = 0;
  return {
    async readHistoryCount() {
      return 7;
    },
    readHistoryPage() {
      const response = responses[index++];
      if (!response) throw new Error("unexpected history request");
      return response;
    },
    async readCommitDetails(_root, _repositoryId, oid) {
      return details(oid, []);
    },
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

async function settle() {
  await Promise.resolve();
  await Promise.resolve();
}

function page(commits, offset, hasMore) {
  return { commits, offset, hasMore };
}

function commit(oid) {
  return {
    repositoryId: ".",
    oid,
    shortOid: oid,
    parents: [],
    authorName: "Test",
    authorEmail: "test@example.invalid",
    authoredAt: 1,
    decorations: [],
    subject: oid,
  };
}

function details(oid, files) {
  return {
    ...commit(oid),
    parentOid: null,
    files: files.map((path) => ({ path, originalPath: null, status: "modified" })),
    containingBranches: [],
  };
}
