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
import { badRequestResponse, JsonContext, notFoundResponse } from "@/api/response.schema";

export function invalidTranslationPayloadResponse(c: JsonContext) {
  return badRequestResponse(c, "invalid_translation_payload");
}

export function localeNotInProjectResponse(c: JsonContext) {
  return badRequestResponse(
    c,
    "locale_not_in_project",
    "The locale is not one of the project's target locales.",
  );
}

export function projectNotFoundResponse(c: JsonContext) {
  return notFoundResponse(c, "project_not_found");
}

export function sourceFileTooLargeResponse(c: JsonContext, maxKeyCount: number) {
  return c.json(
    {
      error: "source_file_too_large",
      message: `Source file exceeds the maximum of ${maxKeyCount} keys`,
    },
    422,
  );
}

export function sourceFileNotFoundResponse(c: JsonContext) {
  return notFoundResponse(c, "source_file_not_found", "Source file not found");
}

export function fileVariantNotFoundResponse(c: JsonContext) {
  return notFoundResponse(
    c,
    "file_variant_not_found",
    "No translated file has been saved for this source file and locale.",
  );
}

/** The translations could not be written into the source file, in its own format. */
export function translationFileUnavailableResponse(c: JsonContext) {
  return c.json(
    {
      error: "translation_file_unavailable",
      message:
        "The translations could not be written into this source file. Upload the source file again, then retry.",
    },
    422,
  );
}

export function translationsNotFoundResponse(c: JsonContext) {
  return notFoundResponse(
    c,
    "translations_not_found",
    "No translations are available for this source file and locale.",
  );
}
