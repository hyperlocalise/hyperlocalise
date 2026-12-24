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
import type { PseudoTranslationOptions } from "@/lib/projects/files/pseudo-translation";
import { basename } from "node:path";

import {
  getLatestRepositorySourceFileVersion,
  getStoredFileContent,
} from "@/lib/file-storage/records";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { foldEditedSegments } from "@/lib/projects/files/segment-edits";
import { loadProjectTranslationsAsPrefilledEntries } from "@/lib/projects/translations/project-translation-service";
import { err, fromThrowableAsync, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { inferSupportedTranslationFileFormat } from "@/lib/translation/file-formats";

const MARKDOWN_CONTENT_TYPE = "text/markdown; charset=utf-8";
const ASCIIDOC_CONTENT_TYPE = "text/asciidoc; charset=utf-8";
const RENDER_TIMEOUT_MS = 30_000;

export type ProjectMarkupTranslationDownload = {
  content: Uint8Array;
  contentType: typeof MARKDOWN_CONTENT_TYPE | typeof ASCIIDOC_CONTENT_TYPE;
  translatedKeyCount: number;
};

export type ProjectMarkupTranslationDownloadError =
  | { code: "source_content_not_found" }
  | { code: "markup_export_failed"; message: string };

/** Error code and message for a failed Markdown, MDX or AsciiDoc download. */
export function markupTranslationDownloadFailure(): {
  code: "markup_export_failed";
  message: string;
} {
  return {
    code: "markup_export_failed",
    message: "Could not write translations into the document.",
  };
}

function markupContentType(sourcePath: string) {
  switch (inferSupportedTranslationFileFormat(sourcePath)) {
    case "markdown":
    case "mdx":
      return MARKDOWN_CONTENT_TYPE;
    case "asciidoc":
      return ASCIIDOC_CONTENT_TYPE;
    default:
      return null;
  }
}

/**
 * Builds the target-locale copy of a Markdown, MDX or AsciiDoc source from its ready
 * translations, written by go-svc into the source file. Untranslated segments keep their
 * source text. Resolves to `null` for other formats and for a file without keyed strings, so
 * callers keep the saved file variant.
 */
export async function loadProjectMarkupTranslationDownload(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  approvedTranslationsOnly?: boolean;
  /** The file's branch; the default branch when left out. */
  branchName?: string | null;
  /** Write a pseudo-translation of the source text instead of the translations. */
  pseudo?: PseudoTranslationOptions;
  signal?: AbortSignal;
}): Promise<
  Result<ProjectMarkupTranslationDownload | null, ProjectMarkupTranslationDownloadError>
> {
  const contentType = markupContentType(input.sourcePath);
  if (!contentType) {
    return ok(null);
  }

  const translations = await loadProjectTranslationsAsPrefilledEntries({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    targetLocale: input.targetLocale,
    readyTranslationsOnly: true,
    approvedTranslationsOnly: input.approvedTranslationsOnly,
    branchName: input.branchName,
    pseudo: input.pseudo,
  });
  if (translations.loadedKeyCount === 0) {
    return ok(null);
  }

  const version = await getLatestRepositorySourceFileVersion({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    branchName: input.branchName,
  });
  if (!version) {
    return err({ code: "source_content_not_found" });
  }

  const stored = await fromThrowableAsync(
    getStoredFileContent({
      organizationId: input.organizationId,
      projectId: input.projectId,
      fileId: version.storedFileId,
    }),
  );
  if (isErr(stored)) {
    return err({ code: "source_content_not_found" });
  }

  const rendered = await fromThrowableAsync(
    (async () => {
      const download = await createGoSvcServerClient().translationFile.render(
        {
          source: stored.value.content,
          request: {
            // The writer picks Markdown, MDX or AsciiDoc by the extension.
            sourcePath: basename(input.sourcePath),
            sourceLocale: "",
            targetLocale: input.targetLocale,
            // Already one value per paragraph, so go-svc has no split segments to join.
            values: foldEditedSegments(translations.prefilled, translations.editedSegmentSources),
            sourceSpans: {},
          },
        },
        { signal: input.signal ?? AbortSignal.timeout(RENDER_TIMEOUT_MS) },
      );
      return new Uint8Array(await download.blob.arrayBuffer());
    })(),
  );
  if (isErr(rendered)) {
    const failure = markupTranslationDownloadFailure();
    return err({ code: failure.code, message: failure.message });
  }

  return ok({
    content: rendered.value,
    contentType,
    translatedKeyCount: translations.translatedKeyCount,
  });
}
