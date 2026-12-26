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

import type { AiEngine } from "../domain-research";
import { aiEngineMessages as messages } from "./ai-engine.messages";

const NAMES = {
  chatgpt: messages.engineChatgpt,
  claude: messages.engineClaude,
  gemini: messages.engineGemini,
  perplexity: messages.enginePerplexity,
};

export function aiEngineName(intl: IntlShape, engine: AiEngine) {
  return intl.formatMessage(NAMES[engine]);
}
