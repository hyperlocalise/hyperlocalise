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

import type { ApiAuthContext } from "@/api/auth/workos";
import { db, schema } from "@/lib/database/client";
import type { Glossary as GlossaryRecord } from "@/lib/database/types";
import { resolveExternalTmsSecretMaterialForActor } from "@/lib/providers/shared/tms-provider-content";
import { getActiveOrganizationExternalTmsProviderCredentialRow } from "@/lib/providers/credentials/organization-external-tms-provider-credentials";

export type GlossaryProviderContext = {
  auth: ApiAuthContext;
  glossary: GlossaryRecord;
  actorUserId?: string | null;
  signal?: AbortSignal;
};

type CrowdinContext = {
  organizationId: string;
  externalProjectId: string;
  sourceLocale: string;
  targetLocales: string[];
  credential: typeof schema.organizationExternalTmsProviderCredentials.$inferSelect;
  secretMaterial: string;
  actorUserId?: string | null;
  signal?: AbortSignal;
};

export function parseId(value: string, label: string): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new Error(`invalid_crowdin_${label}`);
  }
  return id;
}

/** The connection a Crowdin glossary is read through, without its secret. */
export async function resolveCrowdinCredential(
  input: GlossaryProviderContext,
): Promise<Omit<CrowdinContext, "secretMaterial">> {
  const { glossary, auth } = input;
  if (glossary.externalProviderKind !== "crowdin" || !glossary.externalGlossaryId) {
    throw new Error("glossary_provider_not_supported");
  }

  const organizationId = auth.organization.localOrganizationId;
  const actorUserId = input.actorUserId ?? auth.user.localUserId;
  let credentialId = glossary.externalProviderCredentialId;
  if (!credentialId && glossary.externalProjectId) {
    const [project] = await db
      .select({ credentialId: schema.projects.externalProviderCredentialId })
      .from(schema.projects)
      .where(
        and(
          eq(schema.projects.organizationId, organizationId),
          eq(schema.projects.source, "external_tms"),
          eq(schema.projects.externalProviderKind, "crowdin"),
          eq(schema.projects.externalProjectId, glossary.externalProjectId),
        ),
      )
      .limit(1);
    credentialId = project?.credentialId ?? null;
  }
  if (!credentialId) {
    const activeCredential =
      await getActiveOrganizationExternalTmsProviderCredentialRow(organizationId);
    credentialId = activeCredential?.providerKind === "crowdin" ? activeCredential.id : null;
  }

  if (!credentialId || !glossary.externalProjectId) {
    throw new Error("provider_credential_not_found");
  }

  const [credential] = await db
    .select()
    .from(schema.organizationExternalTmsProviderCredentials)
    .where(
      and(
        eq(schema.organizationExternalTmsProviderCredentials.organizationId, organizationId),
        eq(schema.organizationExternalTmsProviderCredentials.id, credentialId),
        eq(schema.organizationExternalTmsProviderCredentials.providerKind, "crowdin"),
      ),
    )
    .limit(1);
  if (!credential) {
    throw new Error("provider_credential_not_found");
  }

  return {
    organizationId,
    externalProjectId: glossary.externalProjectId,
    sourceLocale: glossary.sourceLocale,
    targetLocales: [glossary.targetLocale, ...glossary.localeCoverage].filter(
      (locale): locale is string => Boolean(locale),
    ),
    credential,
    actorUserId,
    signal: input.signal,
  };
}

export async function resolveCrowdinContext(
  input: GlossaryProviderContext,
): Promise<CrowdinContext> {
  const context = await resolveCrowdinCredential(input);
  return {
    ...context,
    secretMaterial: await resolveExternalTmsSecretMaterialForActor(context),
  };
}

export function toCrowdinContext(input: CrowdinContext) {
  return {
    organizationId: input.organizationId,
    projectId: input.externalProjectId,
    externalProjectId: input.externalProjectId,
    credential: input.credential,
    sourceLocale: input.sourceLocale,
    targetLocales: input.targetLocales,
    secretMaterial: input.secretMaterial,
    signal: input.signal,
  };
}
