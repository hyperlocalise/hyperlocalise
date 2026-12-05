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
import { describe, expect, it } from "vite-plus/test";

import { visualNodeConfigSchema } from "../schema/definition-schema";
import { VISUAL_AI_AGENT_SKILLS, missingVisualAiAgentSkillTools } from "./ai-agent-tools";

describe("AI agent skills and tools", () => {
  it("offers only the skills whose tools an AI agent step can run", () => {
    expect(VISUAL_AI_AGENT_SKILLS.map((skill) => skill.id).sort()).toEqual([
      "research-web",
      "review-translation-changes",
      "summarize-localisation-changes",
    ]);
  });

  it("names the tools a skill still needs", () => {
    expect(missingVisualAiAgentSkillTools(["review-translation-changes"], ["web_search"])).toEqual([
      "github_repository",
    ]);
    expect(missingVisualAiAgentSkillTools(["research-web"], ["web_search"])).toEqual([]);
  });

  it("accepts a step written before it had skills or tools", () => {
    expect(visualNodeConfigSchema.safeParse({ kind: "ai.agent", prompt: "Hi" }).success).toBe(true);
  });

  it("rejects a skill without its tool, an unknown skill, and an unknown tool", () => {
    const parse = (config: Record<string, unknown>) =>
      visualNodeConfigSchema.safeParse({ kind: "ai.agent", prompt: "Hi", ...config }).success;

    expect(parse({ skillIds: ["research-web"], tools: [] })).toBe(false);
    expect(parse({ skillIds: ["post-to-slack"], tools: [] })).toBe(false);
    expect(parse({ tools: ["send_email"] })).toBe(false);
    expect(parse({ skillIds: ["research-web"], tools: ["web_search"] })).toBe(true);
  });
});
