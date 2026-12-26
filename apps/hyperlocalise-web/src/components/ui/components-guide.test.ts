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
import { existsSync, globSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

const appDir = fileURLToPath(new URL("../../../", import.meta.url));
const guide = readFileSync(path.join(appDir, "COMPONENTS.md"), "utf8");
const links = [...guide.matchAll(/\]\(([^)\s]+)\)/g)].map(([, target]) => target);

const NOT_A_COMPONENT = /\.(stories|story-view|test|browser)\.tsx$/;

describe("COMPONENTS.md", () => {
  it("lists every component in components/ui", () => {
    const components = globSync("src/components/ui/**/*.tsx", { cwd: appDir })
      .map((file) => file.split(path.sep).join("/"))
      .filter((file) => !NOT_A_COMPONENT.test(file));

    expect(components).not.toHaveLength(0);
    // Add a row for each file named here, or list it under "Not for features".
    expect(components.filter((file) => !links.includes(file))).toEqual([]);
  });

  it("links only to files that exist", () => {
    expect(links.filter((target) => !existsSync(path.join(appDir, target)))).toEqual([]);
  });
});
