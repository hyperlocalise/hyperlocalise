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
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/** How many raw tags each older file may keep, by its path from the web app. */
export type RawHtmlCounts = Record<string, number>;

export const RAW_HTML_COUNTS_FOLDER = "oxlint-plugin/raw-html-counts";

const ORGANIZATION_PAGES = "src/app/[lang]/(authenticated)/org/[organizationSlug]/";
const PROJECT_PAGES = `${ORGANIZATION_PAGES}projects/[projectId]/`;

/**
 * The list that a file's count belongs in, such as `packages-jobs.json`. Each area has its own, so
 * that pull requests about different areas don't change the same lines.
 */
export function rawHtmlCountsList(file: string) {
  for (const [folder, name] of [
    [PROJECT_PAGES, "project"],
    [ORGANIZATION_PAGES, "organization"],
    ["src/packages/", "packages"],
    ["src/components/", "components"],
  ] as const) {
    if (!file.startsWith(folder)) continue;
    const [area = "", ...inside] = file.slice(folder.length).split("/");
    // Files straight in the folder, or in its _components, are about no area in particular.
    return inside.length === 0 || /^[_[]/.test(area) ? `${name}.json` : `${name}-${area}.json`;
  }
  return "other.json";
}

/** The lists, by their file name. */
export function readRawHtmlCountsLists(rootDir: string) {
  const folder = path.join(rootDir, RAW_HTML_COUNTS_FOLDER);
  const names = existsSync(folder)
    ? readdirSync(folder).filter((name) => name.endsWith(".json"))
    : [];
  return new Map(
    names
      .sort()
      .map((name) => [
        name,
        JSON.parse(readFileSync(path.join(folder, name), "utf8")) as RawHtmlCounts,
      ]),
  );
}

export function readRawHtmlCounts(rootDir: string): RawHtmlCounts {
  return Object.assign({}, ...readRawHtmlCountsLists(rootDir).values());
}
