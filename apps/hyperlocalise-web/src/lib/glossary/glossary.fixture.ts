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
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";

export function createGlossaryTestFixture() {
  const authFixture = createAuthTestFixture();

  async function createStoredGlossaryFixture() {
    const { identity, organization, user } = await authFixture.createLocalWorkosIdentity();

    const [glossary] = await db
      .insert(schema.glossaries)
      .values({
        organizationId: organization.id,
        createdByUserId: user.id,
        name: "Test Glossary",
        description: "Test description",
        sourceLocale: "en",
        targetLocale: "es",
      })
      .returning();

    return { identity, organization, user, glossary };
  }

  return {
    authHeadersFor: authFixture.authHeadersFor,
    cleanup: authFixture.cleanup,
    createStoredGlossaryFixture,
    createLocalWorkosIdentity: authFixture.createLocalWorkosIdentity,
    createWorkosIdentity: authFixture.createWorkosIdentity,
    createWorkosIdentityForOrganization: authFixture.createWorkosIdentityForOrganization,
    createWorkosIdentityWithRole: authFixture.createWorkosIdentityWithRole,
    getLocalUserId: authFixture.getLocalUserId,
  };
}
