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

import type { OtaManifestSnapshot, OtaPublicFormat } from "@/lib/database/schema/ota";

import { toComparableSnapshot } from "./release-history";
import { diffOtaRelease } from "./release-review";

const PATH = "strings";

function stored(format: OtaPublicFormat, body: string) {
  const manifest: OtaManifestSnapshot = {
    schema_version: 1,
    timestamp: 1,
    format,
    files: [`/${PATH}`],
    languages: ["fr-FR"],
    language_mapping: {},
    content: { "fr-FR": [`/content/fr-FR/${PATH}`] },
  };
  return { manifest, contents: { "fr-FR": { [PATH]: body } } };
}

function compare(before: Record<string, string>, after: Record<string, string>) {
  const previous = stored("json", JSON.stringify(before));
  const strings = Object.entries(after)
    .map(([name, text]) => `<string name="${name}">${text}</string>`)
    .join("");
  const release = stored("android-xml", `<resources>${strings}</resources>`);
  return diffOtaRelease({
    proposed: toComparableSnapshot(release, previous),
    baseline: { releaseId: "r1", sequence: 1, releasedAt: new Date(0), ...previous },
    sourceLocale: null,
    hasSelection: true,
  }).changes.map(({ key, change, before: from, after: to }) => [key, change, from, to]);
}

describe("comparing a release that moved to Android with the one before it", () => {
  it("does not call a renamed key removed and added", () => {
    expect(compare({ "a.b": "X" }, { a_b: "X" })).toEqual([]);
    expect(compare({ "a.b": "X" }, { a_b: "Z" })).toEqual([["a.b", "updated", "X", "Z"]]);
  });

  it.each([[{ "a.b": "X", a_b: "Y" }], [{ a_b: "Y", "a.b": "X" }]])(
    "matches keys that share a name by their text: %o",
    (before) => {
      expect(compare(before, { a_b: "X" })).toEqual([["a_b", "removed", "Y", null]]);
      expect(compare(before, { a_b: "Y" })).toEqual([["a.b", "removed", "X", null]]);
    },
  );

  it("falls back to the exact key when no text matches", () => {
    expect(compare({ "a.b": "X", a_b: "Y" }, { a_b: "Z" })).toEqual([
      ["a_b", "updated", "Y", "Z"],
      ["a.b", "removed", "X", null],
    ]);
  });
});
