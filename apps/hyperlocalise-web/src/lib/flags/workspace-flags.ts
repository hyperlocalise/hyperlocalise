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
import { redirect } from "next/navigation";
import { flag, type Flag } from "flags/next";
import { and, eq } from "drizzle-orm";

import { readAiDisabledBy } from "@/lib/ai/ai-policy";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import {
  isAutumnBooleanFeatureEnabled,
  type AutumnBooleanFeatureId,
} from "@/lib/billing/autumn-boolean-feature-access";
import { isAutumnBooleanFeatureShown } from "@/lib/billing/autumn-boolean-feature-cache";
import { db, schema } from "@/lib/database/client";
import type { AppAuthContext } from "@/lib/workos/app-auth";

import { createWorkosIdentify } from "./identify-workos-context";
import { workosAdapter } from "./workos-adapter";
import {
  WORKSPACE_DECIDE_MEDIA_FLAG,
  WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG,
  WORKSPACE_DOMAIN_SEARCH_DATA_FLAG,
  WORKSPACE_EXTERNAL_TMS_FLAG,
  WORKSPACE_FEATURE_UNAVAILABLE_REASON,
  WORKSPACE_GLOSSARY_SEARCH_FLAG,
  WORKSPACE_HARMONIA_READS_FLAG,
  WORKSPACE_EVALS_FLAG,
  WORKSPACE_UX_AUDIT_FLAG,
  WORKSPACE_LARA_THINK_FLAG,
  WORKSPACE_LARA_TRANSLATION_FLAG,
  WORKSPACE_QA_VALIDATE_LAMBDA_FLAG,
  WORKSPACE_QE_VISUAL_CONTEXT_FLAG,
  WORKSPACE_QUERY_AGENT_REPLIES_FLAG,
  WORKSPACE_TRANSLATE_VISUAL_CONTEXT_FLAG,
  WORKSPACE_VISUAL_MOCK_FLAG,
  type WorkosFlagEntities,
  type WorkspaceFeatureFlagState,
} from "./workos-flag-entities";

export {
  annotateNavigationByWorkspaceFlags,
  annotateNavigationItemsWithWorkspaceFlags,
  filterNavigationByWorkspaceFlags,
  filterNavigationItemsByWorkspaceFlags,
  groupPreviewNavigationGroups,
} from "./workspace-flag-navigation";

export const workspaceVisualMockFlag = flag<boolean, WorkosFlagEntities>({
  key: WORKSPACE_VISUAL_MOCK_FLAG,
  defaultValue: false,
  description: "Visual mock skill for repository-backed Hyperlocalise agent previews.",
  adapter: workosAdapter(),
});

export const workspaceExternalTmsFlag = flag<boolean, WorkosFlagEntities>({
  key: WORKSPACE_EXTERNAL_TMS_FLAG,
  defaultValue: false,
  description: "Connect and use external translation management systems.",
  adapter: workosAdapter(),
});

// Use the same organization-only identity for members and background jobs.
export async function externalTmsEnabled(workosOrganizationId: string) {
  if (!workosOrganizationId) return false;
  try {
    // No browser cookies or flag overrides. Workers must reach the same decision.
    return (
      (await workspaceExternalTmsFlag.run({
        request: new Request("https://localhost/"),
        identify: { organization: { id: workosOrganizationId } },
      })) === true
    );
  } catch {
    return false;
  }
}

export const workspaceGlossarySearchFlag = flag<boolean, WorkosFlagEntities>({
  key: WORKSPACE_GLOSSARY_SEARCH_FLAG,
  defaultValue: false,
  description:
    "Conversational agent glossary search (native and Crowdin) for terminology-safe advice.",
  adapter: workosAdapter(),
});

export const workspaceEvalsFlag = flag<boolean, WorkosFlagEntities>({
  key: WORKSPACE_EVALS_FLAG,
  defaultValue: false,
  description: "Evals that compare two models or prompts on approved strings.",
  adapter: workosAdapter(),
});

export const workspaceUxAuditFlag = flag<boolean, WorkosFlagEntities>({
  key: WORKSPACE_UX_AUDIT_FLAG,
  defaultValue: false,
  description: "UX audits: a website checked as visitors from several markets.",
  adapter: workosAdapter(),
});

export const workspaceHarmoniaReadsFlag = flag<boolean, WorkosFlagEntities>({
  key: WORKSPACE_HARMONIA_READS_FLAG,
  defaultValue: false,
  description: "The content editor follows changes live through Harmonia instead of re-reading.",
  adapter: workosAdapter(),
});

export const workspaceQueryAgentRepliesFlag = flag<boolean, WorkosFlagEntities>({
  key: WORKSPACE_QUERY_AGENT_REPLIES_FLAG,
  defaultValue: false,
  description: "People can mention the agent in a query to get the string's context as a reply.",
  adapter: workosAdapter(),
});

export const workspaceDecideMediaFlag = flag<boolean, WorkosFlagEntities>({
  key: WORKSPACE_DECIDE_MEDIA_FLAG,
  defaultValue: false,
  description: "Image and video inputs on the visual workflow Decide step (Gemini Decision 1).",
  adapter: workosAdapter(),
});

export const workspaceFileTranslationPipelineFlag = flag<boolean, WorkosFlagEntities>({
  key: WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG,
  defaultValue: false,
  description: "File translation jobs run on the queued Go pipeline instead of the sandbox.",
  adapter: workosAdapter(),
});

export const workspaceQaValidateLambdaFlag = flag<boolean, WorkosFlagEntities>({
  key: WORKSPACE_QA_VALIDATE_LAMBDA_FLAG,
  defaultValue: false,
  description: "QA scans run their rule checks in the qa-validate Lambda instead of the sandbox.",
  adapter: workosAdapter(),
});

export const workspaceQeVisualContextFlag = flag<boolean, WorkosFlagEntities>({
  key: WORKSPACE_QE_VISUAL_CONTEXT_FLAG,
  defaultValue: false,
  description: "Send bound screenshots with the QA scan's quality estimate to Gemini Decision 1.",
  adapter: workosAdapter(),
});

export const workspaceTranslateVisualContextFlag = flag<boolean, WorkosFlagEntities>({
  key: WORKSPACE_TRANSLATE_VISUAL_CONTEXT_FLAG,
  defaultValue: false,
  description: "Send bound screenshots of short UI strings with their AI translation.",
  adapter: workosAdapter(),
});

export const workspaceDomainSearchDataFlag = flag<boolean, WorkosFlagEntities>({
  key: WORKSPACE_DOMAIN_SEARCH_DATA_FLAG,
  defaultValue: false,
  description:
    "Everything in Domains that comes from DataForSEO: overview, market suggestions, keywords and ranks.",
  adapter: workosAdapter(),
});

export const workspaceLaraTranslationFlag = flag<boolean, WorkosFlagEntities>({
  key: WORKSPACE_LARA_TRANSLATION_FLAG,
  defaultValue: false,
  description: "Lara machine translation can be chosen for translations.",
  adapter: workosAdapter(),
});

export const workspaceLaraThinkFlag = flag<boolean, WorkosFlagEntities>({
  key: WORKSPACE_LARA_THINK_FLAG,
  defaultValue: false,
  description: "Lara Think can be chosen for translations, where Lara can.",
  adapter: workosAdapter(),
});

export async function evaluateWorkspaceFeatureFlags(
  auth: Pick<AppAuthContext, "activeOrganization" | "user">,
): Promise<WorkspaceFeatureFlagState> {
  const identify = () => createWorkosIdentify(auth);
  const organizationId = auth.activeOrganization.localOrganizationId;

  const [
    aiFeatures,
    automations,
    knowledge,
    visualMock,
    glossarySearch,
    externalTms,
    visualWorkflows,
    queriesBoard,
    domainSearchData,
    aiDisabledBy,
    uxAudit,
  ] = await Promise.all([
    isAutumnBooleanFeatureShown({
      organizationId,
      featureId: autumnFeatureIds.aiFeatures,
    }),
    isAutumnBooleanFeatureShown({
      organizationId,
      featureId: autumnFeatureIds.automations,
    }),
    isAutumnBooleanFeatureShown({
      organizationId,
      featureId: autumnFeatureIds.guidelines,
    }),
    workspaceVisualMockFlag.run({ identify }),
    workspaceGlossarySearchFlag.run({ identify }),
    externalTmsEnabled(auth.activeOrganization.workosOrganizationId),
    isAutumnBooleanFeatureShown({
      organizationId,
      featureId: autumnFeatureIds.automationWorkflow,
    }),
    isAutumnBooleanFeatureShown({
      organizationId,
      featureId: autumnFeatureIds.queriesBoard,
    }),
    workspaceDomainSearchDataFlag.run({ identify }),
    readAiDisabledBy({ organizationId, projectId: null }),
    workspaceUxAuditFlag.run({ identify }),
  ]);

  return {
    aiFeatures,
    domainSearchData,
    aiDisabled: aiDisabledBy !== null,
    automations,
    knowledge,
    visualMock,
    visualWorkflows,
    queriesBoard,
    glossarySearch,
    uxAudit,
    externalTms,
  };
}

/** For pages: the answer can be up to a minute old. Anything that enforces the plan asks Autumn. */
export async function getAutumnWorkspaceBooleanFeatureEnabled(
  featureId: AutumnBooleanFeatureId,
  auth: Pick<AppAuthContext, "activeOrganization" | "user">,
): Promise<boolean> {
  return isAutumnBooleanFeatureShown({
    organizationId: auth.activeOrganization.localOrganizationId,
    featureId,
  });
}

export async function requireAutumnWorkspaceBooleanFeature(
  featureId: AutumnBooleanFeatureId,
  auth: Pick<AppAuthContext, "activeOrganization" | "user">,
) {
  const enabled = await getAutumnWorkspaceBooleanFeatureEnabled(featureId, auth);

  if (enabled) {
    return;
  }

  const organizationSlug = auth.activeOrganization.slug;
  if (organizationSlug) {
    redirect(`/org/${organizationSlug}/dashboard?reason=${WORKSPACE_FEATURE_UNAVAILABLE_REASON}`);
  }

  redirect("/auth/select-organization");
}

export async function resolveWorkspaceVisualMockFlag(input: {
  organizationId: string;
  localUserId: string;
  dbClient?: Pick<typeof db, "select">;
}) {
  const dbClient = input.dbClient ?? db;
  if (typeof dbClient.select !== "function") {
    return false;
  }

  try {
    const [identity] = await dbClient
      .select({
        workosOrganizationId: schema.organizations.workosOrganizationId,
        workosUserId: schema.users.workosUserId,
      })
      .from(schema.organizationMemberships)
      .innerJoin(
        schema.organizations,
        eq(schema.organizations.id, schema.organizationMemberships.organizationId),
      )
      .innerJoin(schema.users, eq(schema.users.id, schema.organizationMemberships.userId))
      .where(
        and(
          eq(schema.organizationMemberships.organizationId, input.organizationId),
          eq(schema.organizationMemberships.userId, input.localUserId),
        ),
      )
      .limit(1);

    if (!identity) {
      return false;
    }

    return workspaceVisualMockFlag.run({
      identify: () => ({
        organization: { id: identity.workosOrganizationId },
        user: { id: identity.workosUserId },
      }),
    });
  } catch {
    return false;
  }
}

/**
 * Resolves the Autumn `guidelines` entitlement from an internal organizationId. Works for
 * callers with no live HTTP auth context — background jobs, queue workers, and
 * workspace-automation tool calls — as well as API routes.
 *
 * An automation's stored toolConfig (set once, possibly before the plan lost Guidelines, or via
 * direct API access that skips UI validation) could otherwise keep reaching recall_memory and
 * reading guideline documents on a schedule. Call this at the point of use, not just at
 * config-save time, so losing the entitlement actually stops in-flight automations too.
 */
export async function resolveWorkspaceKnowledgeFlag(input: {
  organizationId: string;
}): Promise<boolean> {
  try {
    return await isAutumnBooleanFeatureEnabled({
      organizationId: input.organizationId,
      featureId: autumnFeatureIds.guidelines,
    });
  } catch {
    return false;
  }
}

export async function getWorkosOrganizationId(organizationId: string) {
  const [organization] = await db
    .select({ workosOrganizationId: schema.organizations.workosOrganizationId })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, organizationId))
    .limit(1);
  return organization?.workosOrganizationId;
}

/**
 * Reads a WorkOS flag for an organization alone, for work with no signed-in user such as
 * workflow runs and QA scans. False when the flag or the organization cannot be read.
 */
export async function resolveOrganizationWorkspaceFlag(
  workspaceFlag: Flag<boolean, WorkosFlagEntities>,
  input: { organizationId: string },
): Promise<boolean> {
  try {
    const workosOrganizationId = await getWorkosOrganizationId(input.organizationId);
    if (!workosOrganizationId) return false;
    const enabled = await workspaceFlag.run({
      identify: { organization: { id: workosOrganizationId } },
    });
    return enabled === true;
  } catch {
    return false;
  }
}

/** Whether a workspace's file translation jobs run on the queued Go pipeline. */
export async function resolveWorkspaceFileTranslationPipelineFlag(input: {
  organizationId: string;
}): Promise<boolean> {
  return resolveOrganizationWorkspaceFlag(workspaceFileTranslationPipelineFlag, input);
}

/** Whether a workflow run may send image and video inputs to a decision model. */
export async function resolveWorkspaceDecideMediaFlag(input: {
  organizationId: string;
}): Promise<boolean> {
  return resolveOrganizationWorkspaceFlag(workspaceDecideMediaFlag, input);
}

/** Whether a QA scan runs its rule checks in the qa-validate Lambda. */
export async function resolveWorkspaceQaValidateLambdaFlag(input: {
  organizationId: string;
}): Promise<boolean> {
  return resolveOrganizationWorkspaceFlag(workspaceQaValidateLambdaFlag, input);
}

/** Whether a QA scan may send bound screenshots with its quality estimate. */
export async function resolveWorkspaceQeVisualContextFlag(input: {
  organizationId: string;
}): Promise<boolean> {
  return resolveOrganizationWorkspaceFlag(workspaceQeVisualContextFlag, input);
}

/** Whether a string translation job may send bound screenshots with short UI strings. */
export async function resolveWorkspaceTranslateVisualContextFlag(input: {
  organizationId: string;
}): Promise<boolean> {
  return resolveOrganizationWorkspaceFlag(workspaceTranslateVisualContextFlag, input);
}

export async function getWorkspaceFeatureFlagEnabled(
  workspaceFlag: Flag<boolean, WorkosFlagEntities>,
  auth: Pick<AppAuthContext, "activeOrganization" | "user">,
): Promise<boolean> {
  try {
    return (await workspaceFlag.run({ identify: () => createWorkosIdentify(auth) })) === true;
  } catch {
    return false;
  }
}

export async function requireWorkspaceFeatureFlag(
  workspaceFlag: Flag<boolean, WorkosFlagEntities>,
  auth: Pick<AppAuthContext, "activeOrganization" | "user">,
) {
  const enabled = await workspaceFlag.run({ identify: () => createWorkosIdentify(auth) });

  if (enabled) {
    return;
  }

  const organizationSlug = auth.activeOrganization.slug;
  if (organizationSlug) {
    redirect(`/org/${organizationSlug}/dashboard?reason=${WORKSPACE_FEATURE_UNAVAILABLE_REASON}`);
  }

  redirect("/auth/select-organization");
}
