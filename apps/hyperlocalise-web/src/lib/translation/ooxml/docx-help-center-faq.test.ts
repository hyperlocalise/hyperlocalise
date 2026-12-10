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
import { join } from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { isErr } from "@/lib/primitives/result/results";

import { readDocxEntries } from "./docx-document";
import type { OoxmlEntry } from "./ooxml-paragraph";
import { OOXML_FIXTURE_DIR } from "./ooxml.fixture";

// Office ingest reads uploads with this reader, so it must find the same repeated paragraphs
// as the Go parser in docx_help_center_faq_test.go. The fixtures are a 54-paragraph help-center
// FAQ written in Chinese and translated into English, whose English copies carry the run
// leftovers of a Chinese-origin document.
const REPEATS = [
  [3, 11, 18, 31],
  [4, 12, 19, 25],
  [5, 13, 20, 26],
  [6, 14, 21, 27],
  [7, 15, 22, 28],
];

function repetitionIdentity(entry: OoxmlEntry): string {
  const tags = Object.entries(entry.inlineTags ?? {}).toSorted(([a], [b]) => (a < b ? -1 : 1));
  return [entry.text, ...tags.map(([name, tag]) => `${name}=${tag}`)].join("\x1f");
}

async function readFixture(locale: string): Promise<Map<number, OoxmlEntry>> {
  const content = readFileSync(join(OOXML_FIXTURE_DIR, `docx-help-center-faq.${locale}.docx`));
  const entries = await readDocxEntries(new Uint8Array(content));
  if (isErr(entries)) throw new Error(entries.error.code);
  return new Map(entries.value.map((entry) => [Number(entry.key.split("#")[1]), entry]));
}

describe.each(["zh", "en"])("help-center FAQ (%s)", (locale) => {
  it("finds the same repeated paragraphs as the Go parser", async () => {
    const entries = await readFixture(locale);
    expect(entries.size).toBe(53);
    expect(entries.has(8)).toBe(false);

    const groups = new Map<string, number[]>();
    for (const [index, entry] of entries) {
      const identity = repetitionIdentity(entry);
      groups.set(identity, [...(groups.get(identity) ?? []), index]);
    }
    const repeated = [...groups.values()]
      .filter((indexes) => indexes.length > 1)
      .map((indexes) => indexes.toSorted((a, b) => a - b))
      .toSorted((a, b) => a[0]! - b[0]!);
    expect(repeated).toEqual(REPEATS);
  });

  it("tags bold labels as <b> and never tags invisible formatting", async () => {
    const entries = await readFixture(locale);
    for (const index of REPEATS.slice(2).flat()) {
      expect(entries.get(index)?.inlineTags).toEqual({
        HLOXPH_6F30_0: "<b>",
        HLOXPH_6330_1: "</b>",
      });
    }
    for (const entry of entries.values()) {
      for (const tag of Object.values(entry.inlineTags ?? {})) {
        expect(tag).not.toMatch(/lang|hint|noProof/);
      }
    }
  });
});
