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

import type { StringTranslationGeneratorInput } from "./domain";
import { describeStringScreenshot, stringTranslationPrompt } from "./generation";

const base: StringTranslationGeneratorInput = {
  projectName: "Shop",
  projectTranslationContext: "",
  jobInput: {
    sourceText: "Save",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
  } as StringTranslationGeneratorInput["jobInput"],
};

describe("stringTranslationPrompt", () => {
  it("sends text alone when the string has no screenshot", () => {
    const prompt = stringTranslationPrompt(base);
    expect(prompt).toEqual({ prompt: expect.stringContaining("Source text:\n\nSave") });
    expect(JSON.stringify(prompt)).not.toContain("screenshot");
  });

  it("attaches the screenshot and says where the string sits", () => {
    const data = new Uint8Array([1, 2, 3]);
    const prompt = stringTranslationPrompt({
      ...base,
      visualContext: {
        data,
        mediaType: "image/png",
        marker: { left: 12.345, top: 80, width: 20, height: 5 },
        figmaFrame: "Checkout",
      },
    });
    if (!("messages" in prompt)) throw new Error("expected messages");
    const [message] = prompt.messages;
    expect(message?.role).toBe("user");
    expect(message?.content).toEqual([
      { type: "text", text: expect.stringContaining("Source text:\n\nSave") },
      { type: "image", image: data, mediaType: "image/png" },
    ]);
    const text = (message?.content as Array<{ text?: string }>)[0]!.text!;
    expect(text).toContain('Figma frame "Checkout"');
    expect(text).toContain("12.3% from the left and 80% from the top");
  });
});

describe("describeStringScreenshot", () => {
  it("says when the string's place is not marked", () => {
    expect(
      describeStringScreenshot({
        data: new Uint8Array(),
        mediaType: "image/jpeg",
        marker: null,
        figmaFrame: null,
      }),
    ).toContain("Its place on the screen is not marked.");
  });
});
