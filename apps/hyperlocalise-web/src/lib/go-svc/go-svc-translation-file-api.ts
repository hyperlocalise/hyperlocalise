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
import type {
  ExtractTranslationFileRequest,
  GoSvcRequestOptions,
  ReadTranslationFileResponse,
  RenderTranslationFileRequest,
} from "./go-svc-client.types";
import type { GoSvcRequest } from "./go-svc-request";

export class GoSvcTranslationFileApi {
  constructor(private readonly request: GoSvcRequest) {}

  /** Writes translations into a source file and returns it in the source file's format. */
  render(
    input: { source: Uint8Array; request: RenderTranslationFileRequest },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.download("/internal/translation-files/render", {
      method: "POST",
      body: translationFileForm(input.source, input.request),
      ...options,
    });
  }

  /**
   * Reads a source file as ingest's `hl entries` does: the `hl entries` JSON of each key. Pass
   * the result to `parseHlEntriesJson`.
   */
  async extract(
    input: { source: Uint8Array; request: ExtractTranslationFileRequest },
    options: GoSvcRequestOptions = {},
  ): Promise<unknown> {
    return (await this.read(input, options)).entries;
  }

  /** {@link extract}, with the translations and locks that a Trados or memoQ file holds. */
  async read(
    input: { source: Uint8Array; request: ExtractTranslationFileRequest },
    options: GoSvcRequestOptions = {},
  ): Promise<ReadTranslationFileResponse> {
    const body = await this.request.json<Partial<ReadTranslationFileResponse> | null>(
      "/internal/translation-files/extract",
      { method: "POST", body: translationFileForm(input.source, input.request), ...options },
    );
    return { ...body, entries: body?.entries ?? {} };
  }
}

function translationFileForm(source: Uint8Array, request: object): FormData {
  const form = new FormData();
  form.set("request", JSON.stringify(request));
  form.set(
    "source",
    new Blob([Buffer.from(source)], { type: "application/octet-stream" }),
    "source",
  );
  return form;
}
