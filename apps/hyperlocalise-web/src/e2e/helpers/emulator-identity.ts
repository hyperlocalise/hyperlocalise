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
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";

import { syncWorkosIdentity, syncWorkosOrganization } from "@/api/auth/workos-sync";
import { cleanupWorkosTestRecords } from "@/api/test-cleanup";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { slugifyOrganizationName } from "@/lib/onboarding/slugify-organization-name";

import { assertEmulatorReady, createEmulatorWorkosClient, roleSlugForE2e } from "./emulator-client";

const POSTGRES_DEADLOCK_CODE = "40P01";
const CLEANUP_ATTEMPTS = 3;

export type PersonName = { firstName: string; lastName: string };

export type EmulatorIdentity = {
  email: string;
  /** Set only when the test chose it, so the app shows it before the person signs in too. */
  name?: PersonName;
  organizationName: string;
  organizationSlug: string;
  password: string;
  workosOrganizationId: string;
  workosUserId: string;
  workosMembershipId?: string;
};

async function createUniqueOrganizationSlug(baseName: string) {
  const baseSlug = slugifyOrganizationName(baseName);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = attempt === 0 ? baseSlug : `${baseSlug}-${attempt + 1}`;
    const [existing] = await db
      .select({ id: schema.organizations.id })
      .from(schema.organizations)
      .where(eq(schema.organizations.slug, candidate))
      .limit(1);
    if (!existing) {
      return candidate;
    }
  }

  return `${baseSlug}-${randomUUID().slice(0, 8)}`;
}

/**
 * Provisions a WorkOS user (and optionally an org + membership) in the emulator.
 *
 * When an organization is created, a matching local organization row is seeded
 * with a slug so `/dashboard` can redirect after AuthKit login. Membership and
 * user rows are still created by the real reconcile path on first authenticated
 * request — that is the point of replacing fixture auth.
 */
export async function provisionEmulatorIdentity(input: {
  mode: "admin" | "onboarding";
  role?: OrganizationMembershipRole;
  name?: PersonName;
  /** Their company's domain, for a test of what depends on it. */
  emailDomain?: string;
}): Promise<EmulatorIdentity> {
  await assertEmulatorReady();

  const workos = createEmulatorWorkosClient();
  const suffix = randomUUID().slice(0, 8);
  const email = `e2e-${suffix}@${input.emailDomain ?? "example.test"}`;
  const password = `e2e-password-${suffix}`;
  const { firstName, lastName } = input.name ?? {
    firstName: "E2E",
    lastName: input.mode === "onboarding" ? "Onboarding" : "Admin",
  };

  const user = await workos.userManagement.createUser({
    email,
    password,
    emailVerified: true,
    firstName,
    lastName,
  });

  if (input.mode === "onboarding") {
    return {
      email,
      name: input.name,
      organizationName: "",
      organizationSlug: "",
      password,
      workosOrganizationId: "",
      workosUserId: user.id,
    };
  }

  const organizationName = `E2E Org ${suffix}`;
  const organizationSlug = await createUniqueOrganizationSlug(organizationName);
  const organization = await workos.organizations.createOrganization({
    name: organizationName,
  });

  const membership = await workos.userManagement.createOrganizationMembership({
    organizationId: organization.id,
    userId: user.id,
    roleSlug: roleSlugForE2e(input.role ?? "admin"),
  });

  // Reconcile creates org rows without a slug; seed the slug so dashboard routing works.
  await syncWorkosOrganization(db, {
    workosOrganizationId: organization.id,
    name: organization.name,
    slug: organizationSlug,
  });

  return {
    email,
    name: input.name,
    organizationName,
    organizationSlug,
    password,
    workosOrganizationId: organization.id,
    workosUserId: user.id,
    workosMembershipId: membership.id,
  };
}

/**
 * Adds an existing emulator user to another identity's organization and syncs the
 * local membership, standing in for the `organization_membership.created` webhook
 * the emulator does not deliver. The membership is removed with that organization.
 */
export async function addEmulatorMembership(input: {
  user: EmulatorIdentity;
  organization: EmulatorIdentity;
  role?: OrganizationMembershipRole;
}) {
  const role = input.role ?? "admin";
  const workos = createEmulatorWorkosClient();
  const membership = await workos.userManagement.createOrganizationMembership({
    organizationId: input.organization.workosOrganizationId,
    userId: input.user.workosUserId,
    roleSlug: roleSlugForE2e(role),
  });

  await syncWorkosIdentity(db, {
    user: {
      workosUserId: input.user.workosUserId,
      email: input.user.email,
      ...input.user.name,
    },
    organization: {
      workosOrganizationId: input.organization.workosOrganizationId,
      name: input.organization.organizationName,
      slug: input.organization.organizationSlug,
    },
    membership: { workosMembershipId: membership.id, role },
  });

  return membership.id;
}

/**
 * After onboarding creates a workspace in WorkOS + Postgres, update the tracked
 * identity so suite teardown can delete the org/membership/local rows.
 */
export async function captureOnboardingWorkspace(identity: EmulatorIdentity) {
  if (!identity.workosUserId || identity.workosOrganizationId) {
    return identity;
  }

  const workos = createEmulatorWorkosClient();
  const page = await workos.userManagement.listOrganizationMemberships({
    userId: identity.workosUserId,
  });
  const memberships = await page.autoPagination();
  const membership = memberships[0];
  if (!membership) {
    return identity;
  }

  identity.workosOrganizationId = membership.organizationId;
  identity.workosMembershipId = membership.id;

  const [organization] = await db
    .select({
      name: schema.organizations.name,
      slug: schema.organizations.slug,
    })
    .from(schema.organizations)
    .where(eq(schema.organizations.workosOrganizationId, membership.organizationId))
    .limit(1);

  if (organization) {
    identity.organizationName = organization.name;
    identity.organizationSlug = organization.slug ?? "";
  }

  return identity;
}

/**
 * The web app may still be syncing the last page's sign-in. It locks the user and then the
 * workspace, and the cleanup the other way round, so Postgres can cancel the cleanup.
 */
async function cleanupRecordsWithRetry(input: Parameters<typeof cleanupWorkosTestRecords>[0]) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await cleanupWorkosTestRecords(input);
      return;
    } catch (error) {
      const isDeadlock = (error as { code?: string }).code === POSTGRES_DEADLOCK_CODE;
      if (!isDeadlock || attempt === CLEANUP_ATTEMPTS) {
        throw error;
      }
    }
  }
}

export async function cleanupEmulatorIdentities(identities: readonly EmulatorIdentity[]) {
  if (identities.length === 0) {
    return;
  }

  // Onboarding identities only learn their workspace ids once the workspace exists,
  // so resolve them here too — a spec that fails after creation never captures them.
  await Promise.allSettled(
    identities
      .filter((identity) => identity.workosUserId && !identity.workosOrganizationId)
      .map((identity) => captureOnboardingWorkspace(identity)),
  );

  const workosOrganizationIds = [
    ...new Set(identities.map((identity) => identity.workosOrganizationId).filter(Boolean)),
  ];
  const workosUserIds = [
    ...new Set(identities.map((identity) => identity.workosUserId).filter(Boolean)),
  ];
  const workosMembershipIds = [
    ...new Set(
      identities
        .map((identity) => identity.workosMembershipId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  if (workosOrganizationIds.length > 0 || workosUserIds.length > 0) {
    await cleanupRecordsWithRetry({ workosOrganizationIds, workosUserIds });
  }

  const workos = createEmulatorWorkosClient();

  await Promise.allSettled(
    workosMembershipIds.map((id) => workos.userManagement.deleteOrganizationMembership(id)),
  );

  await Promise.allSettled([
    ...workosOrganizationIds.map((id) => workos.organizations.deleteOrganization(id)),
    ...workosUserIds.map((id) => workos.userManagement.deleteUser(id)),
  ]);
}

export async function cleanupEmulatorIdentity(identity: EmulatorIdentity) {
  await cleanupEmulatorIdentities([identity]);
}
