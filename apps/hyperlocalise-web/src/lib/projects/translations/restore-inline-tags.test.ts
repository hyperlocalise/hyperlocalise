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

import { createHash } from "node:crypto";

import { describe, expect, it } from "vite-plus/test";

import { restoreInlineTagPlaceholders } from "./restore-inline-tags";

/** A placeholder as the CLI writes it for the markup at a position. */
function tag(position: number, markup: string) {
  const digest = createHash("sha256").update(`${position}:${markup}`).digest("hex");
  return `\x1eHLMDPH_${digest.slice(0, 12).toUpperCase()}_${position}\x1f`;
}

function restore(source: string, aligned: string, tagged?: string) {
  return restoreInlineTagPlaceholders({
    sourceEntries: { line: source },
    aligned: { line: aligned },
    tagged: tagged === undefined ? {} : { line: tagged },
  }).line;
}

describe("restoreInlineTagPlaceholders", () => {
  const source = `Please ${tag(0, "[")}sign up${tag(1, "](/join)")}.`;
  const aligned = "Merci de vous [inscrire](/join).";

  it("gives a link the CLI's own placeholders back", () => {
    // Both placeholders were printed by `hl entries`.
    const open = "\x1eHLMDPH_8E6DFE8F53EA_0\x1f";
    const close = "\x1eHLMDPH_468FB63F34F9_1\x1f";
    const tagged = `Voir ${open}A${close}.`;
    expect(restore(`See ${open}A${close}.`, "Voir [A](/url-1).", tagged)).toBe(tagged);
  });

  it("keeps each link's own placeholders when a translation changes their order", () => {
    expect(
      restore(
        `First ${tag(0, "[")}A${tag(1, "](/1)")}, then ${tag(2, "[")}B${tag(3, "](/2)")}.`,
        "[B](/2) suit [A](/1).",
        `${tag(0, "[")}B${tag(1, "](/2)")} suit ${tag(2, "[")}A${tag(3, "](/1)")}.`,
      ),
    ).toBe(`${tag(2, "[")}B${tag(3, "](/2)")} suit ${tag(0, "[")}A${tag(1, "](/1)")}.`);
  });

  it("does the same for AsciiDoc links, whose end is the same for each", () => {
    expect(
      restore(
        `${tag(0, "/1[")}A${tag(1, "]")} and ${tag(2, "/2[")}B${tag(3, "]")}`,
        "/2[B] et /1[A]",
        `${tag(0, "/2[")}B${tag(1, "]")} et ${tag(2, "/1[")}A${tag(3, "]")}`,
      ),
    ).toBe(`${tag(2, "/2[")}B${tag(3, "]")} et ${tag(0, "/1[")}A${tag(1, "]")}`);
  });

  it("restores an image inside a link", () => {
    const inside = (text: string) =>
      `${tag(0, "[")}${tag(1, "![")}${text}${tag(2, "](/a.png)")}${tag(3, "](/a)")}`;
    expect(restore(inside("Bag"), "[![Sac](/a.png)](/a)", inside("Sac"))).toBe(inside("Sac"));
  });

  it("keeps the aligned text when the file on its own has another string at the key", () => {
    expect(restore(source, aligned, `Une autre ${tag(0, "[")}phrase${tag(1, "](/join)")}.`)).toBe(
      aligned,
    );
    expect(restore(source, aligned)).toBe(aligned);
  });

  it("keeps the aligned text when its link goes somewhere else", () => {
    const text = "Merci de vous [inscrire](/other).";
    const tagged = `Merci de vous ${tag(0, "[")}inscrire${tag(1, "](/other)")}.`;
    expect(restore(source, text, tagged)).toBe(text);
  });
});
