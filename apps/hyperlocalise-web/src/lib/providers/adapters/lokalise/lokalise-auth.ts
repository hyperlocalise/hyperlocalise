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

import { db, schema } from "@/lib/database/client";
import { getActiveOrganizationExternalTmsProviderCredentialRow } from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

export type LokaliseProjectCredential = {
  externalProjectId: string;
  credential: typeof schema.organizationExternalTmsProviderCredentials.$inferSelect;
};

export class LokaliseAuth {
  async loadProjectCredential(input: {
    organizationId: string;
    projectId: string;
  }): Promise<LokaliseProjectCredential | null> {
    const [project] = await db
      .select({
        externalProjectId: schema.projects.externalProjectId,
        externalProviderCredentialId: schema.projects.externalProviderCredentialId,
        externalProviderKind: schema.projects.externalProviderKind,
      })
      .from(schema.projects)
      .where(
        and(
          eq(schema.projects.id, input.projectId),
          eq(schema.projects.organizationId, input.organizationId),
          eq(schema.projects.externalProviderKind, "lokalise"),
          eq(schema.projects.source, "external_tms"),
        ),
      )
      .limit(1);

    if (project?.externalProjectId && project.externalProviderCredentialId) {
      const [credential] = await db
        .select()
        .from(schema.organizationExternalTmsProviderCredentials)
        .where(
          and(
            eq(
              schema.organizationExternalTmsProviderCredentials.organizationId,
              input.organizationId,
            ),
            eq(schema.organizationExternalTmsProviderCredentials.providerKind, "lokalise"),
            eq(
              schema.organizationExternalTmsProviderCredentials.id,
              project.externalProviderCredentialId,
            ),
          ),
        )
        .limit(1);

      if (credential) {
        return {
          externalProjectId: project.externalProjectId,
          credential,
        };
      }
    }

    const encodedProject = parseProviderProjectId(input.projectId);
    if (encodedProject?.providerKind !== "lokalise") {
      return null;
    }

    const credential = await getActiveOrganizationExternalTmsProviderCredentialRow(
      input.organizationId,
    );
    if (!credential || credential.providerKind !== "lokalise") {
      return null;
    }

    return {
      externalProjectId: encodedProject.externalProjectId,
      credential,
    };
  }
}

export const lokaliseAuth = new LokaliseAuth();
