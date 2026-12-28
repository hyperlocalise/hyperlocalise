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
/** The error code of every refusal, for clients to tell it from a plan or credit one. */
export const AI_DISABLED_CODE = "ai_disabled" as const;

/** The levels at which AI can be switched off, widest first. */
export type AiDisabledBy = "workspace" | "team" | "project";

const AI_DISABLED_MESSAGES: Record<AiDisabledBy, string> = {
  workspace: "AI is switched off for this workspace.",
  team: "AI is switched off for this project's team.",
  project: "AI is switched off for this project.",
};

export function aiDisabledMessage(disabledBy: AiDisabledBy) {
  return AI_DISABLED_MESSAGES[disabledBy];
}
