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

type Texts = Record<string, string>;

const HASH_LENGTH = 16;

const hash = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * Remembers what a connected service had in each field, when it was last taken over from there or
 * sent to it.
 */
export function recordRemoteText(texts: Texts): string {
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(texts).map(([field, text]) => [field, hash(text).slice(0, HASH_LENGTH)]),
    ),
  );
}

/**
 * Whether nobody wrote or changed any of these texts in the service since they were recorded. A
 * field that was removed there since doesn't count as a change.
 */
export function isKnownRemoteText(texts: Texts, record: string | undefined): boolean {
  if (record && !record.startsWith("{")) {
    // Recorded before the fields had a hash each: one of them all.
    const sorted = Object.fromEntries(
      Object.entries(texts).toSorted(([left], [right]) => left.localeCompare(right)),
    );
    return record === hash(`${JSON.stringify(sorted, null, 2)}\n`);
  }
  const known: Texts = record ? JSON.parse(record) : {};
  return Object.entries(texts).every(
    ([field, text]) => known[field] === hash(text).slice(0, HASH_LENGTH),
  );
}
