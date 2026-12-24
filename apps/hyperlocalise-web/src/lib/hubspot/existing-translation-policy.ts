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

export const HUBSPOT_EXISTING_TRANSLATION_POLICIES = [
  "seed_empty",
  "refresh_imported",
  "overwrite_all",
] as const;

export type HubspotExistingTranslationPolicy =
  (typeof HUBSPOT_EXISTING_TRANSLATION_POLICIES)[number];

export const DEFAULT_HUBSPOT_EXISTING_TRANSLATION_POLICY: HubspotExistingTranslationPolicy =
  "seed_empty";

export function isHubspotExistingTranslationPolicy(
  value: unknown,
): value is HubspotExistingTranslationPolicy {
  return (
    typeof value === "string" &&
    HUBSPOT_EXISTING_TRANSLATION_POLICIES.includes(value as HubspotExistingTranslationPolicy)
  );
}

export type HubspotLocaleTranslationPresence = {
  hasExistingTranslation: boolean;
  importProvenanceOnly: boolean;
  contentHash: string | null;
};

export function hubspotTranslationPresence(input: {
  importedHash?: string;
  translatedKeyCount: number;
  provenances?: readonly string[];
}): HubspotLocaleTranslationPresence {
  const hasExistingTranslation = input.translatedKeyCount > 0;
  const provenances = [...new Set((input.provenances ?? []).filter((value) => value.trim()))];
  return {
    hasExistingTranslation,
    importProvenanceOnly:
      hasExistingTranslation &&
      provenances.length > 0 &&
      provenances.every((value) => value === "import"),
    contentHash: input.importedHash ?? null,
  };
}

export function decideHubspotExistingTranslationAction(input: {
  policy: HubspotExistingTranslationPolicy;
  presence: HubspotLocaleTranslationPresence;
  incomingHash: string;
}): "import" | "skip" {
  // The same text again is not news: people may have changed it here since.
  if (input.presence.hasExistingTranslation && input.presence.contentHash === input.incomingHash) {
    return "skip";
  }

  if (input.policy === "overwrite_all") {
    return "import";
  }

  if (input.policy === "seed_empty") {
    return input.presence.hasExistingTranslation ? "skip" : "import";
  }

  if (!input.presence.hasExistingTranslation) {
    return "import";
  }

  if (!input.presence.importProvenanceOnly) {
    return "skip";
  }

  return input.presence.contentHash != null ? "import" : "skip";
}

/**
 * Whether approved text goes out. A copy that is missing or still in the source language always gets
 * it, and so does a copy that a push made before. The policy is about copies that others made.
 */
export function decideHubspotPushLocaleAction(input: {
  policy: HubspotExistingTranslationPolicy;
  remoteEmpty: boolean;
  /** Hash of the text that the copy has in HubSpot now. */
  remoteHash?: string | null;
  lastPushHash?: string;
  /** Whether a push made the copy, or filled it before. */
  isOwnCopy?: boolean;
  /** Whether an import took over the copy's translations. */
  isImportedCopy?: boolean;
  contentHash: string;
}): "push" | "skip" {
  if (input.remoteEmpty) {
    return "push";
  }
  if (input.remoteHash === input.contentHash) {
    return "skip";
  }
  if (input.policy === "overwrite_all") {
    return "push";
  }
  if (input.isOwnCopy || (input.policy === "refresh_imported" && input.isImportedCopy)) {
    return input.lastPushHash !== input.contentHash ? "push" : "skip";
  }
  return "skip";
}

/**
 * Grace window for HubSpot stamping a copy after our own push. Without it a
 * copy we just pushed would always look newer than `lastPushedAt`.
 */
export const HUBSPOT_REMOTE_NEWER_SKEW_MS = 5 * 60 * 1000;

/** HubSpot may finish a save shortly after it answered our push. */
const HUBSPOT_PUSH_SETTLE_MS = 5000;

/**
 * Whether a locale copy changed in HubSpot after our last push. Unknown
 * timestamps count as newer so callers protect the remote copy instead of
 * clobbering teammate edits. `pushedCopyUpdatedAt` is HubSpot's own time of our
 * push to this copy. Copies pushed before we kept it only have `lastPushedAt`,
 * which all languages of an item share.
 */
export function isHubspotRemoteCopyNewer(input: {
  lastPushedAt: Date | null;
  copyUpdatedAt: string | null;
  pushedCopyUpdatedAt?: string | null;
}): boolean {
  const copyTime = Date.parse(input.copyUpdatedAt ?? "");
  if (Number.isNaN(copyTime)) {
    return true;
  }
  const pushedTime = Date.parse(input.pushedCopyUpdatedAt ?? "");
  if (!Number.isNaN(pushedTime)) {
    return copyTime > pushedTime + HUBSPOT_PUSH_SETTLE_MS;
  }
  if (!input.lastPushedAt) {
    return true;
  }
  return copyTime > input.lastPushedAt.getTime() + HUBSPOT_REMOTE_NEWER_SKEW_MS;
}

export function shouldSkipHubspotRemoteNewerCopy(input: {
  hasCopy: boolean;
  overwriteWhenRemoteNewer: boolean;
  lastPushedAt: Date | null;
  copyUpdatedAt: string | null;
  pushedCopyUpdatedAt?: string | null;
}): boolean {
  if (!input.hasCopy || input.overwriteWhenRemoteNewer) {
    return false;
  }
  return isHubspotRemoteCopyNewer({
    lastPushedAt: input.lastPushedAt,
    copyUpdatedAt: input.copyUpdatedAt,
    pushedCopyUpdatedAt: input.pushedCopyUpdatedAt,
  });
}
