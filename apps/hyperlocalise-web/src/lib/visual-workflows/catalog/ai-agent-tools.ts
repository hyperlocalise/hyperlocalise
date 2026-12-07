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
import {
  WORKSPACE_AUTOMATION_SKILLS,
  getWorkspaceAutomationSkill,
  type WorkspaceAutomationSkill,
  type WorkspaceAutomationSkillTool,
} from "@/lib/agents/workspace-automation-skills";

/** Tools an AI agent step can be given. Each works with no automation record behind it. */
export const VISUAL_AI_AGENT_TOOL_IDS = [
  "web_search",
  "fetch_url",
  "search_glossary",
  "search_guidelines",
  "github_repository",
] as const;

export type VisualAiAgentToolId = (typeof VISUAL_AI_AGENT_TOOL_IDS)[number];

/** Most model calls one AI agent step may make before it must answer. */
export const VISUAL_AI_AGENT_STEP_LIMIT = 24;

export const VISUAL_AI_AGENT_INSTRUCTIONS_MAX_LENGTH = 20_000;

/** The step tool that stands in for an automation skill's tool, when there is one. */
const SKILL_TOOL_TO_AGENT_TOOL: Partial<Record<WorkspaceAutomationSkillTool, VisualAiAgentToolId>> =
  {
    use_web_search: "web_search",
    use_github_repository: "github_repository",
  };

/**
 * Tools that may not be turned on together. A step that reads a private repository never gets
 * `fetch`, so untrusted text cannot tell the agent to send repository content to a URL. This
 * matches the agent registry, which never gives `fetch` to a session with a repository sandbox.
 */
const VISUAL_AI_AGENT_EXCLUSIVE_TOOLS: Partial<Record<VisualAiAgentToolId, VisualAiAgentToolId>> = {
  github_repository: "fetch_url",
  fetch_url: "github_repository",
};

/** The tool that cannot be on alongside `tool`, if any. */
export function visualAiAgentToolConflict(tool: VisualAiAgentToolId): VisualAiAgentToolId | null {
  return VISUAL_AI_AGENT_EXCLUSIVE_TOOLS[tool] ?? null;
}

/** True when `tools` turns on two tools that may not run together. */
export function hasConflictingVisualAiAgentTools(tools: readonly VisualAiAgentToolId[]): boolean {
  return tools.some((tool) => {
    const conflict = visualAiAgentToolConflict(tool);
    return conflict !== null && tools.includes(conflict);
  });
}

export function isVisualAiAgentToolId(value: unknown): value is VisualAiAgentToolId {
  return (
    typeof value === "string" && (VISUAL_AI_AGENT_TOOL_IDS as readonly string[]).includes(value)
  );
}

/** Step tools a skill needs, or null when the step cannot run one of the skill's tools. */
export function visualAiAgentToolsForSkill(
  skill: WorkspaceAutomationSkill,
): VisualAiAgentToolId[] | null {
  const tools: VisualAiAgentToolId[] = [];
  for (const skillTool of skill.tools) {
    const tool = SKILL_TOOL_TO_AGENT_TOOL[skillTool];
    if (!tool) {
      return null;
    }
    tools.push(tool);
  }
  return tools;
}

/** Automation skills whose every tool an AI agent step can run. */
export const VISUAL_AI_AGENT_SKILLS: readonly WorkspaceAutomationSkill[] =
  WORKSPACE_AUTOMATION_SKILLS.filter((skill) => visualAiAgentToolsForSkill(skill) !== null);

export function isVisualAiAgentSkillId(skillId: string): boolean {
  return VISUAL_AI_AGENT_SKILLS.some((skill) => skill.id === skillId);
}

/** Step tools the given skills need that are not in `tools`. */
export function missingVisualAiAgentSkillTools(
  skillIds: readonly string[],
  tools: readonly VisualAiAgentToolId[],
): VisualAiAgentToolId[] {
  const missing = new Set<VisualAiAgentToolId>();
  for (const skillId of skillIds) {
    const skill = getWorkspaceAutomationSkill(skillId);
    for (const tool of (skill && visualAiAgentToolsForSkill(skill)) ?? []) {
      if (!tools.includes(tool)) {
        missing.add(tool);
      }
    }
  }
  return [...missing];
}
