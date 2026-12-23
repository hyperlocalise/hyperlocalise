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

import { isLaraThink, type LaraEngineId } from "@/lib/providers/lara/lara-engines";

import { modelMessages as m } from "./model-picker.messages";

/** How machine translation engines are charged and what they ignore, shown where one is chosen. */
export function engineNote(
  formatMessage: IntlShape["formatMessage"],
  engineIds: readonly LaraEngineId[],
): string {
  const limits = formatMessage(m.laraLimits);
  return engineIds.some(isLaraThink) ? `${limits} ${formatMessage(m.laraThinkNote)}` : limits;
}
