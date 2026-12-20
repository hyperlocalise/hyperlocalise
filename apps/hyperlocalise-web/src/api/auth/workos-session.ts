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
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { withAuth } from "@/lib/workos/server-auth";

import { getVisibleTeamIds, hasOrganizationWideProjectAccess } from "@/api/auth/team-access";
import { enrichAuthContextWithCapabilities } from "@/api/auth/policy";
import { refuseVendorUnlessAllowed } from "@/api/auth/vendor-access";
import { vendorTeamMemberSql } from "@/lib/workos/vendor-membership";
import {
  assertWorkosMembershipReconcileAllowsAccess,
  reconcileWorkosMembershipsForUser,
} from "@/api/auth/workos-membership-reconcile";
import { promoteInvitedPlaceholderUser } from "@/api/auth/workos-sync";
import type { ApiAuthContext } from "@/api/auth/workos";
import { db, schema } from "@/lib/database/client";
import { excludeReplacingWorkosMembershipSql } from "@/lib/workos/constants";
import { hasPendingOrganizationMembershipForWorkosUser } from "@/lib/workos/missing-organization-access";
import { resolveOrganizationMembershipAccessSource } from "@/lib/workos/membership-access";

type ResolveApiAuthContextOptions = {
  cookie?: string;
  organizationSlug?: string;
  teamSlug?: string;
  session?: Awaited<ReturnType<typeof withAuth>>;
  /**
   * Only the routes and pages opened to vendors pass true (`vendor-access.ts`). Everywhere
   * else a vendor is refused here with `VendorAccessDeniedError`.
   */
  allowVendor?: boolean;
};

type OrganizationMembershipRecord = {
  workosUserId: string;
  localUserId: string;
  email: string;
  workosOrganizationId: string;
  localOrganizationId: string;
  organizationName: string;
  organizationSlug: string | null;
  workosMembershipId: string | null;
  role: ApiAuthContext["membership"]["role"];
  inVendorTeam: boolean;
};

export class StaleOrganizationSlugError extends Error {
  constructor(
    readonly requestedSlug: string,
    readonly currentSlug: string,
    readonly inVendorTeam = false,
  ) {
    super("stale_organization_slug");
  }
}

/** Signed-in user requested a slug that is not in their active memberships. */
export class OrganizationSlugUnresolvableError extends Error {
  constructor(readonly requestedSlug: string) {
    super("organization_slug_unresolvable");
  }
}

/**
 * Best-effort redirect target when a URL still uses an old organization slug.
 *
 * Without slug history we can only infer renames when (a) the WorkOS session's
 * active organization id matches a renamed workspace, or (b) the stale slug still
 * exists on an archived organization row. Members who follow shared links to a
 * renamed-but-still-active workspace while their session points elsewhere cannot
 * be auto-redirected; they receive {@link OrganizationSlugUnresolvableError}
 * and are sent to the organization picker instead of access denied.
 */
async function resolveStaleSlugRedirectTarget(input: {
  requestedSlug: string;
  organizations: ApiAuthContext["organizations"];
  workosOrganizationId?: string | null;
  workosUserId: string;
}): Promise<string | null> {
  const { organizations, workosOrganizationId, requestedSlug, workosUserId } = input;

  if (workosOrganizationId) {
    const sessionOrganization = organizations.find(
      (item) => item.workosOrganizationId === workosOrganizationId && item.slug,
    );
    if (sessionOrganization?.slug && sessionOrganization.slug !== requestedSlug) {
      return sessionOrganization.slug;
    }
  }

  const [archivedMembership] = await db
    .select({ id: schema.organizations.id })
    .from(schema.organizationMemberships)
    .innerJoin(schema.users, eq(schema.organizationMemberships.userId, schema.users.id))
    .innerJoin(
      schema.organizations,
      eq(schema.organizationMemberships.organizationId, schema.organizations.id),
    )
    .where(
      and(
        eq(schema.users.workosUserId, workosUserId),
        eq(schema.organizations.slug, requestedSlug),
        eq(schema.organizations.lifecycleStatus, "archived"),
      ),
    )
    .limit(1);

  if (!archivedMembership) {
    return null;
  }

  const activeSlug = organizations.find((item) => item.slug)?.slug;
  if (activeSlug) {
    return activeSlug;
  }

  throw new Error("archived_organization_access");
}

async function selectActiveOrganization(
  organizations: ApiAuthContext["organizations"],
  options: {
    organizationSlug?: string;
    workosOrganizationId?: string | null;
    workosUserId: string;
  },
) {
  if (options.organizationSlug) {
    const organization = organizations.find((item) => item.slug === options.organizationSlug);

    if (!organization) {
      const currentSlug = await resolveStaleSlugRedirectTarget({
        requestedSlug: options.organizationSlug,
        organizations,
        workosOrganizationId: options.workosOrganizationId,
        workosUserId: options.workosUserId,
      });

      if (currentSlug) {
        throw new StaleOrganizationSlugError(options.organizationSlug, currentSlug);
      }

      if (organizations.length > 0) {
        throw new OrganizationSlugUnresolvableError(options.organizationSlug);
      }

      throw new Error("organization_access_denied");
    }

    return organization;
  }

  if (options.workosOrganizationId) {
    const organization = organizations.find(
      (item) => item.workosOrganizationId === options.workosOrganizationId,
    );

    if (organization) {
      return organization;
    }
  }

  return organizations[0] ?? null;
}

async function resolveActiveTeam(
  auth: Pick<ApiAuthContext, "user" | "activeOrganization" | "membership">,
  teamSlug?: string,
): Promise<ApiAuthContext["activeTeam"]> {
  const organizationId = auth.activeOrganization.localOrganizationId;
  const visibleTeamIds = await getVisibleTeamIds({
    user: auth.user,
    activeOrganization: auth.activeOrganization,
    membership: auth.membership,
  } as ApiAuthContext);

  if (visibleTeamIds.length === 0) {
    return null;
  }

  const teamConditions = [
    eq(schema.teams.organizationId, organizationId),
    inArray(schema.teams.id, visibleTeamIds),
    // A vendor team is never anyone's working team: it holds no projects.
    eq(schema.teams.isVendor, false),
  ];

  if (teamSlug) {
    teamConditions.push(eq(schema.teams.slug, teamSlug));
  }

  const [team] = await db
    .select({
      id: schema.teams.id,
      slug: schema.teams.slug,
      name: schema.teams.name,
    })
    .from(schema.teams)
    .where(and(...teamConditions))
    .orderBy(schema.teams.slug)
    .limit(1);

  if (!team) {
    return null;
  }

  return resolveActiveTeamMembership(auth, team);
}

async function resolveActiveTeamMembership(
  auth: Pick<ApiAuthContext, "user" | "membership">,
  team: { id: string; slug: string; name: string },
): Promise<ApiAuthContext["activeTeam"]> {
  if (hasOrganizationWideProjectAccess({ membership: auth.membership } as ApiAuthContext)) {
    return {
      id: team.id,
      slug: team.slug,
      name: team.name,
      role: "manager",
    };
  }

  const [membership] = await db
    .select({ role: schema.teamMemberships.role })
    .from(schema.teamMemberships)
    .where(
      and(
        eq(schema.teamMemberships.teamId, team.id),
        eq(schema.teamMemberships.userId, auth.user.localUserId),
      ),
    )
    .limit(1);

  if (!membership) {
    return null;
  }

  return {
    id: team.id,
    slug: team.slug,
    name: team.name,
    role: membership.role,
  };
}

async function hasActiveLocalMembershipInWorkosOrganization(
  workosUserId: string,
  workosOrganizationId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: schema.organizationMemberships.id })
    .from(schema.organizationMemberships)
    .innerJoin(schema.users, eq(schema.organizationMemberships.userId, schema.users.id))
    .innerJoin(
      schema.organizations,
      eq(schema.organizationMemberships.organizationId, schema.organizations.id),
    )
    .where(
      and(
        eq(schema.users.workosUserId, workosUserId),
        eq(schema.organizations.workosOrganizationId, workosOrganizationId),
        eq(schema.organizations.lifecycleStatus, "active"),
        isNotNull(schema.organizationMemberships.workosMembershipId),
        excludeReplacingWorkosMembershipSql(schema.organizationMemberships.workosMembershipId),
      ),
    )
    .limit(1);

  return Boolean(row);
}

export async function resolveApiAuthContextFromSession(
  options: ResolveApiAuthContextOptions = {},
): Promise<ApiAuthContext | null> {
  const session = options.session ?? (await withAuth());

  if (!session.user) {
    return null;
  }

  const promotedPlaceholder = session.user.email
    ? await promoteInvitedPlaceholderUser(db, {
        email: session.user.email,
        workosUserId: session.user.id,
      })
    : false;

  const hasPendingLocalMembership = await hasPendingOrganizationMembershipForWorkosUser(
    session.user.id,
  );

  // A session organization with no local membership yet (an invitation just accepted in
  // WorkOS) must reconcile now. Once it is synced, the reconcile TTL applies: forcing it on
  // every request costs a WorkOS call and a dozen queries per page load.
  const sessionOrganizationNeedsSync = session.organizationId
    ? !(await hasActiveLocalMembershipInWorkosOrganization(session.user.id, session.organizationId))
    : false;

  const reconcileResult = await reconcileWorkosMembershipsForUser(db, {
    workosUserId: session.user.id,
    email: session.user.email,
    firstName: session.user.firstName ?? undefined,
    lastName: session.user.lastName ?? undefined,
    avatarUrl: session.user.profilePictureUrl ?? undefined,
    // Check only the session organization when it is not synced yet: that is the one access
    // waits on. Otherwise reconcile every membership. A scoped check never refreshes the
    // reconcile TTL, so scoping it here would call WorkOS on every request once the TTL
    // expired. Pending local invites may belong to another organization, so they reconcile
    // everything too.
    workosOrganizationId:
      sessionOrganizationNeedsSync && !hasPendingLocalMembership
        ? (session.organizationId ?? undefined)
        : undefined,
    force: promotedPlaceholder || sessionOrganizationNeedsSync || hasPendingLocalMembership,
  });

  await assertWorkosMembershipReconcileAllowsAccess(db, session.user.id, reconcileResult);

  const memberships = await db
    .select({
      workosUserId: schema.users.workosUserId,
      localUserId: schema.users.id,
      email: schema.users.email,
      workosOrganizationId: schema.organizations.workosOrganizationId,
      localOrganizationId: schema.organizations.id,
      organizationName: schema.organizations.name,
      organizationSlug: schema.organizations.slug,
      workosMembershipId: schema.organizationMemberships.workosMembershipId,
      role: schema.organizationMemberships.role,
      inVendorTeam: vendorTeamMemberSql(schema.users.id, schema.organizations.id),
    })
    .from(schema.organizationMemberships)
    .innerJoin(schema.users, eq(schema.organizationMemberships.userId, schema.users.id))
    .innerJoin(
      schema.organizations,
      eq(schema.organizationMemberships.organizationId, schema.organizations.id),
    )
    .where(
      and(
        eq(schema.users.workosUserId, session.user.id),
        eq(schema.organizations.lifecycleStatus, "active"),
        isNotNull(schema.organizationMemberships.workosMembershipId),
        excludeReplacingWorkosMembershipSql(schema.organizationMemberships.workosMembershipId),
      ),
    )
    .orderBy(schema.organizations.name);

  const organizations =
    memberships.length === 0
      ? []
      : memberships.map((membership: OrganizationMembershipRecord) => ({
          workosOrganizationId: membership.workosOrganizationId,
          localOrganizationId: membership.localOrganizationId,
          name: membership.organizationName,
          slug: membership.organizationSlug,
          membership: {
            workosMembershipId: membership.workosMembershipId,
            role: membership.role,
            accessSource: resolveOrganizationMembershipAccessSource(membership.workosMembershipId),
          },
        }));

  if (organizations.length === 0) {
    if (options.organizationSlug) {
      try {
        await resolveStaleSlugRedirectTarget({
          requestedSlug: options.organizationSlug,
          organizations,
          workosOrganizationId: session.organizationId,
          workosUserId: session.user.id,
        });
      } catch (error) {
        if (error instanceof Error && error.message === "archived_organization_access") {
          throw error;
        }
      }
    }

    return null;
  }

  let activeOrganization;
  try {
    activeOrganization = await selectActiveOrganization(organizations, {
      organizationSlug: options.organizationSlug,
      workosOrganizationId: session.organizationId,
      workosUserId: session.user.id,
    });
  } catch (error) {
    if (error instanceof StaleOrganizationSlugError) {
      const current = memberships.find((item) => item.organizationSlug === error.currentSlug);
      throw new StaleOrganizationSlugError(
        error.requestedSlug,
        error.currentSlug,
        current?.inVendorTeam === true,
      );
    }
    throw error;
  }

  if (!activeOrganization) {
    return null;
  }

  const membership = memberships.find(
    (item) => item.localOrganizationId === activeOrganization.localOrganizationId,
  );

  if (!membership) {
    return null;
  }

  refuseVendorUnlessAllowed(
    { membership: { inVendorTeam: membership.inVendorTeam }, activeOrganization },
    options.allowVendor,
  );

  const authBase = {
    user: {
      workosUserId: membership.workosUserId,
      localUserId: membership.localUserId,
      email: membership.email,
    },
    organizations,
    organization: activeOrganization,
    activeOrganization,
    membership: {
      workosMembershipId: activeOrganization.membership.workosMembershipId,
      role: activeOrganization.membership.role,
      accessSource: activeOrganization.membership.accessSource,
      inVendorTeam: membership.inVendorTeam,
    },
  };

  const activeTeam = await resolveActiveTeam(authBase, options.teamSlug);

  return enrichAuthContextWithCapabilities({
    ...authBase,
    activeTeam,
  });
}
