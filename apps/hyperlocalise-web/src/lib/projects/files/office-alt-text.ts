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
import { parseHlEntriesJson, type HlEntriesPayload } from "@/lib/projects/files/hl-entries";
import type { RepositorySourceFileImportSettings } from "@/lib/projects/files/source-file-import-settings-schema";

const TIMEOUT_MS = 60_000;

/**
 * The strings of a Word or PowerPoint file with its picture descriptions, the same JSON
 * `hl entries` writes for other files. A translated copy is read the same way as its source.
 */
export async function readOfficeWithAltText(input: {
  content: Uint8Array;
  sourcePath: string;
  importSettings: RepositorySourceFileImportSettings;
}): Promise<HlEntriesPayload> {
  try {
    const entries = await createGoSvcServerClient().translationFile.extract(
      {
        source: new Uint8Array(input.content),
        request: { sourcePath: input.sourcePath, importSettings: input.importSettings },
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS) },
    );
    return parseHlEntriesJson(entries);
  } catch (error) {
    if (!(error instanceof GoSvcClientError) || error.status !== 422) throw error;
    throw new Error(
      `failed to extract entries for an Office file: ${PARSER_ERROR_MARKER}it is not a valid Word or PowerPoint file`,
      { cause: error },
    );
  }
}
