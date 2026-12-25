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
import type { Writer } from "@/components/ui/written-by";
import type { TranslationOrigin } from "@/lib/projects/translations/translation-origin-rule";

/**
 * Who `WrittenBy` names for each origin a translation can have. An import that doesn't say who wrote
 * its text is stored as `unknown`.
 */
export const TRANSLATION_ORIGIN_WRITERS = {
  machine: "ai",
  machine_post_edited: "aiEdited",
  memory: "memory",
  human: "person",
  unknown: "import",
} as const satisfies Record<TranslationOrigin, Writer>;
