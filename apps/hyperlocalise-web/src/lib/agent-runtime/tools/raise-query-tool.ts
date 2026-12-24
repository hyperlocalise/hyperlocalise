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
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { defineAgentTool } from "@/agents/_runtime/define-agent-tool";
import { isWriteBackTranslationAllowed } from "@/api/auth/capability-guards";
import { resolveCallerProjectAccessLevel } from "@/api/auth/team-access";
import { issueSheetIssueTypeSchema } from "@/api/routes/project/issue-sheet.schema";
import type { ToolContext } from "@/lib/agent-contracts/tool-context";
import {
  apiAuthContextFromToolContext,
  toolAccessibleProjectsWhere,
} from "@/lib/agent-runtime/tools/tool-access";
import { getSlackThreadUrl } from "@/lib/agents/slack/slack-thread";
import { enqueueQueryCreatedActivity } from "@/lib/activity-log/query-events";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { isAutumnBooleanFeatureEnabled } from "@/lib/billing/autumn-boolean-feature-access";
import { schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import {
  grantScopeAllowsAny,
  grantScopeAllowsLocale,
} from "@/lib/projects/access/project-grant-policy";
import { IssueSheetService } from "@/lib/projects/issue-sheet/issue-sheet-service";

const issueSheetService = new IssueSheetService();

const inputSchema = z.object({
  title: z.string().trim().min(1).max(300).describe("The question or problem in one short line."),
  description: z
    .string()
    .trim()
    .max(5_000)
    .optional()
    .describe("What the person wrote, with the text it is about. Add nothing they did not say."),
  queryType: issueSheetIssueTypeSchema
    .default("general_question")
    .describe("What kind of query it is."),
  projectId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .optional()
    .describe("The project the query is about. Leave it out for the conversation's project."),
  targetLocale: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .optional()
    .describe("BCP-47 tag of the translation language it is about, one of the project's own."),
  stringId: z
    .uuid()
    .optional()
    .describe("The string it is about, as find_project_strings returned it."),
});

type RaiseQueryInput = z.infer<typeof inputSchema>;

function refuse(error: string) {
  return { success: false as const, error };
}

async function findProject(ctx: ToolContext, projectId: string) {
  const [project] = await ctx.db
    .select({
      id: schema.projects.id,
      name: schema.projects.name,
      targetLocales: schema.projects.targetLocales,
      organizationSlug: schema.organizations.slug,
    })
    .from(schema.projects)
    .innerJoin(schema.organizations, eq(schema.projects.organizationId, schema.organizations.id))
    .where(
      and(
        eq(schema.projects.id, projectId),
        // Shared projects too: what the share allows is checked below.
        await toolAccessibleProjectsWhere({ ...ctx, includeProjectGrants: true }),
      ),
    )
    .limit(1);
  return project ?? null;
}

async function findString(ctx: ToolContext, projectId: string, stringId: string) {
  const [string] = await ctx.db
    .select({ sourcePath: schema.repositorySourceFiles.sourcePath })
    .from(schema.projectTranslationKeys)
    .innerJoin(
      schema.repositorySourceFiles,
      eq(schema.projectTranslationKeys.repositorySourceFileId, schema.repositorySourceFiles.id),
    )
    .where(
      and(
        eq(schema.projectTranslationKeys.id, stringId),
        eq(schema.projectTranslationKeys.projectId, projectId),
        eq(schema.projectTranslationKeys.organizationId, ctx.organizationId),
      ),
    )
    .limit(1);
  return string ?? null;
}

/** Raises a query in a project for the person who asked in Slack, with a link back to the thread. */
export function createRaiseQueryTool(ctx: ToolContext) {
  return defineAgentTool({
    description:
      "Raise a query in a Hyperlocalise project, where its translators and managers answer it. Use it only when the person asks to raise, log or report a query, question or problem. Returns the query's identifier and link.",
    inputSchema,
    execute: async (input: RaiseQueryInput) => {
      const projectId = input.projectId ?? ctx.projectId;
      if (!projectId) {
        return refuse("No project is attached. Ask which project the query is about.");
      }
      // The same checks as the app and the MCP server make.
      const enabled = await isAutumnBooleanFeatureEnabled({
        organizationId: ctx.organizationId,
        featureId: autumnFeatureIds.queriesBoard,
      });
      if (!enabled) return refuse("Queries is not included in the workspace's current plan.");
      if (!isWriteBackTranslationAllowed(ctx.membershipRole)) {
        return refuse("The person's role does not allow raising queries.");
      }

      const project = await findProject(ctx, projectId);
      if (!project) return refuse("Project not found or not accessible.");

      const { targetLocale } = input;
      if (targetLocale && !project.targetLocales.includes(targetLocale)) {
        return refuse(
          `The project has no language ${targetLocale}. Its languages: ${project.targetLocales.join(", ")}.`,
        );
      }
      const access = await resolveCallerProjectAccessLevel(
        apiAuthContextFromToolContext(ctx),
        project.id,
      );
      const mayEdit =
        access.kind === "full" ||
        (targetLocale
          ? grantScopeAllowsLocale(access.scope, "edit", targetLocale)
          : grantScopeAllowsAny(access.scope, "edit"));
      if (!mayEdit) return refuse("The person cannot raise queries in this project or language.");

      const string = input.stringId ? await findString(ctx, project.id, input.stringId) : null;
      if (input.stringId && !string) return refuse("The string was not found in this project.");

      const threadUrl = ctx.slackThreadId
        ? await getSlackThreadUrl({
            organizationId: ctx.organizationId,
            threadId: ctx.slackThreadId,
          })
        : null;
      const query = await issueSheetService.createIssue({
        organizationId: ctx.organizationId,
        projectId: project.id,
        actorUserId: ctx.localUserId,
        // Two people may ask about the same string.
        deduplicateLinkedIssues: false,
        body: {
          title: input.title,
          description: input.description,
          issueType: input.queryType,
          targetLocale,
          ...(string ? { translationKeyId: input.stringId, sourcePath: string.sourcePath } : {}),
          ...(threadUrl ? { linkKind: "url", linkLabel: "Slack thread", linkUrl: threadUrl } : {}),
        },
      });
      await enqueueQueryCreatedActivity({
        actorCredentialId: null,
        actorKind: "agent",
        actorUserId: ctx.localUserId,
        identifier: query.identifier,
        organizationId: ctx.organizationId,
        projectId: project.id,
        queryId: query.id,
        source: "slack",
      });

      const path = `/org/${encodeURIComponent(project.organizationSlug ?? "")}/issues/${encodeURIComponent(query.id)}`;
      return {
        success: true as const,
        identifier: query.identifier,
        title: query.title,
        projectName: project.name,
        url:
          project.organizationSlug && env.HYPERLOCALISE_PUBLIC_APP_URL
            ? new URL(path, env.HYPERLOCALISE_PUBLIC_APP_URL).toString()
            : null,
      };
    },
  });
}
