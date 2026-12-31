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
import type { TranslationOrigin } from "@/lib/projects/translations/translation-origin-rule";
import type {
  TranslationCheck,
  TranslationFacts,
} from "@/packages/content-editor/explaining-translations/translation-facts";

export type CatHowTranslatedResponse = {
  /** Null while the string has no translation. */
  howTranslated: TranslationFacts | null;
};

/** One language per request, and at most 50 strings. */
export type CatHowTranslatedListBody = {
  targetLocales: [string];
  segments: { externalStringId: string; sourcePath: string }[];
};

export type CatHowTranslatedListResponse = {
  strings: {
    externalStringId: string;
    origin: TranslationOrigin;
    checks: TranslationCheck[];
  }[];
};
