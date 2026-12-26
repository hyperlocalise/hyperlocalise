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

/** Reads a Trados or memoQ file and gives its source text as a plain XLIFF file. */
export async function convertBilingualDocumentStep(input: {
  filename: string;
  content: Buffer;
  sourceLocale: string;
}): Promise<
  { ok: true; xliff: Buffer; sourceTexts: Record<string, string> } | { ok: false; message: string }
> {
  "use step";
  const { bilingualDocumentAsXliff, readBilingualDocument } =
    await import("@/lib/projects/files/bilingual-document");
  const { hlEntriesPayloadToStringMap } = await import("@/lib/projects/files/hl-entries");
  const { PARSER_ERROR_MARKER } = await import("@/lib/projects/files/cli-parser-failure-reason");
  try {
    const { entries } = await readBilingualDocument(input);
    const sourceTexts = hlEntriesPayloadToStringMap(entries);
    const xliff = bilingualDocumentAsXliff({ sourceTexts, sourceLocale: input.sourceLocale });
    return { ok: true, xliff: Buffer.from(xliff, "utf8"), sourceTexts };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const reasonAt = message.indexOf(PARSER_ERROR_MARKER);
    if (reasonAt === -1) throw error;
    const reason = message.slice(reasonAt + PARSER_ERROR_MARKER.length);
    return { ok: false, message: `The file could not be read: ${reason}.` };
  }
}

/** Writes the sandbox's finished XLIFF file into the Trados or memoQ file it was made from. */
export async function renderBilingualDocumentStep(input: {
  sandboxId: string;
  translatedFilename: string;
  filename: string;
  template: Buffer;
  sourceTexts: Record<string, string>;
  sourceLocale: string;
  targetLocale: string;
  approvedKeys: string[];
}): Promise<Buffer> {
  "use step";
  const { readTranslatedFile } = await import("@/lib/translation/sandbox");
  const { renderBilingualDocument } = await import("@/lib/projects/files/bilingual-document");
  const { sandboxId, translatedFilename, ...document } = input;
  const translatedXliff = await readTranslatedFile(sandboxId, translatedFilename);
  return Buffer.from(await renderBilingualDocument({ ...document, translatedXliff }));
}
