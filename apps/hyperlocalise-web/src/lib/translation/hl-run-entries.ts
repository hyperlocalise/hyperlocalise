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
import { z } from "zod";

/**
 * The document `hl run --output-entries` writes (schema version 1): what happened to every
 * planned string. Fields are only added within a version, so unknown fields are ignored.
 * See docs/cli/commands/run.mdx, "Per-string results".
 */
export const HL_RUN_ENTRIES_SCHEMA_VERSION = 1;

const entryStatusSchema = z.enum([
  "translated",
  "reused",
  "copied",
  "failed",
  "pending",
  "skipped",
]);

export type HlRunEntryStatus = z.infer<typeof entryStatusSchema>;

const keyListSchema = z.object({
  locale: z.string().optional(),
  keys: z.array(z.string()),
});

export const hlRunEntriesSchema = z.object({
  schemaVersion: z.literal(HL_RUN_ENTRIES_SCHEMA_VERSION),
  files: z.array(
    z.object({
      source: z.string(),
      target: z.string(),
      locale: z.string(),
      entries: z.array(
        z.object({
          key: z.string(),
          status: entryStatusSchema,
          value: z.string().optional(),
          error: z.object({ code: z.string(), message: z.string().optional() }).optional(),
        }),
      ),
    }),
  ),
  unusedPrefills: z.array(keyListSchema).optional(),
  rejectedPrefills: z.array(keyListSchema).optional(),
});

export type HlRunEntries = z.infer<typeof hlRunEntriesSchema>;

/** Statuses whose string has its translation in the written file. */
const WRITTEN_STATUSES: ReadonlySet<HlRunEntryStatus> = new Set(["translated", "reused", "copied"]);

const SRX_SPAN_SUFFIX = /#srx\.\d+$/;

/** What one `hl run` wrote, by target locale. */
export type HlRunWrittenEntries = {
  /** Keys whose translation is in the written file. */
  writtenKeysByLocale: Record<string, string[]>;
  /** Counts for logs: statuses, failure codes and prefills the CLI did not apply. */
  summary: {
    statusCounts: Partial<Record<HlRunEntryStatus, number>>;
    errorCodeCounts: Record<string, number>;
    unusedPrefillCount: number;
    rejectedPrefillCount: number;
  };
};

/**
 * Reads the keys `hl run` wrote, per locale. A string split into sentence spans (`key#srx.N`)
 * counts as written only when every span is, because the file joins them back into one string.
 */
export function hlRunWrittenEntries(document: HlRunEntries): HlRunWrittenEntries {
  const statusCounts: Partial<Record<HlRunEntryStatus, number>> = {};
  const errorCodeCounts: Record<string, number> = {};
  const spansByLocale = new Map<string, Map<string, boolean>>();
  for (const file of document.files) {
    let spans = spansByLocale.get(file.locale);
    if (!spans) {
      spans = new Map();
      spansByLocale.set(file.locale, spans);
    }
    for (const entry of file.entries) {
      statusCounts[entry.status] = (statusCounts[entry.status] ?? 0) + 1;
      if (entry.error) {
        errorCodeCounts[entry.error.code] = (errorCodeCounts[entry.error.code] ?? 0) + 1;
      }
      const key = entry.key.replace(SRX_SPAN_SUFFIX, "");
      const written = WRITTEN_STATUSES.has(entry.status);
      spans.set(key, (spans.get(key) ?? true) && written);
    }
  }
  const writtenKeysByLocale: Record<string, string[]> = {};
  for (const [locale, spans] of spansByLocale) {
    writtenKeysByLocale[locale] = [...spans].filter(([, written]) => written).map(([key]) => key);
  }
  const countKeys = (lists: HlRunEntries["unusedPrefills"]) =>
    (lists ?? []).reduce((sum, list) => sum + list.keys.length, 0);
  return {
    writtenKeysByLocale,
    summary: {
      statusCounts,
      errorCodeCounts,
      unusedPrefillCount: countKeys(document.unusedPrefills),
      rejectedPrefillCount: countKeys(document.rejectedPrefills),
    },
  };
}

/** Parses the `--output-entries` file; null when it is missing, empty or not schema version 1. */
export function parseHlRunEntries(raw: string): HlRunEntries | null {
  const text = raw.trim();
  if (!text) {
    return null;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = hlRunEntriesSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

export type ReadHlRunWrittenEntriesResult =
  | { ok: true; written: HlRunWrittenEntries }
  | { ok: false; reason: "missing" | "unreadable" };

/**
 * Reads the `--output-entries` file from the sandbox. A missing or unreadable file is not an
 * error: the caller falls back to the lockfile, as it does for CLIs without the flag.
 */
export async function readSandboxHlRunWrittenEntries(
  sandboxId: string,
  path: string,
  readFile: (sandboxId: string, path: string) => Promise<Buffer | string>,
): Promise<ReadHlRunWrittenEntriesResult> {
  let raw: string;
  try {
    raw = (await readFile(sandboxId, path)).toString("utf8");
  } catch {
    return { ok: false, reason: "missing" };
  }
  const document = parseHlRunEntries(raw);
  if (!document) {
    return { ok: false, reason: "unreadable" };
  }
  return { ok: true, written: hlRunWrittenEntries(document) };
}
