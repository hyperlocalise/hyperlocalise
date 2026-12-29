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

import {
  charactersOverLimit,
  limitInLengthMessage,
  translationLength,
} from "@/packages/strings/describing-strings/translation-length";
import { stripInternalMarkupSentinels } from "@/packages/strings/showing-messages/internal-markup";

import { characterMeterMessages } from "./character-meter.messages";
import type { ContentEditorFormatCheck, ContentEditorSegment } from "./string-types";

type LimitedString = Pick<ContentEditorSegment, "targetText" | "maxLength" | "messageFormat">;

/** What the character limit counts of a translation, without the editor's own marks. */
export function stringLength(text: string, messageFormat?: string | null) {
  return translationLength(stripInternalMarkupSentinels(text), messageFormat);
}

/** How many characters a string's translation is over its limit: 0 when it fits or has none. */
export function stringOverLimit({ targetText, maxLength, messageFormat }: LimitedString) {
  return charactersOverLimit(stripInternalMarkupSentinels(targetText), maxLength, messageFormat);
}

/** "6 characters over the limit of 24." */
export function formatOverLimit(intl: IntlShape, count: number, maxLength: number) {
  return intl.formatMessage(characterMeterMessages.charactersOverLimit, { count, maxLength });
}

export function isLengthCheck(check: Pick<ContentEditorFormatCheck, "id" | "category">) {
  return check.id === "length" || check.category === "length";
}

/**
 * Says in length checks how much to cut from the text as it is now. When the text fits by now, the
 * check stays as it is until the next one replaces it.
 */
export function withCurrentLength(
  checks: ContentEditorFormatCheck[],
  string: LimitedString,
  intl: IntlShape,
): ContentEditorFormatCheck[] {
  if (!checks.some((check) => isLengthCheck(check) && check.status !== "pass")) {
    return checks;
  }
  return checks.map((check) => {
    if (!isLengthCheck(check) || check.status === "pass") {
      return check;
    }
    const maxLength = string.maxLength ?? limitInLengthMessage(check.message);
    if (!maxLength) {
      return check;
    }
    const over = stringOverLimit({ ...string, maxLength });
    return over > 0 ? { ...check, message: formatOverLimit(intl, over, maxLength) } : check;
  });
}
