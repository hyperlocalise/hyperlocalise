"use client";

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
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

/** Stands for a check that didn't run, because the plan has none left. */
export const GUIDELINE_LIMIT_CHECK_ID = "guideline-limit";
export const GUIDELINE_FORMAT_CHECK_PREFIX = "guideline-";
/** How long typing rests before the guidelines are checked. */
export const EDITOR_GUIDELINE_CHECK_DEBOUNCE_MS = 1_500;

export function isGuidelineFormatCheck(check: ContentEditorFormatCheck) {
  return check.id.startsWith(GUIDELINE_FORMAT_CHECK_PREFIX);
}

/** Classifier rows that have not been explained yet. */
export function guidelineCheckNeedsExplain(check: ContentEditorFormatCheck) {
  return (
    isGuidelineFormatCheck(check) && Boolean(check.reasoningAvailable) && Boolean(check.passageId)
  );
}

/** Keeps live format checks and replaces any previous guideline rows. */
export function mergeGuidelineFormatChecks(
  checks: readonly ContentEditorFormatCheck[],
  guidelineChecks: readonly ContentEditorFormatCheck[],
): ContentEditorFormatCheck[] {
  return [...checks.filter((check) => !isGuidelineFormatCheck(check)), ...guidelineChecks];
}

/** Replaces one guideline row with Luna findings. Empty replacements keep the original row. */
export function replaceGuidelineFormatCheck(
  checks: readonly ContentEditorFormatCheck[],
  checkId: string,
  replacements: readonly ContentEditorFormatCheck[],
): ContentEditorFormatCheck[] {
  if (replacements.length === 0) {
    return [...checks];
  }
  const index = checks.findIndex((check) => check.id === checkId);
  if (index < 0) {
    return [...checks, ...replacements];
  }
  return [...checks.slice(0, index), ...replacements, ...checks.slice(index + 1)];
}
