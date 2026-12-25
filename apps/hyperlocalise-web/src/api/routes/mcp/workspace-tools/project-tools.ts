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

import { canonicalizeLocale } from "@/lib/i18n/locales";
import type {
  ProjectContentEditorBehavior,
  ProjectRecord,
  ProjectTemplateRecord,
  UpdateProjectBody,
} from "@/lib/go-svc/go-svc-client.types";
import type { PretranslationPolicy } from "@/lib/projects/pretranslation-policy";

import { resolveProject } from "./workspace-resolvers";
import { localeField, projectField } from "./workspace-tool-fields";
import {
  CHANGE_TOOL,
  CREATE_TOOL,
  invalidInput,
  nothingToChange,
  READ_TOOL,
  registerWorkspaceTool,
  type WorkspaceToolRegistry,
} from "./workspace-tool";

const localesField = z.array(localeField).min(1).max(50);

const PRETRANSLATION_FIELDS = [
  "memoryThreshold",
  "confirmExactMatches",
  "lockExactMatches",
  "aiFill",
  "strictTerminology",
  "memoryExamples",
] as const satisfies readonly (keyof PretranslationPolicy)[];

const localeKey = (locale: string) => canonicalizeLocale(locale) ?? locale.toLowerCase();

function uniqueLocales(locales: string[]) {
  return [...new Map(locales.map((locale) => [localeKey(locale), locale])).values()];
}

function sameLocales(a: string[], b: string[]) {
  const keys = new Set(a.map(localeKey));
  return keys.size === b.length && b.every((locale) => keys.has(localeKey(locale)));
}

function projectOf(project: ProjectRecord) {
  return {
    id: project.id,
    name: project.name,
    identifier: project.identifier || null,
    description: project.description || null,
    translationContext: project.translationContext || null,
    sourceLocale: project.sourceLocale,
    targetLocales: project.targetLocales,
    active: project.isActive,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

function templateOf(template: ProjectTemplateRecord) {
  return {
    id: template.id,
    name: template.name,
    description: template.description || null,
    sourceLocale: template.sourceLocale,
    targetLocales: template.targetLocales,
  };
}

function behaviorOf(behavior: ProjectContentEditorBehavior) {
  return {
    mergeIdenticalStrings: behavior.automaticallyGroupIdenticalStrings,
    approvedOnSourceChange: behavior.approvedTranslationsOnSourceChange,
    deliverAfter: behavior.deliveryRequirement ?? "any",
    sourceTextEditable: behavior.sourceTextEditable,
    sourceReviewRequired: behavior.sourceReviewRequired ?? false,
    pretranslation: behavior.pretranslation,
    canManage: behavior.canManage,
  };
}

export function registerProjectMcpTools(registry: WorkspaceToolRegistry) {
  registerWorkspaceTool(
    registry,
    "create_project",
    {
      title: "Create a project",
      description:
        "Create a native localisation project with its source locale, target locales and translation brief, or from a project template. Write the brief from what the user said, not from guesswork. Confirm the name and locales with the user first. The same call within ten minutes answers with the project it already made, and `alreadyCreated` is true.",
      annotations: CREATE_TOOL,
      input: z.object({
        name: z.string().trim().min(1).max(200).describe("The project's name."),
        sourceLocale: localeField
          .optional()
          .describe("The locale the content is written in. Required without a template."),
        targetLocales: localesField
          .optional()
          .describe("Locales to translate into, not the source. Required without a template."),
        description: z.string().max(10_000).optional().describe("What the project is, for people."),
        translationContext: z
          .string()
          .max(20_000)
          .optional()
          .describe("The brief translations follow: product, audience, tone, terms to keep."),
        team: z.uuid().optional().describe("The ID of the team that owns it."),
        template: z
          .uuid()
          .optional()
          .describe("A template ID from project_templates. Fields left out come from it."),
      }),
    },
    async (
      { name, sourceLocale, targetLocales, description, translationContext, team, template },
      context,
    ) => {
      if (!template && (!sourceLocale || !targetLocales)) {
        throw invalidInput("Pass sourceLocale and targetLocales, or a template.");
      }
      if (
        sourceLocale &&
        targetLocales?.some((locale) => localeKey(locale) === localeKey(sourceLocale))
      ) {
        throw invalidInput("The source locale cannot also be a target locale.");
      }
      const body = {
        name,
        sourceLocale,
        targetLocales: targetLocales && uniqueLocales(targetLocales),
        description,
        translationContext,
        teamId: team,
        templateId: template,
      };
      // Not stopped with the call: a repeated call has to find a finished project or none.
      const result = await registry.repeatedCalls.createProject(body, () =>
        context.client.project.create(context.org, body),
      );
      const project = result.created
        ? result.created.project
        : await resolveProject(context, result.repeatedId);
      return { project: projectOf(project), alreadyCreated: !result.created };
    },
  );

  registerWorkspaceTool(
    registry,
    "update_project",
    {
      title: "Update a project",
      description:
        "Change a native project's name, identifier, description, translation brief or locales, or archive and restore it. Add or remove target locales without restating the rest, or replace the whole list. Removing a target locale hides its progress, so confirm with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({
        id: projectField.describe(
          "The project: its ID, identifier, or exact name. An archived project needs its ID.",
        ),
        name: z.string().trim().min(1).max(200).optional(),
        identifier: z
          .string()
          .trim()
          .regex(
            /^[A-Za-z][A-Za-z0-9]{0,9}$/,
            "Use 1 to 10 letters and digits, starting with a letter.",
          )
          .optional()
          .describe("A short unique key of letters and digits, such as WEB."),
        description: z.string().max(10_000).optional(),
        translationContext: z
          .string()
          .max(20_000)
          .optional()
          .describe("The brief translations follow. Replaces the current one."),
        sourceLocale: localeField.optional(),
        targetLocales: localesField.optional().describe("The whole new list of target locales."),
        addLocales: localesField.optional().describe("Target locales to add."),
        removeLocales: localesField.optional().describe("Target locales to remove."),
        active: z.boolean().optional().describe("False archives the project; true restores it."),
      }),
    },
    async ({ id, targetLocales, addLocales, removeLocales, active, ...fields }, context) => {
      if (targetLocales && (addLocales || removeLocales)) {
        throw invalidInput("Pass targetLocales, or addLocales and removeLocales, not both.");
      }
      const localesGiven = targetLocales || addLocales || removeLocales;
      if (
        !localesGiven &&
        active === undefined &&
        Object.values(fields).every((value) => value === undefined)
      ) {
        throw nothingToChange();
      }
      const { client, org, signal } = context;
      const current = await resolveProject(context, id);
      const body: UpdateProjectBody = {};
      for (const [key, value] of Object.entries(fields) as [keyof typeof fields, string][]) {
        if (value !== undefined && value !== current[key]) body[key] = value;
      }
      if (active !== undefined && active !== current.isActive) body.active = active;
      if (localesGiven) {
        const removed = new Set((removeLocales ?? []).map(localeKey));
        const next = uniqueLocales(
          targetLocales ?? [
            ...current.targetLocales.filter((locale) => !removed.has(localeKey(locale))),
            ...(addLocales ?? []),
          ],
        );
        if (next.length === 0) throw invalidInput("A project needs at least one target locale.");
        if (!sameLocales(next, current.targetLocales)) body.targetLocales = next;
      }
      const changed = Object.keys(body);
      if (changed.length === 0) return { project: projectOf(current), changed };
      const { project } = await client.project.update(org, current.id, body, { signal });
      return { project: projectOf(project), changed };
    },
  );

  registerWorkspaceTool(
    registry,
    "project_templates",
    {
      title: "List project templates",
      description: "List the workspace's project templates, for create_project.",
      annotations: READ_TOOL,
      input: z.object({}),
    },
    async (_args, { client, org, signal }) => {
      const { projectTemplates } = await client.projectTemplate.list(org, { signal });
      return { templates: projectTemplates.map(templateOf) };
    },
  );

  registerWorkspaceTool(
    registry,
    "create_project_template",
    {
      title: "Create a project template",
      description:
        "Save a project template. `fromProject` copies that project's languages, description, brief, team, editor settings, memories and glossaries; without it, pass sourceLocale and targetLocales. Confirm the name with the user first.",
      annotations: CREATE_TOOL,
      input: z.object({
        name: z.string().trim().min(1).max(200).describe("The template's name."),
        fromProject: projectField.optional().describe("Copy this project into the template."),
        description: z.string().max(2_000).optional().describe("What the template is for."),
        sourceLocale: localeField.optional().describe("Replaces the copied source locale."),
        targetLocales: localesField.optional().describe("Replaces the copied target locales."),
      }),
    },
    async ({ name, fromProject, ...fields }, context) => {
      if (!fromProject && !(fields.sourceLocale && fields.targetLocales)) {
        throw invalidInput("Pass fromProject, or both sourceLocale and targetLocales.");
      }
      const { client, org, signal } = context;
      const fromProjectId = fromProject
        ? (await resolveProject(context, fromProject)).id
        : undefined;
      const { projectTemplate } = await client.projectTemplate.create(
        org,
        { name, ...fields, fromProjectId },
        { signal },
      );
      return { template: templateOf(projectTemplate) };
    },
  );

  registerWorkspaceTool(
    registry,
    "editor_behavior",
    {
      title: "Read editor settings",
      description:
        "Read a native project's editor settings: grouping of identical strings, what happens to approved translations when source text changes, whether source text can be edited, what a translation needs before it is delivered, and the pre-translation settings that translation jobs start from.",
      annotations: READ_TOOL,
      input: z.object({ project: projectField }),
    },
    async ({ project }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { contentEditorBehavior } = await client.project.contentEditorBehavior(org, id, {
        signal,
      });
      return { behavior: behaviorOf(contentEditorBehavior) };
    },
  );

  registerWorkspaceTool(
    registry,
    "update_editor_behavior",
    {
      title: "Update editor settings",
      description:
        "Change a native project's editor and pre-translation settings. Fields left out stay as they are. Confirm with the user first, above all before confirming or locking exact matches, which skips review.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        mergeIdenticalStrings: z.boolean().optional().describe("Group identical source strings."),
        approvedOnSourceChange: z
          .enum(["stay_approved", "needs_review"])
          .optional()
          .describe("What happens to an approved translation when its source text changes."),
        deliverAfter: z
          .enum(["any", "approved", "one_review", "two_reviews"])
          .optional()
          .describe(
            "What a translation needs before downloads, syncs, integrations and releases send it: nothing more, an approval, or an approval and one or two finished review tasks by different people.",
          ),
        sourceTextEditable: z.boolean().optional().describe("Allow editing source text."),
        sourceReviewRequired: z
          .boolean()
          .optional()
          .describe(
            "New and changed source text waits for approval in the editor before it is translated.",
          ),
        pretranslation: z
          .object({
            memoryThreshold: z
              .int()
              .min(50)
              .max(100)
              .optional()
              .describe("Lowest translation memory match score that is reused."),
            confirmExactMatches: z
              .boolean()
              .optional()
              .describe("Save exact matches as approved instead of for review."),
            lockExactMatches: z
              .boolean()
              .optional()
              .describe("Also lock confirmed exact matches. Needs confirmExactMatches."),
            aiFill: z
              .boolean()
              .optional()
              .describe("AI translates what memory did not fill; off leaves it to people."),
            memoryExamples: z
              .boolean()
              .optional()
              .describe(
                "Show AI up to three approved translations of similar strings with each string.",
              ),
            strictTerminology: z
              .boolean()
              .optional()
              .describe("Leave a string empty when its AI answer still breaks a glossary term."),
          })
          .optional(),
      }),
    },
    async (
      {
        project,
        mergeIdenticalStrings,
        approvedOnSourceChange,
        deliverAfter,
        sourceTextEditable,
        sourceReviewRequired,
        pretranslation,
      },
      context,
    ) => {
      if (
        mergeIdenticalStrings === undefined &&
        approvedOnSourceChange === undefined &&
        deliverAfter === undefined &&
        sourceTextEditable === undefined &&
        sourceReviewRequired === undefined &&
        Object.values(pretranslation ?? {}).every((value) => value === undefined)
      ) {
        throw nothingToChange();
      }
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { contentEditorBehavior: current } = await client.project.contentEditorBehavior(
        org,
        id,
        { signal },
      );
      const body: Parameters<typeof client.project.updateContentEditorBehavior>[2] = {};
      const changed: string[] = [];
      if (
        mergeIdenticalStrings !== undefined &&
        mergeIdenticalStrings !== current.automaticallyGroupIdenticalStrings
      ) {
        body.automaticallyGroupIdenticalStrings = mergeIdenticalStrings;
        changed.push("mergeIdenticalStrings");
      }
      if (
        approvedOnSourceChange !== undefined &&
        approvedOnSourceChange !== current.approvedTranslationsOnSourceChange
      ) {
        body.approvedTranslationsOnSourceChange = approvedOnSourceChange;
        changed.push("approvedOnSourceChange");
      }
      if (deliverAfter !== undefined && deliverAfter !== (current.deliveryRequirement ?? "any")) {
        body.deliveryRequirement = deliverAfter;
        changed.push("deliverAfter");
      }
      if (sourceTextEditable !== undefined && sourceTextEditable !== current.sourceTextEditable) {
        body.sourceTextEditable = sourceTextEditable;
        changed.push("sourceTextEditable");
      }
      if (
        sourceReviewRequired !== undefined &&
        sourceReviewRequired !== (current.sourceReviewRequired ?? false)
      ) {
        body.sourceReviewRequired = sourceReviewRequired;
        changed.push("sourceReviewRequired");
      }
      const patch: Partial<PretranslationPolicy> = {};
      for (const field of PRETRANSLATION_FIELDS) {
        const value = pretranslation?.[field];
        if (value === undefined || value === current.pretranslation[field]) continue;
        Object.assign(patch, { [field]: value });
        changed.push(`pretranslation.${field}`);
      }
      if (Object.keys(patch).length > 0) body.pretranslation = patch;
      if (changed.length === 0) return { behavior: behaviorOf(current), changed };
      const { contentEditorBehavior } = await client.project.updateContentEditorBehavior(
        org,
        id,
        body,
        { signal },
      );
      return { behavior: behaviorOf(contentEditorBehavior), changed };
    },
  );
}
