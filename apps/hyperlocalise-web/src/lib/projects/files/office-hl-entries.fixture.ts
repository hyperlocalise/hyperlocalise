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
import type { ExtractTranslationFileRequest } from "@/lib/go-svc/go-svc-client.types";
import { readDocxEntries } from "@/lib/translation/ooxml/docx-document";
import { readPptxEntries } from "@/lib/translation/ooxml/pptx-deck";
import { loadXlsxWorkbook, readXlsxEntries } from "@/lib/translation/xlsx/xlsx-workbook";

import type { HlEntriesPayload } from "./hl-entries";

/**
 * A stand-in for go-svc's extract route on an Office file in tests: the app's Office reader,
 * which the OOXML goldens and the Go parser's own tests hold to the same keys, given the request's
 * locales and import settings as `hl entries` is.
 */
export async function officeHlEntries(input: {
  source: Uint8Array;
  request: ExtractTranslationFileRequest;
}): Promise<HlEntriesPayload> {
  const payload: HlEntriesPayload = {};
  if (/\.(?:docx|pptx)$/i.test(input.request.sourcePath)) {
    const read = /\.docx$/i.test(input.request.sourcePath) ? readDocxEntries : readPptxEntries;
    const entries = await read(input.source, {
      altText: input.request.importSettings?.office?.altText,
    });
    if (!entries.ok) {
      throw new Error(`extract_failed: ${entries.error.code}`);
    }
    for (const entry of entries.value) {
      payload[entry.key] = {
        text: entry.text,
        ...(entry.context ? { context: entry.context } : {}),
      };
    }
    return payload;
  }
  if (/\.xlsx$/i.test(input.request.sourcePath)) {
    const workbook = await loadXlsxWorkbook(input.source);
    if (!workbook.ok) {
      throw new Error(`extract_failed: ${workbook.error.code}`);
    }
    // A column mapping picks the source column itself, so the locales are not needed.
    const excel = input.request.importSettings?.excel;
    const entries = excel
      ? readXlsxEntries(workbook.value, null, "", excel)
      : readXlsxEntries(
          workbook.value,
          input.request.sourceLocale ?? null,
          input.request.locale ?? "",
        );
    for (const entry of entries) {
      payload[entry.key] = {
        text: entry.text,
        ...(entry.comment ? { context: entry.comment } : {}),
        ...(entry.maxLength > 0 ? { maxLength: entry.maxLength } : {}),
      };
    }
    return payload;
  }
  throw new Error(
    `officeHlEntries reads only .docx, .pptx and .xlsx, not ${input.request.sourcePath}`,
  );
}
