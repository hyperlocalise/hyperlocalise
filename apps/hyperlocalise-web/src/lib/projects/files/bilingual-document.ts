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
import type { BilingualDocumentSegment } from "@/lib/go-svc/go-svc-client.types";
import { PARSER_ERROR_MARKER } from "@/lib/projects/files/cli-parser-failure-reason";
import type { HlEntriesPayload } from "@/lib/projects/files/hl-entries";

const TIMEOUT_MS = 60_000;

/** What a Trados or memoQ file holds, as go-svc reads it. */
export type BilingualDocument = {
  /** The source text by key, the same JSON `hl entries` writes for other files. */
  entries: HlEntriesPayload;
  /** The segments that are translated or locked. */
  segments: BilingualDocumentSegment[];
};

/**
 * Reads a Trados or memoQ file. go-svc reads these files, not the sandbox: the released CLI
 * does not know them. An error's message ends with what to tell the person, after
 * `PARSER_ERROR_MARKER`.
 */
export async function readBilingualDocument(input: {
  filename: string;
  content: Uint8Array;
}): Promise<BilingualDocument> {
  try {
    const { entries, bilingual } = await createGoSvcServerClient().translationFile.read(
      { source: new Uint8Array(input.content), request: { sourcePath: input.filename } },
      { signal: AbortSignal.timeout(TIMEOUT_MS) },
    );
    return { entries: entries as HlEntriesPayload, segments: bilingual?.segments ?? [] };
  } catch (error) {
    if (!(error instanceof GoSvcClientError) || error.status !== 422) throw error;
    const reason =
      error.code === "file_not_segmented"
        ? "it is not split into segments. Upload the file from the target language folder of the Trados project"
        : "it is not a valid Trados or memoQ file";
    throw new Error(
      `failed to extract entries for a bilingual file: ${PARSER_ERROR_MARKER}${reason}`,
      {
        cause: error,
      },
    );
  }
}

function escapeXmlAttribute(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;")
    .replaceAll("\n", "&#xA;");
}

/**
 * The source text of a Trados or memoQ file as a plain XLIFF file with the same keys, for the
 * sandbox CLI. The texts are XML already: inline tags stay tags, so the CLI protects them.
 */
export function bilingualDocumentAsXliff(input: {
  sourceTexts: Record<string, string>;
  sourceLocale: string;
}): string {
  const units = Object.entries(input.sourceTexts).map(
    ([key, text]) =>
      `<trans-unit id="${escapeXmlAttribute(key)}"><source>${text}</source></trans-unit>`,
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">',
    `<file original="source" datatype="plaintext" source-language="${escapeXmlAttribute(input.sourceLocale)}"><body>`,
    ...units,
    "</body></file></xliff>",
    "",
  ].join("\n");
}

/**
 * Writes a finished translation of {@link bilingualDocumentAsXliff} into the Trados or memoQ
 * file it came from. A text equal to its source is left out: the CLI keeps the source text of
 * strings it did not translate, and that would pass for a translation.
 */
export async function renderBilingualDocument(input: {
  filename: string;
  template: Uint8Array;
  translatedXliff: Uint8Array;
  sourceTexts: Record<string, string>;
  sourceLocale: string;
  targetLocale: string;
  approvedKeys: string[];
}): Promise<Uint8Array> {
  const client = createGoSvcServerClient().translationFile;
  const options = () => ({ signal: AbortSignal.timeout(TIMEOUT_MS) });
  const { hlEntriesPayloadToStringMap } = await import("@/lib/projects/files/hl-entries");
  const translated = hlEntriesPayloadToStringMap(
    (await client.extract(
      { source: input.translatedXliff, request: { sourcePath: "translated.xliff" } },
      options(),
    )) as HlEntriesPayload,
  );
  const rendered = await client.render(
    {
      source: input.template,
      request: {
        sourcePath: input.filename,
        sourceLocale: input.sourceLocale,
        targetLocale: input.targetLocale,
        values: Object.fromEntries(
          Object.entries(translated).filter(([key, text]) => text !== input.sourceTexts[key]),
        ),
        sourceSpans: {},
        approvedKeys: input.approvedKeys,
      },
    },
    options(),
  );
  return new Uint8Array(await rendered.blob.arrayBuffer());
}
