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

/** The tool the agent puts an emoji on the user's message with. Its call is stored in the reply. */
export const AGENT_REACTION_TOOL_NAME = "react";

/**
 * The emoji the agent may choose. No hand signs, which are rude in some countries, and nothing that
 * looks like one of our statuses.
 */
export const AGENT_REACTION_EMOJI = ["❤️", "🎉"] as const;

export type AgentReactionEmoji = (typeof AGENT_REACTION_EMOJI)[number];

/** The emoji in the input of a `react` call, or null for anything else. */
export function agentReactionEmoji(input: unknown): AgentReactionEmoji | null {
  const emoji = input && typeof input === "object" && "emoji" in input ? input.emoji : null;
  return AGENT_REACTION_EMOJI.find((allowed) => allowed === emoji) ?? null;
}
