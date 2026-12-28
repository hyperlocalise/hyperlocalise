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

import type { KeywordIntent } from "./keyword-idea";
import { keywordIntentMessages as messages } from "./keyword-intent.messages";

const NAMES = {
  commercial: messages.intentCommercial,
  informational: messages.intentInformational,
  transactional: messages.intentTransactional,
  navigational: messages.intentNavigational,
};

export function formatKeywordIntent(intl: IntlShape, intent: KeywordIntent) {
  return intl.formatMessage(NAMES[intent]);
}
