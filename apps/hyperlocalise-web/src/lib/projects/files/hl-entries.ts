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
import type { ProjectSourceStringEntry } from "@/api/routes/project/project.schema";
import { isMarkdownCalloutFenceEntry } from "@/lib/markdown/markdown-callout-fence";

export type HlEntryRecord = {
  text: string;
  maxLength?: number;
  context?: string | null;
  /** Content sub-filter from import settings. Not persisted on source strings. */
  format?: "html" | "icu";
  /** Office files: what each placeholder in text stands for, by placeholder name. */
  inlineTags?: Record<string, string>;
  /** The entry's place in the file, from 1, read from `__hl_order`. */
  position?: number;
  /** One form of a plural message, such as an Android `<plurals>` item. */
  plural?: { base: string; category: string };
};

export type HlEntriesPayload = Record<string, string | HlEntryRecord>;

export const HL_DOCUMENT_ENTRIES_META_KEY = "__hl_document";
/** The keys in the order the file has them, for formats whose reader reports it. */
export const HL_ORDER_ENTRIES_META_KEY = "__hl_order";

function isReservedHlEntriesKey(key: string) {
  return key === HL_DOCUMENT_ENTRIES_META_KEY || key.startsWith("__hl_");
}

function isHlEntryRecord(value: unknown): value is HlEntryRecord {
  if (!value || typeof value !== "object" || !("text" in value)) {
    return false;
  }
  const record = value as HlEntryRecord;
  return typeof record.text === "string";
}

export function hlEntriesPayloadToStringMap(payload: HlEntriesPayload): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (isReservedHlEntriesKey(key)) {
      continue;
    }
    out[key] = typeof value === "string" ? value : value.text;
  }
  return out;
}

/**
 * Entries under the keys ingest stores, which are trimmed: a gettext msgid often ends in a line
 * break. An entry whose key is already spelled that way wins over one that trims to it.
 */
export function entriesByStoredKey(entries: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, text] of Object.entries(entries)) {
    const storedKey = key.trim();
    if (storedKey === key || !Object.hasOwn(entries, storedKey)) {
      out[storedKey] = text;
    }
  }
  return out;
}

/**
 * The file's own spelling of each key ingest stores trimmed, by stored key. Keys stored as the
 * file spells them are left out. The same key wins as in {@link entriesByStoredKey}.
 */
export function fileKeysByStoredKey(entries: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.keys(entries).flatMap((key) => {
      const storedKey = key.trim();
      return storedKey === key || Object.hasOwn(entries, storedKey) ? [] : [[storedKey, key]];
    }),
  );
}

/** Keeps string-to-string inline tags; anything else from `hl entries` output is dropped. */
function inlineTagsRecord(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const tags = Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
  return Object.keys(tags).length > 0 ? tags : undefined;
}

/** Keeps a plural form whose base and category are strings; anything else is dropped. */
function pluralForm(value: unknown): { base: string; category: string } | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }
  const { base, category } = value as { base?: unknown; category?: unknown };
  if (typeof base !== "string" || typeof category !== "string" || category === "") {
    return undefined;
  }
  // Ingest trims keys, and the base is the start of the key.
  return { base: base.trimStart(), category };
}

export function entriesFromHlOutput(
  payload: HlEntriesPayload,
  preserveEmptySourceText = false,
): ProjectSourceStringEntry[] {
  return Object.entries(payload)
    .filter(([key]) => !isReservedHlEntriesKey(key))
    .map(([key, value]) => {
      const text = typeof value === "string" ? value : value.text;
      const maxLength =
        typeof value === "string"
          ? undefined
          : value.maxLength != null && value.maxLength > 0
            ? Math.trunc(value.maxLength)
            : undefined;

      const inlineTags = typeof value === "string" ? undefined : inlineTagsRecord(value.inlineTags);
      const position =
        typeof value !== "string" &&
        typeof value.position === "number" &&
        Number.isInteger(value.position) &&
        value.position > 0
          ? value.position
          : undefined;
      const plural = typeof value === "string" ? undefined : pluralForm(value.plural);

      return {
        key: key.trim(),
        text,
        context: typeof value === "string" ? null : (value.context ?? null),
        type: plural ? "plural" : "string",
        ...(plural ? { plural } : {}),
        ...(maxLength !== undefined ? { maxLength } : {}),
        ...(inlineTags ? { inlineTags } : {}),
        ...(position !== undefined ? { position } : {}),
      };
    })
    .filter(
      (entry) =>
        entry.key.length > 0 &&
        (preserveEmptySourceText || entry.text.trim().length > 0) &&
        !isMarkdownCalloutFenceEntry(entry.key, entry.text),
    );
}

export function parseHlEntriesJson(raw: unknown): HlEntriesPayload {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("hl entries output must be a JSON object");
  }

  const payload: HlEntriesPayload = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "string") {
      payload[key] = value;
      continue;
    }
    if (isReservedHlEntriesKey(key)) {
      continue;
    }
    if (isHlEntryRecord(value)) {
      payload[key] = value;
      continue;
    }
    throw new Error(`hl entries output for key ${JSON.stringify(key)} must be a string or object`);
  }
  applyHlEntriesOrder(payload, (raw as Record<string, unknown>)[HL_ORDER_ENTRIES_META_KEY]);
  return payload;
}

/** Numbers the entries `__hl_order` lists, from 1, in its order. Anything else is ignored. */
function applyHlEntriesOrder(payload: HlEntriesPayload, order: unknown) {
  if (!Array.isArray(order)) {
    return;
  }
  let position = 0;
  for (const key of order) {
    if (typeof key !== "string" || isReservedHlEntriesKey(key)) {
      continue;
    }
    const value = payload[key];
    if (value === undefined) {
      continue;
    }
    position += 1;
    payload[key] = typeof value === "string" ? { text: value, position } : { ...value, position };
  }
}
