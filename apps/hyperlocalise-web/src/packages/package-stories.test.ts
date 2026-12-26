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
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

const packagesDir = fileURLToPath(new URL(".", import.meta.url));

const foldersIn = (dir: string) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

/** Each package with its area in front, such as `jobs/tracking-jobs`. */
const packages = foldersIn(packagesDir).flatMap((area) =>
  foldersIn(join(packagesDir, area)).map((name) => `${area}/${name}`),
);

describe.each(packages)("%s", (name) => {
  it("has a story for every public component", () => {
    const files = readdirSync(join(packagesDir, name)).filter((file) => file.endsWith(".tsx"));
    const read = (file: string) => readFileSync(join(packagesDir, name, file), "utf8");
    const stories = files.filter((file) => file.endsWith(".stories.tsx")).map(read);
    const missing = files
      .filter((file) => !/\.(stories|test)\.tsx$/.test(file))
      .flatMap((file) =>
        [...read(file).matchAll(/^export (?:function|const) ([A-Z][a-z]\w*)/gm)].map(
          (match) => match[1]!,
        ),
      )
      .filter((component) => !stories.some((story) => story.includes(`<${component}`)))
      // A story file can also render its component from `meta`.
      .filter(
        (component) =>
          !stories.some((story) => new RegExp(`component: ${component}\\b`).test(story)),
      );

    expect(missing).toEqual([]);
  });
});
