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
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { err, fromThrowableAsync, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { inferSupportedOfficeTranslationFileFormat } from "@/lib/translation/file-formats";
import { sandboxEntriesLocaleOptions } from "@/lib/translation/sandbox-cli-release";

import { parseHlEntriesJson } from "./hl-entries";
import { applyIngestKeyLayout } from "./ingest-key-layout";
import { jsonCliImportSettings } from "./json-import-settings-cli";
import type { RepositorySourceFileImportSettings } from "./source-file-import-settings-schema";

const EXTRACT_TIMEOUT_MS = 30_000;

/**
 * `read_failed`: the file cannot be read as its format, so ingest could not read it either.
 * `reader_unavailable`: go-svc did not answer (unreachable, timed out, or failed itself), which
 * says nothing about the file; reading it again later may work.
 */
export type IngestSourceTextsError = { code: "read_failed" } | { code: "reader_unavailable" };

/** go-svc's answers about the file itself: unreadable, too large, or bad segmentation rules. */
const FILE_REFUSAL_STATUSES: ReadonlySet<number> = new Set([400, 413, 422]);

function extractFailure(cause: unknown): IngestSourceTextsError {
  return cause instanceof GoSvcClientError &&
    cause.status !== null &&
    FILE_REFUSAL_STATUSES.has(cause.status)
    ? { code: "read_failed" }
    : { code: "reader_unavailable" };
}

/**
 * Each string of a file, by key, as ingest would store it when the sandbox reads the file: go-svc
 * reads it with the parser the sandbox's `hl entries` runs, given `request`'s options, and the
 * app keys the result as ingest does (`applyIngestKeyLayout`) through `importSettings`.
 */
export async function readIngestSourceTexts(input: {
  sourcePath: string;
  content: Uint8Array;
  importSettings: RepositorySourceFileImportSettings | null | undefined;
  request?: Omit<ExtractTranslationFileRequest, "sourcePath">;
}): Promise<Result<Record<string, string>, IngestSourceTextsError>> {
  const extracted = await fromThrowableAsync(
    createGoSvcServerClient().translationFile.extract(
      {
        source: new Uint8Array(input.content),
        request: {
          ...input.request,
          sourcePath: input.sourcePath,
          // A JSON file's Import filters are applied by the parser, as ingest's `hl entries` does.
          ...importSettingsForExtract(input.sourcePath, input.importSettings),
        },
      },
      { signal: AbortSignal.timeout(EXTRACT_TIMEOUT_MS) },
    ),
  );
  if (isErr(extracted)) {
    return err(extractFailure(extracted.error));
  }

  const entries = await fromThrowableAsync(
    (async () =>
      applyIngestKeyLayout(parseHlEntriesJson(extracted.value), {
        sourcePath: input.sourcePath,
        sourceContent: input.content,
        importSettings: input.importSettings ?? undefined,
      }))(),
  );
  if (isErr(entries)) {
    return err({ code: "read_failed" });
  }
  return ok(Object.fromEntries(entries.value.map((entry) => [entry.key, entry.text])));
}

function importSettingsForExtract(
  sourcePath: string,
  importSettings: RepositorySourceFileImportSettings | null | undefined,
): { importSettings: NonNullable<ReturnType<typeof jsonCliImportSettings>> } | null {
  const settings = jsonCliImportSettings(sourcePath, importSettings);
  return settings ? { importSettings: settings } : null;
}

/**
 * Each string of a `.docx` or `.xlsx` file, by key, as ingest stores it when the sandbox CLI
 * parses Office, for a project whose source locale is `sourceLocale`. Ingest gives `hl entries`
 * no segmentation for Office files, and the source locale only for a workbook, which picks the
 * source column of a multilingual sheet. A workbook with import settings is then read again
 * without a source locale, inside `applyIngestKeyLayout`, as ingest does.
 */
export async function readOfficeIngestSourceTexts(input: {
  sourcePath: string;
  content: Uint8Array;
  sourceLocale: string | null;
  importSettings: RepositorySourceFileImportSettings | null | undefined;
}): Promise<Result<Record<string, string>, IngestSourceTextsError>> {
  const format = inferSupportedOfficeTranslationFileFormat(input.sourcePath);
  // The CLI never reads `.xls`; such a file is sent and read as `.xlsx`.
  if (format !== "docx" && format !== "xlsx") {
    return err({ code: "read_failed" });
  }
  return readIngestSourceTexts({
    sourcePath: input.sourcePath,
    content: input.content,
    importSettings: input.importSettings,
    request: sandboxEntriesLocaleOptions(input.sourcePath, input.sourceLocale),
  });
}
