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

import {
  DEFAULT_WORKSPACE_AUTOMATION_MODEL,
  WORKSPACE_AUTOMATION_INSTRUCTIONS_MAX_CHARS,
  WORKSPACE_AUTOMATION_MODELS,
  WORKSPACE_AUTOMATION_NAME_MAX_CHARS,
  type WorkspaceAutomationRecord,
} from "@/lib/agents/workspace-automation-types";
import {
  addSkillToWorkspaceAutomationForm,
  removeSkillFromWorkspaceAutomationForm,
} from "@/lib/agents/workspace-automation-skill-form";
import {
  getWorkspaceAutomationSkill,
  WORKSPACE_AUTOMATION_SKILLS,
} from "@/lib/agents/workspace-automation-skills";
import {
  createDefaultWorkspaceAutomationFormState,
  createWorkspaceAutomationFormStateFromRecord,
  formStateToWorkspaceAutomationPayload,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import type { AutomationUpdateBody } from "@/lib/go-svc/go-svc-automation-api";

import { everyPage, requireProjectForAi, resolveProject } from "./workspace-resolvers";
import { projectField } from "./workspace-tool-fields";
import {
  CHANGE_TOOL,
  CREATE_TOOL,
  invalidInput,
  nothingToChange,
  READ_TOOL,
  registerWorkspaceTool,
  type WorkspaceToolRegistry,
} from "./workspace-tool";

const AUTOMATION_TOOLS = [
  "github",
  "gitlab",
  "bitbucket",
  "slack",
  "email",
  "githubComment",
  "mcp",
  "knowledgeFiles",
  "contentful",
  "crowdin",
  "intercom",
  "sanity",
  "braze",
  "brazeCampaigns",
  "iterable",
  "customerIo",
  "hubspot",
  "mailchimp",
  "loops",
  "webSearch",
  "semrush",
  "zernio",
  "ahrefs",
  "webflow",
  "storyblok",
  "zendesk",
  "notion",
  "googleDrive",
] as const;

type AutomationTool = (typeof AUTOMATION_TOOLS)[number];

const REPOSITORY_TOOLS = ["github", "gitlab", "bitbucket"] as const;

const automationIdField = z.string().trim().min(1).max(128).describe("The automation's ID.");
const nameField = z.string().trim().min(1).max(WORKSPACE_AUTOMATION_NAME_MAX_CHARS);
const statusField = z.enum(["active", "paused"]);

const settingsFields = {
  instructions: z
    .string()
    .max(WORKSPACE_AUTOMATION_INSTRUCTIONS_MAX_CHARS)
    .optional()
    .describe("What the automation does, in plain language."),
  model: z.enum(WORKSPACE_AUTOMATION_MODELS).optional().describe("The model that runs it."),
  trigger: z
    .enum([
      "manual",
      "scheduled",
      "github",
      "contentful",
      "source_upload",
      "web_chat",
      "google_drive",
    ])
    .optional()
    .describe("What starts it. A scheduled automation runs daily until it is changed in the app."),
  skills: z
    .array(z.string().trim().min(1).max(128))
    .max(WORKSPACE_AUTOMATION_SKILLS.length)
    .optional()
    .describe("The whole list of skill IDs, from automation_skills. A skill turns on its tools."),
  tools: z
    .array(z.enum(AUTOMATION_TOOLS))
    .max(AUTOMATION_TOOLS.length)
    .optional()
    .describe("Integrations to turn on. Others stay as they are."),
};

function automationOf(automation: WorkspaceAutomationRecord) {
  return {
    id: automation.id,
    name: automation.name,
    status: automation.status,
    kind: automation.kind ?? "agent",
    projectId: automation.projectId,
    instructions: automation.instructions,
    updatedAt: automation.updatedAt,
  };
}

function automationDetailOf(automation: WorkspaceAutomationRecord) {
  return {
    ...automationOf(automation),
    trigger: automation.triggerConfig.mode,
    model: automation.model,
    skillIds: automation.skillIds ?? [],
    tools: AUTOMATION_TOOLS.filter((tool) => automation.toolConfig[tool]?.enabled),
  };
}

function withSkills(form: WorkspaceAutomationFormState, skillIds: string[]) {
  // Removing a skill also turns off the tools that only it needed.
  const removed = form.skillIds.filter((skillId) => !skillIds.includes(skillId));
  let next: WorkspaceAutomationFormState = {
    ...removed.reduce(removeSkillFromWorkspaceAutomationForm, form),
    skillIds: [],
  };
  for (const skillId of skillIds) {
    const skill = getWorkspaceAutomationSkill(skillId);
    if (!skill) {
      throw invalidInput(`There is no skill "${skillId}". Run automation_skills to see them.`);
    }
    // A removed skill clears the repository, so give it back to a skill that needs it.
    next = addSkillToWorkspaceAutomationForm(next, skillId, {
      githubInstallationRepositoryId: form.githubInstallationRepositoryId,
    });
    // The form leaves out a skill that does not fit; say so instead of saving without it.
    if (!next.skillIds.includes(skill.id)) {
      throw invalidInput(
        `The skill "${skillId}" does not work with this trigger or with the other skills.`,
      );
    }
  }
  return next;
}

function withTools(form: WorkspaceAutomationFormState, tools: readonly AutomationTool[]) {
  let next = form;
  for (const tool of tools) {
    if (next[`${tool}Enabled`]) continue;
    const repository = REPOSITORY_TOOLS.find((candidate) => candidate === tool);
    const hasRepository = REPOSITORY_TOOLS.some((candidate) => next[`${candidate}Enabled`]);
    next = {
      ...next,
      [`${tool}Enabled`]: true,
      ...(tool === "github" ? { githubMode: "agent" as const } : {}),
      ...(repository && !hasRepository ? { repositoryTargetKind: repository } : {}),
    };
  }
  return next;
}

export function registerAutomationMcpTools(registry: WorkspaceToolRegistry) {
  registerWorkspaceTool(
    registry,
    "automations",
    {
      title: "List automations",
      description: "List the workspace's automations, or one project's.",
      annotations: READ_TOOL,
      input: z.object({
        project: projectField.optional().describe("Only this project's automations."),
        status: statusField.optional(),
      }),
    },
    async ({ project, status }, context) => {
      const { client, org, signal } = context;
      const projectId = project ? (await resolveProject(context, project)).id : undefined;
      const automations = await everyPage(async (page) => {
        const answer = await client.automation.list(
          org,
          { projectId, status, ...page },
          { signal },
        );
        return { rows: answer.automations };
      });
      const hidden = await context.hiddenFromAi.projects();
      return {
        automations: automations
          .filter((automation) => !automation.projectId || !hidden.has(automation.projectId))
          .map(automationOf),
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "automation",
    {
      title: "Read an automation",
      description:
        "One automation: its instructions, status, project, trigger, model, skills and integrations, with its recent runs.",
      annotations: READ_TOOL,
      input: z.object({ id: automationIdField }),
    },
    async ({ id }, context) => {
      const { client, org, signal } = context;
      const { automation, recentRuns } = await client.automation.get(org, id, { signal });
      await requireProjectForAi(context, automation.projectId);
      return {
        automation: automationDetailOf(automation),
        runs: recentRuns.map((run) => ({
          id: run.id,
          status: run.status,
          trigger: run.triggerSource,
          startedAt: run.startedAt,
          completedAt: run.completedAt,
        })),
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "automation_skills",
    {
      title: "List automation skills",
      description:
        "List the skills an automation can have, for create_automation and update_automation: what each lets it touch, the triggers it works with, and any risk to tell the user about.",
      annotations: READ_TOOL,
      input: z.object({}),
    },
    async () => ({
      skills: WORKSPACE_AUTOMATION_SKILLS.map((skill) => ({
        id: skill.id,
        name: skill.name,
        category: skill.category,
        grants: skill.grants,
        triggers: skill.triggers,
        ...(skill.risk ? { risk: skill.risk } : {}),
      })),
    }),
  );

  registerWorkspaceTool(
    registry,
    "create_automation",
    {
      title: "Create an automation",
      description:
        "Create an automation. It starts paused unless `status` is active. Integrations may still need settings in the app, such as a Slack channel. Confirm the name, instructions, project and skills with the user first.",
      // Once active, an automation can write to the connected services.
      annotations: { ...CREATE_TOOL, openWorldHint: true },
      input: z.object({
        name: nameField.describe("The automation's name."),
        project: projectField.optional().describe("The project it works on."),
        status: statusField.optional().describe("Default paused."),
        ...settingsFields,
      }),
    },
    async ({ name, project, status, instructions, model, trigger, skills, tools }, context) => {
      if (!instructions?.trim() && !skills?.length) {
        throw invalidInput("Pass instructions, or at least one skill.");
      }
      const { client, org, signal } = context;
      const projectId = project ? (await resolveProject(context, project)).id : "";
      const form = withTools(
        withSkills(
          {
            ...createDefaultWorkspaceAutomationFormState(),
            name,
            projectId,
            status: status ?? "paused",
            instructions: instructions ?? "",
            model: model ?? DEFAULT_WORKSPACE_AUTOMATION_MODEL,
            triggerMode: trigger ?? "manual",
          },
          skills ?? [],
        ),
        tools ?? [],
      );
      const { automation } = await client.automation.create(
        org,
        formStateToWorkspaceAutomationPayload(form),
        { signal },
      );
      return { automation: automationDetailOf(automation) };
    },
  );

  registerWorkspaceTool(
    registry,
    "update_automation",
    {
      title: "Update an automation",
      description:
        "Change an automation's name, instructions, status, project, trigger, model, skills or integrations. Fields left out stay as they are. Setting `status` to active lets it run. Confirm with the user first.",
      annotations: { ...CHANGE_TOOL, openWorldHint: true },
      input: z.object({
        id: automationIdField,
        name: nameField.optional(),
        project: projectField
          .nullable()
          .optional()
          .describe("The project it works on, or null for none."),
        status: statusField.optional(),
        ...settingsFields,
      }),
    },
    async ({ id, project, trigger, skills, tools, ...fields }, context) => {
      const reconfigures = trigger !== undefined || skills !== undefined || tools !== undefined;
      if (
        !reconfigures &&
        project === undefined &&
        Object.values(fields).every((value) => value === undefined)
      ) {
        throw nothingToChange();
      }
      const { client, org, signal } = context;
      const { automation: existing } = await client.automation.get(org, id, { signal });
      await requireProjectForAi(context, existing.projectId);
      if (
        existing.kind === "content_sync" &&
        (reconfigures || fields.instructions !== undefined || fields.model !== undefined)
      ) {
        throw invalidInput(
          "This automation syncs files. Only its name, status and project can change here.",
        );
      }

      const body: AutomationUpdateBody = {
        ...fields,
        expectedConfigVersion: existing.configVersion,
      };
      if (project !== undefined) {
        body.projectId = project === null ? null : (await resolveProject(context, project)).id;
      }
      if (reconfigures) {
        const stored = createWorkspaceAutomationFormStateFromRecord(existing);
        let form = stored;
        if (trigger !== undefined) form = { ...form, triggerMode: trigger };
        if (skills !== undefined) form = withSkills(form, skills);
        if (tools !== undefined) form = withTools(form, tools);
        const payload = formStateToWorkspaceAutomationPayload(form);
        if (trigger !== undefined || form.triggerMode !== existing.triggerConfig.mode) {
          body.triggerConfig = payload.triggerConfig;
        }
        if (skills !== undefined) Object.assign(body, { skillIds: form.skillIds });
        if (skills !== undefined || tools !== undefined) {
          body.repositoryTarget = payload.repositoryTarget;
          const before = formStateToWorkspaceAutomationPayload(stored).toolConfig;
          const turnedOff = (tool: keyof typeof before) =>
            before[tool]?.enabled && !payload.toolConfig[tool]?.enabled;
          // The form does not hold every stored setting, so tools that stay on keep theirs. A
          // skill may change GitHub from sync to agent mode, so GitHub's come from the form.
          const { github: _github, ...kept } = existing.toolConfig;
          body.toolConfig = {
            ...payload.toolConfig,
            ...Object.fromEntries(
              Object.entries(kept).filter(
                ([tool]) =>
                  tool in payload.toolConfig &&
                  kept[tool as keyof typeof kept]?.enabled &&
                  !turnedOff(tool as keyof typeof kept),
              ),
            ),
          };
        }
      }
      const { automation } = await client.automation.update(org, id, body, { signal });
      return { automation: automationDetailOf(automation) };
    },
  );

  registerWorkspaceTool(
    registry,
    "delete_automation",
    {
      title: "Delete an automation",
      description: "Delete an automation. Confirm with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({ id: automationIdField }),
    },
    async ({ id }, { client, org, signal }) => {
      await client.automation.delete(org, id, { signal });
      return { deleted: true, id };
    },
  );
}
