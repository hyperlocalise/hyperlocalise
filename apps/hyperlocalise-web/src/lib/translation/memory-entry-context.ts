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
import { createHash } from "node:crypto";

/**
 * What a memory unit was translated under: the string key (`metadata.segmentKey`) and the string's
 * context note (`metadata.context`). Two units with one source text and different contexts are
 * separate, so a homograph keeps both translations.
 */
export type MemoryUnitContext = {
  segmentKey?: string | null;
  context?: string | null;
};

/** Joins the key and context note in the hash; neither is expected to hold it. */
const CONTEXT_SEPARATOR = "\u001f";

/**
 * `memory_entries.context_key` for a unit: an md5 of its string key and context note joined by
 * U+001F, or "" when it has neither. Keep in step with the generated column in
 * `schema/translation-memory.ts` and `memoryinterchange.ContextKey` (Go).
 */
export function memoryEntryContextKey(context: MemoryUnitContext | null | undefined): string {
  const segmentKey = context?.segmentKey ?? "";
  const note = context?.context ?? "";
  if (segmentKey === "" && note === "") return "";
  return createHash("md5").update(`${segmentKey}${CONTEXT_SEPARATOR}${note}`, "utf8").digest("hex");
}
