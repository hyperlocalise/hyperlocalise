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
import type { IntlShape } from "react-intl";

import { guidelineSourceMessages as messages } from "./guideline-source.messages";

const PROBLEMS = {
  source_not_found: messages.notFound,
  source_trashed: messages.trashed,
  source_disconnected: messages.disconnected,
  no_text: messages.noText,
  too_large: messages.tooLarge,
} as const;

/** Why the page of a guideline can't be read. */
export type GuidelineSourceErrorCode = keyof typeof PROBLEMS;

/** The page a guideline takes its text from. */
export type GuidelineSource = {
  url: string;
  title: string;
  checkedAt: string | null;
  /** The guideline keeps its last good text while this is set. */
  errorCode: GuidelineSourceErrorCode | null;
  /** Notion gave only part of the page. */
  incomplete: boolean;
};

export function isGuidelineSourceErrorCode(
  code: string | null | undefined,
): code is GuidelineSourceErrorCode {
  return code != null && Object.hasOwn(PROBLEMS, code);
}

/** Why a linked page can't be used, in one sentence. */
export function guidelineSourceProblem(code: string | null | undefined, intl: IntlShape): string {
  return intl.formatMessage(
    isGuidelineSourceErrorCode(code) ? PROBLEMS[code] : messages.unreadable,
  );
}
