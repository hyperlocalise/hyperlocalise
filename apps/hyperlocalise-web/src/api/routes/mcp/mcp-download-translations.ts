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
import { isErr } from "@/lib/primitives/result/results";
import {
  loadProjectTranslationFileDownload,
  type ProjectTranslationExportOptions,
  type ProjectTranslationFileDownload,
  type ProjectTranslationFileDownloadError,
} from "@/lib/projects/files/project-translation-file-download";

export type McpDownloadTranslationsDetail = {
  filename: string;
  contentType: string;
  locale: string;
  sourcePath: string;
  /** The whole file, or the part that `offset` and `limit` ask for. */
  content: string;
  contentEncoding: "utf8" | "base64";
  /** Characters of the whole content. */
  totalLength: number;
  /** Where the next part starts; null when `content` ends the file. */
  nextOffset: number | null;
  /** PDF block keys that could not fit after wrapping (PDF downloads only). */
  overflowKeys?: string[];
};

export type McpDownloadTranslationsResult =
  | { ok: true; value: McpDownloadTranslationsDetail }
  | { ok: false; error: string; message: string };

/** Pictures and recordings, which an agent cannot use as text and which can be very large. */
const MEDIA_CONTENT_TYPE = /^(?:image|audio|video)\//i;

/** Formats sent as bytes, also when their bytes happen to be valid text. */
const BINARY_CONTENT_TYPE = /pdf|zip|officedocument|msword|ms-excel|ms-powerpoint/i;

const OVERFLOW_KEYS_HEADER = "X-Hyperlocalise-Overflow-Keys";

function encodeContent(file: ProjectTranslationFileDownload, bytes: Uint8Array) {
  if (!BINARY_CONTENT_TYPE.test(file.contentType)) {
    try {
      const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      return { content, contentEncoding: "utf8" as const };
    } catch {
      // Not text after all.
    }
  }
  return { content: Buffer.from(bytes).toString("base64"), contentEncoding: "base64" as const };
}

/** `content` from `offset`, at most `limit` characters, never cutting one emoji in two. */
function contentPart(content: string, offset: number, limit: number | undefined) {
  let end = limit === undefined ? content.length : Math.min(offset + limit, content.length);
  const cutsPair =
    end < content.length && /[\uD800-\uDBFF]/.test(content[end - 1] ?? "") && end > offset;
  if (cutsPair) end += 1;
  return {
    content: content.slice(offset, end),
    totalLength: content.length,
    nextOffset: end < content.length ? end : null,
  };
}

function downloadFailure(error: ProjectTranslationFileDownloadError) {
  switch (error.code) {
    case "source_file_not_found":
      return { error: error.code, message: "Source file not found" };
    case "translations_not_found":
    case "file_variant_not_found":
      return {
        error: "translations_not_found",
        message: "No translations are available for this source file and locale",
      };
    case "translation_file_unavailable":
      return {
        error: error.code,
        message:
          "The file could not be written in its own format. Use export_editor_strings to read its strings.",
      };
    case "file_untranslated":
      return {
        error: error.code,
        message: "No string of this file has a translation in this locale",
      };
    case "skip_untranslated_strings_unsupported":
      return {
        error: error.code,
        message:
          "Untranslated strings can only be left out of JSON and YAML files. Download without skipUntranslatedStrings.",
      };
    case "pdf_script_unsupported":
      return { error: error.code, message: error.message };
    case "export_failed":
      return { error: error.errorCode, message: error.message };
  }
}

/** The file that the app and the public API download, as text or base64 for an agent. */
export async function downloadMcpTranslations(
  input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    locale: string;
    offset?: number;
    limit?: number;
  } & Pick<ProjectTranslationExportOptions, "approvedOnly" | "skipUntranslatedStrings">,
): Promise<McpDownloadTranslationsResult> {
  const { offset = 0, limit, ...request } = input;
  const download = await loadProjectTranslationFileDownload(request);
  if (isErr(download)) {
    return { ok: false, ...downloadFailure(download.error) };
  }

  const file = download.value;
  if (MEDIA_CONTENT_TYPE.test(file.contentType) && !file.contentType.includes("svg")) {
    if (file.content instanceof ReadableStream) {
      await file.content.cancel().catch(() => undefined);
    }
    return {
      ok: false,
      error: "unsupported_binary_download",
      message: "Images, audio and video cannot be downloaded here. Open the file in the app.",
    };
  }

  const bytes = new Uint8Array(await new Response(file.content).arrayBuffer());
  const { content, contentEncoding } = encodeContent(file, bytes);
  const overflowKeys = file.headers[OVERFLOW_KEYS_HEADER]?.split(",");
  return {
    ok: true,
    value: {
      filename: file.filename,
      contentType: file.contentType,
      locale: input.locale,
      sourcePath: input.sourcePath,
      contentEncoding,
      ...contentPart(content, offset, limit),
      ...(overflowKeys ? { overflowKeys } : {}),
    },
  };
}
