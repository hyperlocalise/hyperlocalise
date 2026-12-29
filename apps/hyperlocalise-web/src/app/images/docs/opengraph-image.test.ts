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
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vite-plus/test";

import { SITE_URL } from "@/lib/seo/site-url";
import { config } from "@/proxy";

vi.mock("@workos-inc/authkit-nextjs", () => ({ authkitProxy: () => vi.fn() }));

const appFolder = path.join(import.meta.dirname, "../..");
const repositoryFolder = path.join(appFolder, "../../../..");

describe("docs share image", () => {
  const folderPath = path.relative(appFolder, import.meta.dirname).replaceAll(path.sep, "/");
  const pathname = `/${folderPath}/opengraph-image`;

  it("is served at the address the docs name", () => {
    const docs = JSON.parse(readFileSync(path.join(repositoryFolder, "docs/docs.json"), "utf8"));

    expect(docs.seo.metatags["og:image"]).toBe(`${SITE_URL}${pathname}`);
    // Next.js adds a generated code to the address when a folder on the way is a `(group)`.
    expect(pathname).not.toMatch(/[(@]/);
  });

  it("is not read as a language by the proxy", () => {
    for (const matcher of config.matcher) {
      expect(new RegExp(`^${matcher.replace("/:path*", "(/.*)?")}$`).test(pathname)).toBe(false);
    }
  });
});
