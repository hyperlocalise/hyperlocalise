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

import { baselineVersion } from "./comparing-versions.fixture";
import { promptChanges } from "./winning-prompt";

const plain = { styleGuide: "Be friendly.", examples: false };
const against = (candidate: Partial<typeof baselineVersion>, baseline = baselineVersion) => ({
  baseline,
  candidate: { ...baselineVersion, ...candidate },
});

describe("using the prompt that won", () => {
  it("adds its instructions to the style guide, for its language", () => {
    const won = against({ instructions: " Say du. " });
    const changes = promptChanges(plain, won, "de-DE");
    expect(changes).toEqual({
      styleGuide: "Be friendly.\n\nOnly when translating into de-DE:\nSay du.",
    });
    expect(promptChanges({ ...plain, styleGuide: "" }, won, "de-DE")).toEqual({
      styleGuide: "Only when translating into de-DE:\nSay du.",
    });
    // Once it is used there is nothing left to change.
    expect(promptChanges({ ...plain, ...changes }, won, "de-DE")).toEqual({});
    expect(promptChanges({ ...plain, styleGuide: "Always say  du." }, won, "de-DE")).toEqual({
      styleGuide: "Always say  du.\n\nOnly when translating into de-DE:\nSay du.",
    });
    expect(promptChanges({ ...plain, styleGuide: "Be kind. Say\ndu." }, won, "de-DE")).toEqual({});
    // Another language may have the same ones.
    expect(promptChanges({ ...plain, ...changes }, won, "nl-NL")).toEqual({
      styleGuide: `${changes?.styleGuide}\n\nOnly when translating into nl-NL:\nSay du.`,
    });
  });

  it("sends examples as the winner did", () => {
    const three = { ...baselineVersion, exampleCount: 3 };
    expect(promptChanges(plain, against(three), "de-DE")).toEqual({ examples: true });
    const without = against({}, three);
    expect(promptChanges({ ...plain, examples: true }, without, "de-DE")).toEqual({
      examples: false,
    });
    // Neither version had any.
    expect(promptChanges({ ...plain, examples: true }, against({}), "de-DE")).toEqual({});
  });

  it("isn't possible with a prompt in place of ours", () => {
    expect(promptChanges(plain, against({ basePrompt: "Translate." }), "de-DE")).toBeNull();
  });
});
