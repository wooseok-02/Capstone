import * as fs from "node:fs";
import * as path from "node:path";
import {
  scanFolder,
  cleanRelative,
  isExcluded,
  fileListFromTree,
  getFolderRows,
} from "./document-service";
export const key = (p: string) =>
  path.resolve(p).normalize("NFC").toLowerCase();
export function contains(parent: string, p: string) {
  const rel = path.relative(key(parent), key(p));
  return (
    !path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep)
  );
}
export function selectItem(chosen: string, known: any[]) {
  const stat = fs.lstatSync(chosen);
  if (stat.isSymbolicLink() || (!stat.isDirectory() && !stat.isFile()))
    throw Error("일반 파일과 폴더만 선택할 수 있어요.");
  const p = fs.realpathSync.native(chosen),
    single = stat.isFile();
  const match = known
    .filter((k) => contains(k.path, p))
    .sort((a, b) => b.path.length - a.path.length)[0];
  const root = match?.path || (single ? path.dirname(p) : p);
  if (
    (!single && match && key(root) !== key(p)) ||
    known.some((k) => key(k.path) !== key(root) && contains(root, k.path))
  )
    throw Error("등록된 상위 또는 하위 폴더와 겹칩니다.");
  const locked: string[] = match?.locked || [];
  let scan;
  if (single) {
    const relative = cleanRelative(
      path.relative(root, p).split(path.sep).join("/"),
    );
    if (isExcluded(keyRel(relative), locked.map(keyRel)))
      throw Error("서버에서 제외된 파일입니다.");
    if (
      relative.split("/").some((x) => x.startsWith(".")) ||
      /^~\$|\.(tmp|part|swp)$/i.test(path.basename(p))
    )
      throw Error("숨김·임시 파일은 지원하지 않습니다.");
    let child: any = { name: path.basename(p), kind: "file" };
    for (const name of relative.split("/").slice(0, -1).reverse())
      child = { name, kind: "folder", children: [child] };
    scan = {
      root,
      tree: { name: path.basename(root), kind: "folder", children: [child] },
      count: 1,
      truncated: false,
    };
  } else scan = scanFolder(p, { limit: 5000, maxDepth: 12 });
  return {
    ...scan,
    path: p,
    single,
    registered: !!match,
    folderId: match?.folderId,
    excludedPaths: locked,
  };
}
const keyRel = (s: string) => s.normalize("NFC").toLowerCase();
export function plan(items: any[]) {
  const jobs = new Map<string, any>(),
    seen = new Set<string>();
  for (const item of items) {
    let { scan } = item;
    if (scan?.single && !scan.registered) {
      const parent = items
        .map((i) => i.scan)
        .filter(
          (s) =>
            s?.single &&
            !s.registered &&
            contains(s.root, scan.root) &&
            fileListFromTree(s.tree, itemFor(s).exclusions).length,
        )
        .sort((a, b) => a.root.length - b.root.length)[0];
      function itemFor(s) {
        return items.find((i) => i.scan === s);
      }
      if (parent && key(parent.root) !== key(scan.root)) {
        if (!fileListFromTree(scan.tree, item.exclusions).length) continue;
        scan = selectItem(scan.path, [{ path: parent.root, locked: [] }]);
      }
    }
    if (!scan || scan.truncated) throw Error("선택을 다시 확인하세요.");
    const exclusions = [
      ...new Set([
        ...scan.excludedPaths,
        ...item.exclusions.map(cleanRelative),
      ]),
    ];
    const files = fileListFromTree(scan.tree, exclusions);
    if (!files.length) continue;
    for (const rel of files) {
      const id = key(path.join(scan.root, rel));
      if (seen.has(id)) throw Error("중복 파일입니다.");
      seen.add(id);
    }
    const k = key(scan.root),
      job = jobs.get(k);
    if (job) {
      if (!job.single || !scan.single) throw Error("선택 경로가 겹칩니다.");
      job.tree.children.push(...scan.tree.children);
      job.files.push(...files);
    } else
      jobs.set(k, {
        ...scan,
        tree: { ...scan.tree, children: [...scan.tree.children] },
        files,
        exclusions,
      });
  }
  return [...jobs.values()];
}
export async function snapshot(service: any, prior: any) {
  const folders = Array.from(
    new Map<string, any>(
      getFolderRows(await service.listFolders()).map((f) => [
        f.folder_id || f.id,
        f,
      ]),
    ).values(),
  );
  const docs = [],
    errors = [];
  for (const f of folders) {
    const id = f.folder_id || f.id;
    try {
      for (const row of await service.listDocuments(id))
        docs.push({ ...row, folder_id: id });
    } catch {
      docs.push(...(prior?.documents || []).filter((d) => d.folder_id === id));
      errors.push(f.folder_name || f.name || id);
    }
  }
  return {
    configured: true,
    connected: true,
    folders: folders.map((f) => ({
      id: f.folder_id || f.id,
      name: f.folder_name || f.name || "연결한 폴더",
      created_at: f.created_at,
      status: f.status,
    })),
    documents: docs,
    documentError: errors.length ? "다시 조회 중 · " + errors.join(", ") : null,
  };
}
