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
import { type FailureCause, workspaceKeyFailureCause } from "@/lib/job-events/failure-cause";
import { OwnKeyEngineClient } from "@/lib/providers/machine-translation/own-key-engine-client";

import { classifyModelFailure } from "./model-failure";
import type { SandboxMachineTranslation } from "./sandbox-llm";

/** Enough to tell a language by. The engine bills these characters to the workspace. */
const SAMPLE_LENGTH = 500;

/**
 * The language of a file's texts, from the engine that will translate it. `hl` detects it only with
 * Lara, and refuses `auto` for DeepL and Google Translate.
 */
export async function detectSourceLocale(
  engine: Exclude<SandboxMachineTranslation, { provider: "lara" }>,
  texts: readonly string[],
): Promise<{ locale: string } | { failure: FailureCause }> {
  // Whole sentences say more than labels, so the longest texts come first.
  const longestFirst = [...texts].sort((a, b) => b.length - a.length);
  const sample = longestFirst.join("\n").slice(0, SAMPLE_LENGTH).trim();
  if (!sample) return { failure: "model_language_unsupported" };
  try {
    const locale = await new OwnKeyEngineClient(engine).detectLanguage(sample);
    return locale ? { locale } : { failure: "model_language_unsupported" };
  } catch (error) {
    return { failure: workspaceKeyFailureCause(classifyModelFailure(error)) };
  }
}
