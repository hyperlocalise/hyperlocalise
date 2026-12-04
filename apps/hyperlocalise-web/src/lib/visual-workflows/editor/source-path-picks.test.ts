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
import { describe, expect, it } from "vite-plus/test";

import { sourcePathMatches } from "../dispatch/source-path-filter";
import {
  buildSourcePathTree,
  collapseSourcePathPicks,
  dedupeSourcePaths,
  mergeSourcePathPicks,
  sourcePathPatternToPick,
  sourcePathPickToPattern,
  type SourcePathPick,
} from "./source-path-picks";

const matches = (pattern: string, path: string) =>
  sourcePathMatches(path, { syntax: "glob", patterns: [pattern] });

describe("sourcePathPickToPattern", () => {
  it.each<[SourcePathPick, string]>([
    [{ kind: "folder", path: "locales/en" }, "locales/en/**"],
    [{ kind: "folder", path: "docs/" }, "docs/**"],
    [{ kind: "file", path: "locales/en/app.json" }, "locales/en/app.json"],
    [{ kind: "file", path: "app.json" }, "/app.json"],
    [{ kind: "file", path: "docs/[draft] notes*.md" }, "docs/[[]draft] notes[*].md"],
  ])("writes %o as %s", (pick, pattern) => {
    expect(sourcePathPickToPattern(pick)).toBe(pattern);
  });

  it("matches only what was picked", () => {
    const folder = sourcePathPickToPattern({ kind: "folder", path: "locales/en" });
    expect(matches(folder, "locales/en/app.json")).toBe(true);
    expect(matches(folder, "locales/en/web/new.json")).toBe(true);
    expect(matches(folder, "locales/fr/app.json")).toBe(false);
    expect(matches(folder, "locales/english/app.json")).toBe(false);

    const rootFile = sourcePathPickToPattern({ kind: "file", path: "app.json" });
    expect(matches(rootFile, "app.json")).toBe(true);
    expect(matches(rootFile, "web/app.json")).toBe(false);

    const odd = sourcePathPickToPattern({ kind: "file", path: "docs/[draft] {v1} a?.md" });
    expect(matches(odd, "docs/[draft] {v1} a?.md")).toBe(true);
    expect(matches(odd, "docs/d v1 ab.md")).toBe(false);
  });
});

describe("sourcePathPatternToPick", () => {
  it("reads back every pattern the picker writes", () => {
    const picks: SourcePathPick[] = [
      { kind: "folder", path: "locales/en" },
      { kind: "file", path: "locales/en/app.json" },
      { kind: "file", path: "app.json" },
      { kind: "file", path: "docs/[draft] {v1} a?.md" },
    ];
    for (const pick of picks) {
      expect(sourcePathPatternToPick(sourcePathPickToPattern(pick))).toEqual(pick);
    }
  });

  it.each(["**/*.json", "*.{md,mdx}", "app.json", "docs/*.md", "", "/", "/**"])(
    "leaves the hand-written pattern %j alone",
    (pattern) => {
      expect(sourcePathPatternToPick(pattern)).toBeNull();
    },
  );
});

describe("mergeSourcePathPicks", () => {
  it("replaces earlier picks and keeps hand-written patterns", () => {
    expect(
      mergeSourcePathPicks(
        ["**/*.md", "locales/en/**", "/app.json", ""],
        [
          { kind: "folder", path: "locales/fr" },
          { kind: "file", path: "app.json" },
        ],
      ),
    ).toEqual(["**/*.md", "locales/fr/**", "/app.json"]);
  });
});

describe("collapseSourcePathPicks", () => {
  it("drops picks inside a picked folder and duplicates", () => {
    expect(
      collapseSourcePathPicks([
        { kind: "file", path: "docs/a.md" },
        { kind: "folder", path: "docs" },
        { kind: "folder", path: "docs/guides" },
        { kind: "folder", path: "docs" },
        { kind: "file", path: "docsite.md" },
      ]),
    ).toEqual([
      { kind: "folder", path: "docs" },
      { kind: "file", path: "docsite.md" },
    ]);
  });
});

describe("buildSourcePathTree", () => {
  it("nests files under folders, folders first", () => {
    const tree = buildSourcePathTree(["readme.md", "locales/en/app.json", "locales/fr/app.json"]);
    expect(tree.map((node) => `${node.kind}:${node.path}`)).toEqual([
      "folder:locales",
      "file:readme.md",
    ]);
    expect(tree[0]!.children.map((node) => node.path)).toEqual(["locales/en", "locales/fr"]);
    expect(tree[0]!.children[0]!.children).toEqual([
      { kind: "file", name: "app.json", path: "locales/en/app.json", children: [] },
    ]);
  });
});

describe("dedupeSourcePaths", () => {
  it("normalizes, dedupes and sorts", () => {
    expect(dedupeSourcePaths(["./b.json", "a\\c.json", "b.json", ""])).toEqual([
      "a/c.json",
      "b.json",
    ]);
  });
});
