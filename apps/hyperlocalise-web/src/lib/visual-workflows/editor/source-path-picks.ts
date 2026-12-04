/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */

/**
 * Files and folders a person picks for a Source upload trigger, written as glob patterns. A picked
 * folder becomes `folder/**` and a picked file its exact path, so the trigger still stores plain
 * patterns and the dispatcher needs no picker-specific rules.
 */
export type SourcePathPick = { kind: "file" | "folder"; path: string };

/** `]` and `}` are plain text unless a `[` or `{` opens them, so escaping these is enough. */
const GLOB_SPECIAL = new Set(["*", "?", "[", "{"]);

function normalizePickPath(path: string): string {
  return path
    .replaceAll("\\", "/")
    .replace(/^\.?\/+/, "")
    .replace(/\/+$/, "");
}

/** `[c]` matches the character literally; the matcher reads backslashes as folder separators. */
function escapeGlob(path: string): string {
  return path.replace(/[*?[{]/g, (character) => `[${character}]`);
}

/** The literal path a pattern spells out, or null when it uses a wildcard. */
function unescapeGlob(pattern: string): string | null {
  let path = "";
  for (let index = 0; index < pattern.length; index++) {
    const character = pattern[index]!;
    if (character === "[" && pattern[index + 2] === "]" && GLOB_SPECIAL.has(pattern[index + 1]!)) {
      path += pattern[index + 1];
      index += 2;
      continue;
    }
    if (GLOB_SPECIAL.has(character)) return null;
    path += character;
  }
  return path;
}

export function sourcePathPickToPattern(pick: SourcePathPick): string {
  const path = escapeGlob(normalizePickPath(pick.path));
  if (pick.kind === "folder") return `${path}/**`;
  // A pattern without a slash matches the name in any folder, so pin top-level files to the root.
  return path.includes("/") ? path : `/${path}`;
}

/** The pick a pattern stands for, when it is one the picker writes; null for any other pattern. */
export function sourcePathPatternToPick(pattern: string): SourcePathPick | null {
  const trimmed = pattern.trim();
  const rooted = trimmed.startsWith("/");
  const body = trimmed.replace(/^\/+/, "");
  if (!body) return null;

  if (body.endsWith("/**")) {
    const path = unescapeGlob(body.slice(0, -3));
    return path ? { kind: "folder", path } : null;
  }
  if (!rooted && !body.includes("/")) return null;
  const path = unescapeGlob(body);
  return path ? { kind: "file", path } : null;
}

/**
 * Replaces the patterns the picker wrote with the new picks and keeps every hand-written pattern,
 * in order, without duplicates.
 */
export function mergeSourcePathPicks(
  patterns: readonly string[],
  picks: readonly SourcePathPick[],
): string[] {
  const kept = patterns.filter((pattern) => pattern.trim() && !sourcePathPatternToPick(pattern));
  return [...new Set([...kept, ...picks.map(sourcePathPickToPattern)])];
}

/**
 * Drops picks already covered by a picked folder, so `docs/**` and `docs/a.md` collapse to the
 * folder.
 */
export function collapseSourcePathPicks(picks: readonly SourcePathPick[]): SourcePathPick[] {
  const folders = picks.filter((pick) => pick.kind === "folder").map((pick) => pick.path);
  const coveredByOther = (pick: SourcePathPick) =>
    folders.some((folder) => folder !== pick.path && pick.path.startsWith(`${folder}/`));
  const seen = new Set<string>();
  return picks.filter((pick) => {
    const key = `${pick.kind}:${pick.path}`;
    if (seen.has(key) || coveredByOther(pick)) return false;
    seen.add(key);
    return true;
  });
}

/** Normalized paths, each once, sorted ignoring case. */
export function dedupeSourcePaths(paths: readonly string[]): string[] {
  return [...new Set(paths.map(normalizePickPath).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" }),
  );
}

export type SourcePathTreeNode = {
  kind: "file" | "folder";
  name: string;
  path: string;
  children: SourcePathTreeNode[];
};

/** Folders first, then files, each sorted by name ignoring case. */
export function buildSourcePathTree(paths: readonly string[]): SourcePathTreeNode[] {
  const root: SourcePathTreeNode = { kind: "folder", name: "", path: "", children: [] };
  const folders = new Map<string, SourcePathTreeNode>([["", root]]);

  for (const rawPath of paths) {
    const segments = normalizePickPath(rawPath).split("/").filter(Boolean);
    let parent = root;
    segments.forEach((name, index) => {
      const path = segments.slice(0, index + 1).join("/");
      if (index === segments.length - 1) {
        if (!parent.children.some((child) => child.kind === "file" && child.path === path)) {
          parent.children.push({ kind: "file", name, path, children: [] });
        }
        return;
      }
      let folder = folders.get(path);
      if (!folder) {
        folder = { kind: "folder", name, path, children: [] };
        folders.set(path, folder);
        parent.children.push(folder);
      }
      parent = folder;
    });
  }

  const sort = (nodes: SourcePathTreeNode[]) => {
    nodes.sort((a, b) =>
      a.kind === b.kind
        ? a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
        : a.kind === "folder"
          ? -1
          : 1,
    );
    for (const node of nodes) sort(node.children);
  };
  sort(root.children);
  return root.children;
}
