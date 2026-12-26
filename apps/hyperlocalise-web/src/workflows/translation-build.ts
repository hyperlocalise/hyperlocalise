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
import type { TranslationBuildEventData } from "@/lib/workflow/types";

async function runTranslationBuildStep(event: TranslationBuildEventData) {
  "use step";
  const { runProjectTranslationBuild } =
    await import("@/lib/projects/translation-builds/project-translation-build-service");
  return runProjectTranslationBuild(event);
}

async function failTranslationBuildStep(event: TranslationBuildEventData) {
  "use step";
  const { failProjectTranslationBuild } =
    await import("@/lib/projects/translation-builds/project-translation-build-service");
  await failProjectTranslationBuild(event.buildId, "build_failed");
}

/** Renders a project build's files and stores them as one zip. */
export async function translationBuildWorkflow(event: TranslationBuildEventData) {
  "use workflow";

  try {
    return { status: await runTranslationBuildStep(event) };
  } catch (error) {
    await failTranslationBuildStep(event).catch(() => undefined);
    throw error;
  }
}
