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
import { describe, expect, it } from "vite-plus/test";

import { lint } from "../test/lint.ts";

const rule = "require-plural";

const message = (text: string) => `const a = { defaultMessage: ${JSON.stringify(text)} };`;

describe("hyperlocalise/require-plural", () => {
  it.each([
    "{count, plural, one {# file} other {# files}}",
    "{count} selected",
    "+{count} more",
    "{done} of {total} files uploaded",
    "{count} due this week",
    "{count} added to projects",
    "{count} in progress",
    "{count} or more languages",
    "{name} files",
  ])("allows %s", (text) => {
    expect(lint(rule, message(text))).toEqual([]);
  });

  it.each([
    "{count} files",
    "{count, number} preview rows",
    "{fileCount}+ files",
    "Last {days} days",
    "Split between {count} people",
  ])("reports %s", (text) => {
    expect(lint(rule, message(text))).toHaveLength(1);
  });

  it("reports a message written in JSX", () => {
    expect(
      lint(
        rule,
        `const a = <FormattedMessage defaultMessage="{count} files" values={{ count }} />;`,
      ),
    ).toHaveLength(1);
  });
});
