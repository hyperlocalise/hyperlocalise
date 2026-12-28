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

/** Longer texts are not checked, so there is no use in sending them. */
const TEXT_MAX_LENGTH = 16_000;

export const projectGrammarCheckBodySchema = z.object({
  /**
   * The string's id, so that an answer for its saved translation is shared with QA scans. Rows
   * without a stored string have another kind of id, and nothing to share.
   */
  translationKeyId: z.uuid().nullish().catch(null),
  targetLocale: z.string().trim().min(1).max(32),
  sourceText: z.string().max(TEXT_MAX_LENGTH),
  targetText: z.string().min(1).max(TEXT_MAX_LENGTH),
});
