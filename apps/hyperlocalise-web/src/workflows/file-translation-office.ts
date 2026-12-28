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
import type { HlEntriesPayload } from "@/lib/projects/files/hl-entries";
import type { CliImportSettings } from "@/lib/projects/files/import-settings-cli";

import { parseWorkbookHlOutputValues } from "./file-translation-workbook";

/**
 * The released CLI does not read picture descriptions. As with a workbook's page headers, it
 * translates a JSON copy of the file's strings (`workbookHlSourceContent`), and the file is
 * written from its output afterwards.
 */
export function officeHlSourceFilename(officeFilename: string): string {
  return officeFilename.replace(/(?:\.(?:docx|pptx))?$/i, ".json");
}

/** Reads a Word or PowerPoint file's strings with its picture descriptions. */
export async function readOfficeWithAltTextStep(input: {
  content: Buffer;
  sourcePath: string;
  importSettings: CliImportSettings;
}): Promise<HlEntriesPayload> {
  "use step";
  const { readOfficeWithAltText } = await import("@/lib/projects/files/office-alt-text");
  return readOfficeWithAltText(input);
}

/** Writes one language's `hl run` JSON output into a copy of the Word or PowerPoint file. */
export async function renderOfficeTranslationStep(input: {
  sandboxId: string;
  valuesFilename: string;
  template: Buffer;
  sourcePath: string;
  /** Strings without a translation. The output holds their source text. */
  untranslatedKeys: string[];
  targetLocale: string;
}): Promise<Buffer> {
  "use step";
  const { readTranslatedFile } = await import("@/lib/translation/sandbox");
  const values = parseWorkbookHlOutputValues(
    await readTranslatedFile(input.sandboxId, input.valuesFilename),
  );
  for (const key of input.untranslatedKeys) delete values[key];
  const options = { targetLocale: input.targetLocale };
  let file;
  if (/\.pptx$/i.test(input.sourcePath)) {
    const { applyPptxTranslations } = await import("@/lib/translation/ooxml/pptx-deck");
    file = await applyPptxTranslations(input.template, values, options);
  } else {
    const { applyDocxTranslations } = await import("@/lib/translation/ooxml/docx-document");
    file = await applyDocxTranslations(input.template, values, options);
  }
  if (!file.ok) {
    throw new Error(`failed to write the translated Office file: ${file.error.code}`);
  }
  return Buffer.from(file.value);
}
