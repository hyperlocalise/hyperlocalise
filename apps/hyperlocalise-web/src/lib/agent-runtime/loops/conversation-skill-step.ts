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
import { hyperlocaliseAgentStepLimit } from "@/agents/hyperlocalise/agent/agent";

/** Force a text-only final step so tool failures are explained to the user. */
export function prepareConversationSkillStep({ stepNumber }: { stepNumber: number }) {
  if (stepNumber >= hyperlocaliseAgentStepLimit - 1) {
    return { toolChoice: "none" as const };
  }

  return undefined;
}
