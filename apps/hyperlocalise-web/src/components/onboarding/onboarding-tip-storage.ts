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
import {
  readBrowserLocalStorageItem,
  writeBrowserLocalStorageItem,
} from "@/lib/primitives/browser-local-storage/browser-local-storage";

/**
 * Where an `OnboardingStore` remembers which tips someone has seen. Synchronous, so a
 * store knows before its first render; a server-backed version can prime it from the
 * account and write through.
 */
export interface OnboardingTipStorage {
  hasSeen(tipId: string): boolean;
  markSeen(tipId: string): void;
  /** Every tip this storage remembers as seen, for copying them to the account. */
  listSeen?(): string[];
}

function listBrowserLocalStorageKeys(): string[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const keys: string[] = [];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key !== null) keys.push(key);
    }
    return keys;
  } catch {
    return [];
  }
}

const SEEN_VALUE = "seen";

/** A key an older build wrote for a tip, and the value it meant "seen" with. */
export type OnboardingLegacyTipKey = { key: string; value: string };

/**
 * Keeps each seen tip in `localStorage` as `<prefix><tipId>` = `seen`. `legacyKeys`
 * counts tips answered under an older key as seen, so nobody sees one twice.
 */
export function createLocalOnboardingTipStorage({
  prefix,
  legacyKeys = {},
}: {
  prefix: string;
  legacyKeys?: Readonly<Record<string, OnboardingLegacyTipKey>>;
}): OnboardingTipStorage {
  return {
    hasSeen(tipId) {
      if (readBrowserLocalStorageItem(`${prefix}${tipId}`) === SEEN_VALUE) {
        return true;
      }
      const legacy = legacyKeys[tipId];
      return Boolean(legacy && readBrowserLocalStorageItem(legacy.key) === legacy.value);
    },
    markSeen(tipId) {
      writeBrowserLocalStorageItem(`${prefix}${tipId}`, SEEN_VALUE);
    },
    listSeen() {
      const seen = new Set<string>();
      for (const key of listBrowserLocalStorageKeys()) {
        if (key.startsWith(prefix) && readBrowserLocalStorageItem(key) === SEEN_VALUE) {
          seen.add(key.slice(prefix.length));
        }
      }
      for (const [tipId, legacy] of Object.entries(legacyKeys)) {
        if (readBrowserLocalStorageItem(legacy.key) === legacy.value) seen.add(tipId);
      }
      return [...seen];
    },
  };
}

/** Keeps seen tips in memory only, for tests and stories. */
export function createMemoryOnboardingTipStorage(
  seen: Iterable<string> = [],
): OnboardingTipStorage {
  const tips = new Set(seen);
  return {
    hasSeen: (tipId) => tips.has(tipId),
    markSeen: (tipId) => {
      tips.add(tipId);
    },
    listSeen: () => [...tips],
  };
}
