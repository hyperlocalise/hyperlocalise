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
import { z } from "zod";

import { defineAgentTool } from "@/agents/_runtime/define-agent-tool";
import { AGENT_REACTION_EMOJI } from "@/lib/agent-contracts/agent-reaction";

const reactInputSchema = z.object({ emoji: z.enum(AGENT_REACTION_EMOJI) });
const reactOutputSchema = z.object({ shown: z.literal(true), next: z.string() });

/** Shows an emoji on the user's message. The call itself is what the chat draws and stores. */
export function createReactTool() {
  return defineAgentTool({
    description:
      "Put one emoji on the user's latest message. ❤️ only when the whole message is thanks. 🎉 only for good news, such as a launch.",
    inputSchema: reactInputSchema,
    outputSchema: reactOutputSchema,
    execute: async ({ emoji }) => ({
      shown: true as const,
      next:
        emoji === "❤️"
          ? "The user sees ❤️ on their message. If the message was only thanks, end the turn now without writing anything."
          : "The user sees 🎉 on their message. Answer in words as usual.",
    }),
  });
}
