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

import { describe, expect, it } from "vite-plus/test";

import { adaptMemoryTranslation, withoutSwappableParts } from "./adapt-memory-translation";

/** The cases of the Go twin, so the two cannot drift apart. */
const cases = JSON.parse(
  readFileSync(
    new URL("../../../../../internal/i18n/memoryadapt/testdata/cases.json", import.meta.url),
    "utf8",
  ),
) as {
  name: string;
  source: string;
  entrySource: string;
  entryTarget: string;
  adapted: string | null;
}[];

describe("adaptMemoryTranslation", () => {
  it.each(cases)("$name", ({ source, entrySource, entryTarget, adapted }) => {
    expect(adaptMemoryTranslation({ source, entrySource, entryTarget })).toBe(adapted);
  });
});

describe("withoutSwappableParts", () => {
  it.each([
    ["<b>Save</b> 12 files for {name}", ["Save", "files", "for"]],
    ["Open https://example.com/a now", ["Open", "now"]],
    ["2027", ["2027"]],
    ["{name}", ["{name}"]],
    ["{n, plural, other {# files}}", ["{n,", "plural,", "other", "{#", "files}}"]],
  ])("keeps the words of %s", (text, words) => {
    expect(withoutSwappableParts(text).trim().split(/\s+/)).toEqual(words);
  });
});
