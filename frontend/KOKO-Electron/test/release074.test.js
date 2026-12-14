const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  ts = require("typescript");
const { plan, snapshot, selectItem } = require("../lib/batch");
const { DocumentService } = require("../lib/document-service");
const model = {};
const source = fs.readFileSync(
  path.join(__dirname, "../src/workspace/model.ts"),
  "utf8",
);
new Function(
  "exports",
  ts.transpile(source, {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  }),
)(model);
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "koko-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, "sub"));
  for (const f of ["sub/x.txt", "sub/y.txt", "other.txt"])
    fs.writeFileSync(path.join(root, f), "sample");
  return root;
}
test("individual selection only uploads chosen file under registered root without writing exclusions", async (t) => {
  const root = fixture(t),
    s = selectItem(path.join(root, "sub/x.txt"), [
      { path: root, folderId: "a", locked: ["other.txt"] },
    ]);
  const uploaded = [];
  const service = new DocumentService({
    baseUrl: "https://example.org",
    userData: root,
    accessToken: "test",
  });
  Object.assign(service, {
    ensureDevice: async () => 1,
    getFolder: async () => ({ excluded_paths: ["other.txt"] }),
    uploadOne: async ({ relative }) => {
      uploaded.push(relative);
      return { status: "processing" };
    },
    setExclusions: () => assert.fail(),
    registerFolder: () => assert.fail(),
    listDocuments: async () => [],
  });
  await service.run({
    ...s,
    deviceName: "test",
    existingId: "a",
    confirmedServerExclusions: s.excludedPaths,
    exclusions: s.excludedPaths,
  });
  assert.deepEqual(uploaded, ["sub/x.txt"]);
});
test("server exclusion stops individual selection", (t) => {
  const root = fixture(t);
  assert.throws(
    () =>
      selectItem(path.join(root, "sub/x.txt"), [
        { path: root, locked: ["sub"] },
      ]),
    /제외/,
  );
});
test("two files share one parent registration and cannot be duplicated", (t) => {
  const root = fixture(t),
    items = ["x", "y"].map((x) => ({
      scan: selectItem(path.join(root, "sub", x + ".txt"), []),
      exclusions: [],
    }));
  const jobs = plan(items);
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0].files, ["x.txt", "y.txt"]);
  assert.throws(() => plan([...items, items[0]]), /중복/);
});
test("ancestor overlap and identical leaf names across separate paths", () => {
  const s = (path) => ({ path, root: path });
  assert.ok(model.overlaps(s("C:/A"), s("c:/a/B")));
  assert.ok(!model.overlaps(s("C:/one/test"), s("C:/two/test")));
});
test("ready and failed override stale upload results in distinct folders", () => {
  const rows = ["a", "b"].map((id, i) => ({
    document_id: id,
    folder_id: id,
    relative_path: "x",
    latest_version: 2,
    status: i ? "processing_failed" : "ready",
  }));
  const result = model.mergeResults(rows, {
    result: { successful: rows.map((r) => ({ ...r, status: "processing" })) },
  });
  assert.deepEqual(
    result.map((r) => r.status),
    ["ready", "processing_failed"],
  );
  assert.equal(model.counts(result).failed, 1);
});
test("older version cannot downgrade newer upload", () => {
  const r = { folder_id: "f", relative_path: "x", document_id: "d" };
  assert.equal(
    model.mergeResults([{ ...r, latest_version: 1, status: "ready" }], {
      result: { successful: [{ ...r, version: 2, status: "processing" }] },
    })[0].status,
    "processing",
  );
});
test("temporary failure retains only affected folder and recovers next poll", async () => {
  let fail = true;
  const s = {
    listFolders: async () => [{ folder_id: "a" }, { folder_id: "b" }],
    listDocuments: async (id) => {
      if (fail && id === "a") throw Error();
      return [{ status: "ready" }];
    },
  };
  const r = await snapshot(s, {
    documents: [{ folder_id: "a", status: "processing" }],
  });
  assert.deepEqual(
    r.documents.map((d) => d.status),
    ["processing", "ready"],
  );
  fail = false;
  assert.equal((await snapshot(s, r)).documents[0].status, "ready");
});
test("search retains highest scoring passage per document version", () => {
  const hits = [0.1, 0.8, 0.4].map((score, i) => ({
    document_id: i === 2 ? "b" : "a",
    version: 1,
    score,
  }));
  assert.deepEqual(
    model.recommendations(hits).map((x) => x.score),
    [0.8, 0.4],
  );
});
test("nested single files use one registration without scanning siblings", (t) => {
  const root = fixture(t);
  const items = ["sub/y.txt", "other.txt"].map((f) => ({
    scan: selectItem(path.join(root, f), []),
    exclusions: [],
  }));
  const jobs = plan(items);
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0].files, ["sub/y.txt", "other.txt"]);
});
