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
/** Why a sync left a language alone, in the words that its run counts. */
export type SyncPushSkipReason = "incomplete_translations" | "remote_newer" | "locale_unmapped";

/**
 * Given to the push of a service when a sync runs it. Nobody looks at the texts before a sync sends
 * them, so a language goes out only once all its strings are approved, and nothing that people wrote
 * in the service is replaced. A push that somebody starts sends what is approved so far.
 */
export type SyncPush = {
  onSkipped: (reason: SyncPushSkipReason, locale: string) => void;
  /** For a service that doesn't keep what was last sent itself. */
  sent?: SentTranslations;
};

/** The hash of the text that a sync last sent for a language of a file. */
export type SentTranslations = {
  hashOf: (sourcePath: string, locale: string) => string | undefined;
  remember: (sourcePath: string, locale: string, hash: string) => Promise<void>;
};

/** Whether a sync has to wait, because a language of a file isn't finished. */
export function waitsForApproval(
  sync: SyncPush | undefined,
  approved: { openKeyCount: number },
  locale: string,
): boolean {
  if (!sync || approved.openKeyCount === 0) {
    return false;
  }
  sync.onSkipped("incomplete_translations", locale);
  return true;
}
