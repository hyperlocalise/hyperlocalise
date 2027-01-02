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

import { livePreviewUrl, readLivePreviewSites } from "./live-preview-sites";

describe("livePreviewUrl", () => {
  it("puts the language in the address", () => {
    expect(livePreviewUrl("https://staging.example.com/{locale}/?l={locale}", "pt-BR")?.href).toBe(
      "https://staging.example.com/pt-BR/?l=pt-BR",
    );
    expect(livePreviewUrl("javascript:alert(1)", "fr")).toBeNull();
    expect(livePreviewUrl("staging", "fr")).toBeNull();
  });
});

describe("readLivePreviewSites", () => {
  it("reads one address per line, without blank and repeated ones", () => {
    expect(
      readLivePreviewSites(
        " https://staging.example.com/{locale} \n\nhttp://localhost:3000\nhttp://localhost:3000",
      ),
    ).toEqual({
      sites: ["https://staging.example.com/{locale}", "http://localhost:3000"],
      invalidLines: [],
      tooMany: false,
    });
  });

  it.each([
    "https://münchen-staging.example/{locale}",
    "https://例え.テスト",
    "https://ab--cd.example",
    "https://[2001:db8::1]:8443",
    "http://[::1]:3000",
  ])("allows %s", (site) => {
    expect(readLivePreviewSites(site)).toEqual({
      sites: [site],
      invalidLines: [],
      tooMany: false,
    });
  });

  it.each([
    "staging.example.com",
    "http://staging.example.com",
    "https://{locale}.example.com",
    "https://*.example.com",
    "https://my_site.example",
    "https://user:secret@staging.example.com",
    "javascript:alert(1)",
  ])("points at the line with %s", (site) => {
    expect(readLivePreviewSites(`https://ok.example.com\n${site}`).invalidLines).toEqual([2]);
  });

  it("allows ten", () => {
    const lines = Array.from({ length: 11 }, (_, index) => `https://s${index}.example.com`);
    expect(readLivePreviewSites(lines.slice(1).join("\n")).tooMany).toBe(false);
    expect(readLivePreviewSites(lines.join("\n")).tooMany).toBe(true);
  });
});
