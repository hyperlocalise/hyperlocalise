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

import { parseEmails } from "./parse-emails";

describe("parseEmails", () => {
  it("reads one address", () => {
    expect(parseEmails(" mina@example.com ")).toEqual({
      emails: ["mina@example.com"],
      invalid: [],
    });
  });

  it("reads a list pasted from anywhere, each address once", () => {
    expect(
      parseEmails(
        'mina@example.com, otto@example.com;lee@example.com\nAleksandra Wiśniewska <a.w@example.com>, "Fitzgerald" <b.f@example.com> MINA@example.com jo@example.com',
      ).emails,
    ).toEqual([
      "mina@example.com",
      "otto@example.com",
      "lee@example.com",
      "a.w@example.com",
      "b.f@example.com",
    ]);
    expect(parseEmails("mina@example.com MINA@example.com jo@example.com").emails).toEqual([
      "mina@example.com",
      "jo@example.com",
    ]);
  });

  it("keeps what isn't an address", () => {
    expect(parseEmails("mina@, otto@example.com, lee")).toEqual({
      emails: ["otto@example.com"],
      invalid: ["mina@", "lee"],
    });
    expect(parseEmails("  \n , ")).toEqual({ emails: [], invalid: [] });
  });
});
