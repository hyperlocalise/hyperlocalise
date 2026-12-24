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
import { extractHtmlIngestEntries } from "@/lib/projects/files/html-ingest-entries";

import {
  buildEmailHtmlDocument,
  emailHtmlKinds,
  type EmailHtmlKind,
  flattenHubspotDocument,
  readEmailHtmlDocument,
  unflattenHubspotDocument,
} from "./document";

/** The string keys that one field has when it is the only one in the document. */
function fieldKeys(field: string, value: string, kind: EmailHtmlKind): string {
  const html = buildEmailHtmlDocument(unflattenHubspotDocument({ [field]: value }), {
    kinds: { [field]: kind },
  });
  return Object.keys(extractHtmlIngestEntries(html)).join("\n");
}

/**
 * Whether two texts of a field have the same tags around the same number of strings. String keys count
 * from the top of the document, so a field with one paragraph more moves the keys of all that follow.
 */
export function hasSameFieldShape(
  field: string,
  left: string,
  right: string,
  kind: EmailHtmlKind,
): boolean {
  return left === right || fieldKeys(field, left, kind) === fieldKeys(field, right, kind);
}

/**
 * The strings of a language copy under the keys of the source document. A field that the copy lacks,
 * that is still in the source language, or whose tags differ from the source is left out.
 */
export function localeStringsBySourceKey(
  sourceHtml: string,
  localeFlat: Record<string, string>,
): Record<string, string> {
  const sourceTree = readEmailHtmlDocument(sourceHtml);
  const sourceFlat = flattenHubspotDocument(sourceTree);
  const kinds = emailHtmlKinds(sourceTree);
  const fields = Object.keys(sourceFlat).toSorted();
  const translated = new Set(
    fields.filter((field) => {
      const source = sourceFlat[field] ?? "";
      const text = localeFlat[field];
      return (
        Boolean(text?.trim()) &&
        text !== source &&
        hasSameFieldShape(field, source, text ?? "", kinds[field] ?? "text")
      );
    }),
  );
  if (translated.size === 0) {
    return {};
  }
  const merged = Object.fromEntries(
    fields.map((field) => [
      field,
      (translated.has(field) ? localeFlat[field] : sourceFlat[field]) ?? "",
    ]),
  );
  const strings = Object.entries(
    extractHtmlIngestEntries(buildEmailHtmlDocument(unflattenHubspotDocument(merged), { kinds })),
  );
  const entries: Record<string, string> = {};
  let start = 0;
  for (const field of fields) {
    const keys = fieldKeys(field, merged[field] ?? "", kinds[field] ?? "text");
    const end = start + (keys ? keys.split("\n").length : 0);
    if (translated.has(field)) {
      Object.assign(entries, Object.fromEntries(strings.slice(start, end)));
    }
    start = end;
  }
  return entries;
}
