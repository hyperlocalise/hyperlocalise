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

import type { ApiAuthContext, WorkosAuthIdentity } from "@/api/auth/workos";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { enrichAuthContextWithCapabilities } from "@/api/auth/policy";
import { OrganizationSlugUnresolvableError } from "@/api/auth/workos-session";
import { syncWorkosIdentity } from "@/api/auth/workos-sync";
import { db } from "@/lib/database/client";
import { resolveOrganizationMembershipAccessSource } from "@/lib/workos/membership-access";

export function withMembershipAccessSource<
  T extends { workosMembershipId: string | null; role: OrganizationMembershipRole },
>(membership: T) {
  return {
    ...membership,
    accessSource: resolveOrganizationMembershipAccessSource(membership.workosMembershipId),
  };
}

export function createWorkosIdentityWithRole(
  role: WorkosAuthIdentity["membership"]["role"],
): WorkosAuthIdentity {
  const suffix = randomUUID();

  return {
    user: {
      workosUserId: `user_${suffix}`,
      email: `${suffix}@example.com`,
    },
    organization: {
      workosOrganizationId: `org_${suffix}`,
      name: `Acme Org ${suffix}`,
      slug: `acme-org-${suffix}`,
    },
    membership: {
      workosMembershipId: `membership_${suffix}`,
      role,
    },
  };
}

export function createWorkosIdentity(): WorkosAuthIdentity {
  return createWorkosIdentityWithRole("admin");
}

export function toAuthOrganization(
  organization: Awaited<ReturnType<typeof syncWorkosIdentity>>["organization"],
  membership: Awaited<ReturnType<typeof syncWorkosIdentity>>["membership"],
) {
  return {
    workosOrganizationId: organization.workosOrganizationId,
    localOrganizationId: organization.id,
    name: organization.name,
    slug: organization.slug,
    membership: withMembershipAccessSource({
      workosMembershipId: membership.workosMembershipId,
      role: membership.role,
    }),
  };
}

export async function syncWorkosIdentityToAuthContext(identity: WorkosAuthIdentity) {
  const { user, organization, membership } = await syncWorkosIdentity(db, identity);
  const activeOrganization = toAuthOrganization(organization, membership);

  const authContext = enrichAuthContextWithCapabilities({
    user: {
      workosUserId: user.workosUserId,
      localUserId: user.id,
      email: user.email,
    },
    organizations: [activeOrganization],
    organization: activeOrganization,
    activeOrganization,
    membership: withMembershipAccessSource({
      workosMembershipId: membership.workosMembershipId,
      role: membership.role,
    }),
    activeTeam: null,
  });

  return {
    authContext,
    identity,
    membership,
    organization,
    user,
  };
}

export function switchAuthContextOrganization(
  authContext: ApiAuthContext,
  organizationSlug: string | undefined,
) {
  if (!organizationSlug || authContext.organization.slug == null) {
    return authContext;
  }

  const activeOrganization = authContext.organizations.find(
    (organization) => organization.slug === organizationSlug,
  );

  // Production (`selectActiveOrganization`) rejects a slug the person is not a
  // member of. Falling back to their own organization here would let a route
  // that ignores the slug pass a cross-organization test.
  if (!activeOrganization) {
    throw new OrganizationSlugUnresolvableError(organizationSlug);
  }

  return enrichAuthContextWithCapabilities({
    ...authContext,
    organization: activeOrganization,
    activeOrganization,
    membership: withMembershipAccessSource({
      workosMembershipId: activeOrganization.membership.workosMembershipId ?? null,
      role: activeOrganization.membership.role,
    }),
  });
}
