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

import {
  buildAccessibleJobsWhere,
  buildAccessibleProjectsWhere,
  buildProjectLinkedGlossaryWhere,
  buildProjectLinkedMemoryWhere,
  canAccessGlossary,
  canAccessMemory,
  canAccessProject,
  canAccessStoredFile,
  glossaryReadsLocaleWhere,
  memoryReadsLocaleWhere,
  type StoredFileAccessInput,
} from "@/api/auth/team-access";
import type { ApiAuthContext } from "@/api/auth/workos";
import * as schema from "@/lib/database/schema";
import type { ToolContext } from "@/lib/agent-contracts/tool-context";
import {
  isLiveProviderMemoryId,
  parseLiveProviderGlossaryId,
} from "@/lib/providers/jobs/tms-provider-resource-id";
import { resolveOrganizationMembershipAccessSource } from "@/lib/workos/membership-access";

function organizationRecord(ctx: ToolContext) {
  return {
    workosOrganizationId: "",
    localOrganizationId: ctx.organizationId,
    name: "",
    slug: null as string | null,
    membership: {
      workosMembershipId: null as string | null,
      role: ctx.membershipRole,
      accessSource: resolveOrganizationMembershipAccessSource(null),
    },
  };
}

/** Minimal auth snapshot so agent tools reuse REST API team scoping. */
export function apiAuthContextFromToolContext(ctx: ToolContext): ApiAuthContext {
  const organization = organizationRecord(ctx);

  return {
    user: {
      workosUserId: "",
      localUserId: ctx.localUserId,
      email: "",
    },
    organizations: [],
    organization,
    activeOrganization: organization,
    membership: organization.membership,
    activeTeam: null,
    capabilities: [],
    readsForAi: true,
  };
}

function projectAccessOptions(ctx: ToolContext) {
  return {
    includeGrants: ctx.includeProjectGrants === true,
    ...(ctx.projectGrantLocale ? { grantLocale: ctx.projectGrantLocale } : {}),
  };
}

export function toolAccessibleProjectsWhere(ctx: ToolContext) {
  return buildAccessibleProjectsWhere(
    apiAuthContextFromToolContext(ctx),
    projectAccessOptions(ctx),
  );
}

export function toolAccessibleJobsWhere(ctx: ToolContext) {
  return buildAccessibleJobsWhere(apiAuthContextFromToolContext(ctx), projectAccessOptions(ctx));
}

export function toolProjectLinkedGlossaryWhere(ctx: ToolContext) {
  return buildProjectLinkedGlossaryWhere(
    apiAuthContextFromToolContext(ctx),
    projectAccessOptions(ctx),
  );
}

export function toolProjectLinkedMemoryWhere(ctx: ToolContext) {
  return buildProjectLinkedMemoryWhere(
    apiAuthContextFromToolContext(ctx),
    projectAccessOptions(ctx),
  );
}

/** The glossaries the person can open and read in this language. */
export async function toolReadableGlossaryWhere(ctx: ToolContext, targetLocale: string) {
  return and(
    await toolProjectLinkedGlossaryWhere(ctx),
    glossaryReadsLocaleWhere(apiAuthContextFromToolContext(ctx), targetLocale),
  )!;
}

/** The memories the person can open and read in this target language. */
export async function toolReadableMemoryWhere(ctx: ToolContext, targetLocale: string) {
  return and(
    await toolProjectLinkedMemoryWhere(ctx),
    memoryReadsLocaleWhere(apiAuthContextFromToolContext(ctx), targetLocale),
  )!;
}

export async function toolCanReadGlossaryLocale(
  ctx: ToolContext,
  glossaryId: string,
  targetLocale: string,
) {
  const [glossary] = await ctx.db
    .select({ id: schema.glossaries.id })
    .from(schema.glossaries)
    .where(
      and(eq(schema.glossaries.id, glossaryId), await toolReadableGlossaryWhere(ctx, targetLocale)),
    )
    .limit(1);
  return Boolean(glossary);
}

export async function toolCanReadMemoryLocale(
  ctx: ToolContext,
  memoryId: string,
  targetLocale: string,
) {
  const [memory] = await ctx.db
    .select({ id: schema.memories.id })
    .from(schema.memories)
    .where(and(eq(schema.memories.id, memoryId), await toolReadableMemoryWhere(ctx, targetLocale)))
    .limit(1);
  return Boolean(memory);
}

export async function toolCanAccessProject(ctx: ToolContext, projectId: string) {
  return canAccessProject(apiAuthContextFromToolContext(ctx), projectId, projectAccessOptions(ctx));
}

export function toolCanAccessGlossary(ctx: ToolContext, glossaryId: string) {
  return canAccessGlossary(
    apiAuthContextFromToolContext(ctx),
    glossaryId,
    projectAccessOptions(ctx),
  );
}

export function toolCanAccessMemory(ctx: ToolContext, memoryId: string) {
  return canAccessMemory(apiAuthContextFromToolContext(ctx), memoryId, projectAccessOptions(ctx));
}

/** Single-query glossary fetch with team scoping (replaces check + select). */
export async function toolGetAccessibleGlossary(ctx: ToolContext, glossaryId: string) {
  if (parseLiveProviderGlossaryId(glossaryId)) {
    return null;
  }

  const [glossary] = await ctx.db
    .select()
    .from(schema.glossaries)
    .where(and(eq(schema.glossaries.id, glossaryId), await toolProjectLinkedGlossaryWhere(ctx)))
    .limit(1);

  return glossary ?? null;
}

/** Single-query memory fetch with team scoping (replaces check + select). */
export async function toolGetAccessibleMemory(ctx: ToolContext, memoryId: string) {
  if (isLiveProviderMemoryId(memoryId)) {
    return null;
  }

  const [memory] = await ctx.db
    .select()
    .from(schema.memories)
    .where(and(eq(schema.memories.id, memoryId), await toolProjectLinkedMemoryWhere(ctx)))
    .limit(1);

  return memory ?? null;
}

export function toolGlossaryOrgMutationWhere(ctx: ToolContext, glossaryId: string) {
  return and(
    eq(schema.glossaries.id, glossaryId),
    eq(schema.glossaries.organizationId, ctx.organizationId),
  );
}

export function toolMemoryOrgMutationWhere(ctx: ToolContext, memoryId: string) {
  return and(
    eq(schema.memories.id, memoryId),
    eq(schema.memories.organizationId, ctx.organizationId),
  );
}

export async function toolCanAccessStoredFile(ctx: ToolContext, file: StoredFileAccessInput) {
  const auth = apiAuthContextFromToolContext(ctx);

  // A file of the conversation the agent is answering in: the person is already in it.
  if (!file.sourceInteractionId || file.sourceInteractionId === ctx.conversationId) {
    return canAccessStoredFile(
      auth,
      { ...file, sourceInteractionId: null },
      projectAccessOptions(ctx),
    );
  }

  // Chat ownership goes by email, which the tool context does not carry.
  const [user] = await ctx.db
    .select({ email: schema.users.email })
    .from(schema.users)
    .where(eq(schema.users.id, ctx.localUserId))
    .limit(1);
  return canAccessStoredFile(
    { ...auth, user: { ...auth.user, email: user?.email ?? auth.user.email } },
    file,
    projectAccessOptions(ctx),
  );
}
