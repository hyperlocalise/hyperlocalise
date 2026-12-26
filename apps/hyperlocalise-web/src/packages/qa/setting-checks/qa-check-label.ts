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

import { translationQaFindingCheckTypes, type TranslationQaFindingCheckType } from "./qa-check";
import { qaCheckMessages } from "./qa-check-label.messages";

/** A check's name, such as "Spelling". A check this version doesn't know is just a check. */
export function qaCheckLabel(check: string, intl: IntlShape) {
  return intl.formatMessage(
    (translationQaFindingCheckTypes as readonly string[]).includes(check)
      ? qaCheckMessages[check as TranslationQaFindingCheckType]
      : qaCheckMessages.check,
  );
}
