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

import { parseZendeskSubdomain, zendeskBaseUrl } from "./zendesk-subdomain";

describe("parseZendeskSubdomain", () => {
  it.each([
    ["acme", "acme"],
    [" Acme-Help ", "acme-help"],
    ["acme.zendesk.com", "acme"],
    ["https://acme.zendesk.com/hc/en-us?x=1", "acme"],
  ])("reads %s", (input, expected) => {
    expect(parseZendeskSubdomain(input)).toBe(expected);
  });

  it.each([
    "",
    "help.acme.com",
    "acme.zendesk.com.evil.test",
    "https://evil.test/acme.zendesk.com",
    "user@acme",
    "acme:8080",
    "-acme",
    "a".repeat(64),
  ])("refuses %s", (input) => {
    expect(parseZendeskSubdomain(input)).toBeNull();
  });
});

describe("zendeskBaseUrl", () => {
  it("never builds an address outside zendesk.com", () => {
    expect(zendeskBaseUrl("acme")).toBe("https://acme.zendesk.com");
    expect(() => zendeskBaseUrl("evil.test/")).toThrow("zendesk_invalid_subdomain");
  });
});
