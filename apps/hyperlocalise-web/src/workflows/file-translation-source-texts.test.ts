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

import { sourceContainsTerm } from "@/lib/glossary/validate-glossary-terms-in-translation";

import {
  FILE_GUIDELINE_SOURCE_MAX_CHARS,
  fileTranslationJobContext,
  resolveFileTranslationSourceTexts,
} from "./file-translation-source-texts";

describe("resolveFileTranslationSourceTexts", () => {
  it("keeps a late glossary term on the full source after guideline truncation", () => {
    const lateTerm = "BrandNameOnlyAfterCap";
    // Glossary terms match whole words, so the term follows a space.
    const source = `${"a".repeat(FILE_GUIDELINE_SOURCE_MAX_CHARS - 1)} ${lateTerm}`;
    const { glossarySourceText, guidelineSourceText } = resolveFileTranslationSourceTexts(source);

    expect(guidelineSourceText).toHaveLength(FILE_GUIDELINE_SOURCE_MAX_CHARS);
    expect(guidelineSourceText.includes(lateTerm)).toBe(false);
    expect(
      sourceContainsTerm(glossarySourceText, { sourceTerm: lateTerm, caseSensitive: true }),
    ).toBe(true);
  });

  it("finds a glossary term in the bytes a workflow hands to its step", () => {
    const source = '{"title":"Open the workspace – ワークスペース"}';
    const { glossarySourceText, guidelineSourceText } = resolveFileTranslationSourceTexts(
      new Uint8Array(Buffer.from(source)),
    );

    expect(guidelineSourceText).toBe(source);
    expect(
      sourceContainsTerm(glossarySourceText, { sourceTerm: "workspace", caseSensitive: false }),
    ).toBe(true);
  });

  it("leaves short sources unchanged for both uses", () => {
    const source = "Keep the brand name Checkout.";
    expect(resolveFileTranslationSourceTexts(source)).toEqual({
      glossarySourceText: source,
      guidelineSourceText: source,
    });
  });
});

describe("fileTranslationJobContext", () => {
  it("gives the agent the whole description of the job", () => {
    const description = `# Autumn launch\n${"Keep the tone calm. ".repeat(900)}`.trim();
    expect(fileTranslationJobContext({ title: "Launch", description })).toBe(description);
  });

  it("adds the context set through the API, once", () => {
    expect(fileTranslationJobContext({ description: "Checkout.", context: "Formal." })).toBe(
      "Checkout.\n\nFormal.",
    );
    expect(fileTranslationJobContext({ description: "Checkout.", context: " Checkout. " })).toBe(
      "Checkout.",
    );
  });

  it("is empty when nobody wrote any", () => {
    expect(fileTranslationJobContext(undefined)).toBeNull();
    expect(fileTranslationJobContext({ title: "Launch", description: "  " })).toBeNull();
  });
});
