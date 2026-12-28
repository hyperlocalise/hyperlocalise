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

export const ITERABLE_EXISTING_TRANSLATION_POLICIES = [
  "seed_empty",
  "refresh_imported",
  "overwrite_all",
] as const;

export type IterableExistingTranslationPolicy =
  (typeof ITERABLE_EXISTING_TRANSLATION_POLICIES)[number];

export const DEFAULT_ITERABLE_EXISTING_TRANSLATION_POLICY: IterableExistingTranslationPolicy =
  "seed_empty";

export function isIterableExistingTranslationPolicy(
  value: unknown,
): value is IterableExistingTranslationPolicy {
  return (
    typeof value === "string" &&
    ITERABLE_EXISTING_TRANSLATION_POLICIES.includes(value as IterableExistingTranslationPolicy)
  );
}

/**
 * Whether a push replaces the text that Iterable has in a language.
 *
 * A text that nobody changed since we wrote it is ours to update. One that somebody wrote or changed in
 * Iterable is replaced only as the automation says.
 */
export function canReplaceIterableText(input: {
  policy: IterableExistingTranslationPolicy;
  /** Whether an earlier push wrote this language. */
  isOurs: boolean;
  /** Whether it still is what the last import or push saw. */
  isUnchanged: boolean;
}): boolean {
  switch (input.policy) {
    case "overwrite_all":
      return true;
    case "refresh_imported":
      return input.isUnchanged;
    case "seed_empty":
      return input.isOurs && input.isUnchanged;
  }
}
