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
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { PARSER_ERROR_MARKER } from "@/lib/projects/files/cli-parser-failure-reason";
import {
  hlEntriesPayloadToStringMap,
  parseHlEntriesJson,
  type HlEntriesPayload,
} from "@/lib/projects/files/hl-entries";
import type { RepositorySourceFileImportSettings } from "@/lib/projects/files/source-file-import-settings-schema";

const TIMEOUT_MS = 60_000;
const HEADER_FOOTER_KEY = /!(?:even-|first-)?(?:header|footer):(?:left|center|right)(?:#[0-9]+)?$/;

/**
 * The strings of a workbook whose import settings the released CLI does not know, as the same JSON
 * `hl entries` writes for other files: the source text, or the `targetLocale` text of a translated
 * copy. As in every other reading of a source, column filters that find no cell are left out, so
 * that a wrong column never empties the file.
 */
export async function readWorkbookStrings(input: {
  content: Uint8Array;
  sourceLocale: string | null;
  targetLocale?: string;
  importSettings: RepositorySourceFileImportSettings;
}): Promise<HlEntriesPayload> {
  const read = async (importSettings: RepositorySourceFileImportSettings) => {
    const entries = await createGoSvcServerClient().translationFile.extract(
      {
        source: new Uint8Array(input.content),
        request: {
          sourcePath: "workbook.xlsx",
          ...(input.sourceLocale ? { sourceLocale: input.sourceLocale } : {}),
          ...((input.targetLocale ?? input.sourceLocale)
            ? { locale: input.targetLocale ?? input.sourceLocale ?? undefined }
            : {}),
          importSettings,
        },
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS) },
    );
    return parseHlEntriesJson(entries);
  };
  try {
    const entries = await read(input.importSettings);
    const hasCells = Object.keys(hlEntriesPayloadToStringMap(entries)).some(
      (key) => !HEADER_FOOTER_KEY.test(key),
    );
    if (hasCells || input.targetLocale) {
      return entries;
    }
    const { headersFooters, skippedSheets } = input.importSettings.excel;
    return await read({
      ...input.importSettings,
      excel: { columns: {}, headersFooters, skippedSheets },
    });
  } catch (error) {
    if (!(error instanceof GoSvcClientError) || error.status !== 422) throw error;
    throw new Error(
      `failed to extract entries for a workbook: ${PARSER_ERROR_MARKER}it is not a valid Excel workbook, or its Import filters do not fit it`,
      { cause: error },
    );
  }
}
