"use client";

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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { isExternalHttpUrl, isHttpOrHttpsUrl } from "./link-url";

describe("link-url", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("accepts only http and https link URLs", () => {
    expect(isHttpOrHttpsUrl("https://example.com/path")).toBe(true);
    expect(isHttpOrHttpsUrl("http://example.com")).toBe(true);
    expect(isHttpOrHttpsUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpOrHttpsUrl("data:text/html,hi")).toBe(false);
    expect(isHttpOrHttpsUrl("/relative/path")).toBe(false);
    expect(isHttpOrHttpsUrl("not a url")).toBe(false);
    expect(isHttpOrHttpsUrl("")).toBe(false);
  });

  it("treats same-origin http(s) links as internal and others as external", () => {
    vi.stubGlobal("window", {
      location: { origin: "https://app.hyperlocalise.test" },
    });

    expect(isExternalHttpUrl("https://app.hyperlocalise.test/org/acme/issues")).toBe(false);
    expect(isExternalHttpUrl("https://tracker.example.com/ABC-1")).toBe(true);
    expect(isExternalHttpUrl("javascript:alert(1)")).toBe(false);
  });

  it("returns false for external checks when window is unavailable", () => {
    vi.stubGlobal("window", undefined);
    expect(isExternalHttpUrl("https://tracker.example.com/ABC-1")).toBe(false);
  });
});
