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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const readTranslatedFile = vi.hoisted(() => vi.fn());
vi.mock("@/lib/translation/sandbox", () => ({ readTranslatedFile }));

import { readDocxEntries } from "@/lib/translation/ooxml/docx-document";
import { ooxmlFixture } from "@/lib/translation/ooxml/ooxml.fixture";
import { readPptxEntries } from "@/lib/translation/ooxml/pptx-deck";

import { officeHlSourceFilename, renderOfficeTranslationStep } from "./file-translation-office";
import { workbookHlSourceContent } from "./file-translation-workbook";

beforeEach(() => {
  readTranslatedFile.mockReset();
});

describe("officeHlSourceFilename", () => {
  it("is named after the file", () => {
    expect(officeHlSourceFilename("Launch.PPTX")).toBe("Launch.json");
    expect(officeHlSourceFilename("guide.v2.docx")).toBe("guide.v2.json");
    expect(officeHlSourceFilename("guide")).toBe("guide.json");
  });
});

describe("renderOfficeTranslationStep", () => {
  it.each([
    ["docx-alt-text", "guide.docx", readDocxEntries],
    ["pptx-alt-text", "deck.pptx", readPptxEntries],
  ] as const)(
    "writes texts and descriptions of %s, and leaves out strings without a translation",
    async (fixture, sourcePath, read) => {
      const template = Buffer.from(await ooxmlFixture(fixture));
      const texts = async (content: Uint8Array) => {
        const entries = await read(content, { altText: true });
        if (!entries.ok) throw new Error(entries.error.code);
        return Object.fromEntries(entries.value.map(({ key, text }) => [key, text]));
      };
      const source = await texts(template);
      const translated = Object.fromEntries(
        Object.entries(source).map(([key, text]) => [key, `De ${text}`]),
      );
      const untranslated = Object.keys(source).find((key) => key.includes("#alt:"))!;
      readTranslatedFile.mockResolvedValue(Buffer.from(workbookHlSourceContent(translated)));

      const content = await renderOfficeTranslationStep({
        sandboxId: "sandbox",
        valuesFilename: "file.de.json",
        template,
        sourcePath,
        untranslatedKeys: [untranslated],
        targetLocale: "de-DE",
      });

      expect(await texts(content)).toEqual({ ...translated, [untranslated]: source[untranslated] });
    },
  );

  it("fails when the file cannot be written", async () => {
    readTranslatedFile.mockResolvedValue(Buffer.from("{}"));
    await expect(
      renderOfficeTranslationStep({
        sandboxId: "sandbox",
        valuesFilename: "file.de.json",
        template: Buffer.from("not a file"),
        sourcePath: "guide.docx",
        untranslatedKeys: [],
        targetLocale: "de-DE",
      }),
    ).rejects.toThrow("failed to write the translated Office file");
  });
});
