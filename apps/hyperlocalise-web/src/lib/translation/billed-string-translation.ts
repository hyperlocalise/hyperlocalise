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
import { trackStringTranslationTokenUsage } from "@/lib/billing/agent-runtime-usage";

import type { StringTranslationJobResult } from "./domain";
import { StringTranslationOutputError } from "./generation";

/** Charges a string translation's tokens, those of answers that could not be used too. */
export async function billedStringTranslation(
  billing: { organizationId: string; source: string; projectId: string },
  translation: Promise<StringTranslationJobResult>,
): Promise<StringTranslationJobResult> {
  let spent: Pick<StringTranslationJobResult, "tokenUsage" | "otherModelUsage"> | undefined;
  try {
    const result = await translation;
    spent = result;
    return result;
  } catch (error) {
    if (error instanceof StringTranslationOutputError) spent = error;
    throw error;
  } finally {
    if (spent) {
      await trackStringTranslationTokenUsage({
        ...billing,
        tokenUsage: spent.tokenUsage,
        otherModelUsage: spent.otherModelUsage,
      });
    }
  }
}
