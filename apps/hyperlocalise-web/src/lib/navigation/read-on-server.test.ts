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

import { describe, expect, it } from "vite-plus/test";

import { isReadOnServer } from "./read-on-server";

const appFolder = join(process.cwd(), "src/app/[lang]/(authenticated)");

describe("isReadOnServer", () => {
  it.each([
    ["/en/org/acme/settings/account#notifications", true],
    ["/org/acme/projects/p1/jobs/j1/strings?file=a", true],
    ["/en/org/acme/automations/visual-workflows/w1", true],
    ["/en/org/acme/automations/visual-workflows", false],
    ["/en/org/acme/projects/p1/strings", false],
    ["/en/org/acme/projects", false],
  ])("says for %s: %s", (href, expected) => {
    expect(isReadOnServer(href)).toBe(expected);
  });

  it("names exactly the pages that the browser is told not to keep", () => {
    const pages = readdirSync(appFolder, { recursive: true, encoding: "utf8" }).filter((file) =>
      /(^|[\\/])page\.tsx$/.test(file),
    );
    expect(pages.length).toBeGreaterThan(50);
    for (const page of pages) {
      const isNotKept = readFileSync(join(appFolder, page), "utf8").includes(
        "export const unstable_dynamicStaleTime = 0",
      );
      const route = `/${page.replaceAll("\\", "/").replace(/\/page\.tsx$/, "")}`;
      expect([route, isReadOnServer(route)]).toEqual([route, isNotKept]);
    }
  });
});
