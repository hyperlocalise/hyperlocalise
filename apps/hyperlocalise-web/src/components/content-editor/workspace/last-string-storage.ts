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

import {
  readBrowserLocalStorageItem,
  writeBrowserLocalStorageItem,
} from "@/lib/primitives/browser-local-storage/browser-local-storage";

/** How many files, counted once per language, this browser remembers the open string of. */
export const LAST_STRING_MAX_PLACES = 50;

const lastStringSchema = z.object({
  /** The file and language it was open in. */
  place: z.string(),
  segmentId: z.string().min(1),
  /** The filters, search and order of the list it was open in. */
  list: z.string(),
  /** Its zero-based row in that list. */
  row: z.number().int().min(0),
});

export type ContentEditorLastString = z.infer<typeof lastStringSchema>;

export function contentEditorLastStringStorageKey(userId: string) {
  return `content-editor-last-string:v1:${userId}`;
}

function readAll(storageKey: string): ContentEditorLastString[] {
  try {
    const stored: unknown = JSON.parse(readBrowserLocalStorageItem(storageKey) ?? "[]");
    return z.array(lastStringSchema).catch([]).parse(stored);
  } catch {
    return [];
  }
}

export function readLastString(storageKey: string, place: string): ContentEditorLastString | null {
  return readAll(storageKey).find((entry) => entry.place === place) ?? null;
}

/** Remembers a place's string, and forgets the places opened longest ago. */
export function writeLastString(storageKey: string, last: ContentEditorLastString) {
  const others = readAll(storageKey).filter((entry) => entry.place !== last.place);
  writeBrowserLocalStorageItem(
    storageKey,
    JSON.stringify([last, ...others].slice(0, LAST_STRING_MAX_PLACES)),
  );
}

export function forgetLastString(storageKey: string, place: string) {
  const all = readAll(storageKey);
  const others = all.filter((entry) => entry.place !== place);
  if (others.length !== all.length) {
    writeBrowserLocalStorageItem(storageKey, JSON.stringify(others));
  }
}
