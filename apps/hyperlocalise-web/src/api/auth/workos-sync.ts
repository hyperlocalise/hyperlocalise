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
import { and, eq, inArray, isNull, like, or, sql } from "drizzle-orm";

import * as schema from "@/lib/database/schema";
import type { OrganizationMembershipRole } from "@/lib/database/types";

import { db, type DatabaseClient } from "@/lib/database/client";
import { enqueueActivityLogEvents } from "@/lib/activity-log/activity-log-writer";
import { userNotificationPreferencesService } from "@/lib/notifications/user-notification-preferences-service";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import type { ActivityLogEventInput } from "@/lib/activity-log/activity-log-contract";
import { organizationApiKeyRevokedActivity } from "@/lib/activity-log/organization-api-key-events";
import {
  ACCESS_TOKEN_REVOKE_REASONS,
  emitPatRevoked,
  sessionAccessTokenActor,
  systemAccessTokenActor,
  type AccessTokenAuditLogger,
} from "@/lib/security/access-token-audit";
import {
  INVITED_WORKOS_USER_ID_PREFIX,
  isInvitedPlaceholderWorkosUserId,
  isReplacingWorkosMembership,
  REPLACING_WORKOS_MEMBERSHIP_ID,
  replacingWorkosMembershipId,
} from "@/lib/workos/constants";

export type WorkosUserSync = {
  workosUserId: string;
  email: string;
  firstName?: string;
  lastName?: string;
  avatarUrl?: string;
};

export type WorkosOrganizationSync = {
  workosOrganizationId: string;
  name: string;
  slug?: string;
};

export type WorkosMembershipSync = {
  workosMembershipId?: string;
  role: OrganizationMembershipRole;
};

export type WorkosIdentitySyncInput = {
  user: WorkosUserSync;
  organization: WorkosOrganizationSync;
  membership: WorkosMembershipSync;
};

export type WorkosSyncResult = {
  user: {
    id: string;
    workosUserId: string;
    email: string;
  };
  organization: {
    id: string;
    workosOrganizationId: string;
    name: string;
    slug: string | null;
  };
  membership: {
    role: OrganizationMembershipRole;
    workosMembershipId: string | null;
  };
};

function isActiveWorkosMembershipId(workosMembershipId: string | null | undefined) {
  return Boolean(workosMembershipId) && !isReplacingWorkosMembership(workosMembershipId);
}

function membershipSyncActivityEvents(input: {
  organizationId: string;
  userId: string;
  membershipId: string;
  previous: { role: OrganizationMembershipRole; workosMembershipId: string | null } | undefined;
  nextRole: OrganizationMembershipRole;
  nextWorkosMembershipId: string | null;
}): ActivityLogEventInput[] {
  const joined =
    isActiveWorkosMembershipId(input.nextWorkosMembershipId) &&
    !isActiveWorkosMembershipId(input.previous?.workosMembershipId);

  if (joined) {
    return [
      {
        actorCredentialId: null,
        actorKind: "user",
        actorUserId: input.userId,
        eventType: "member_joined",
        organizationId: input.organizationId,
        payload: {
          memberUserId: input.userId,
          membershipId: input.membershipId,
          role: input.nextRole,
        },
        targetId: input.membershipId,
        targetKind: "membership",
      },
    ];
  }

  if (input.previous && input.previous.role !== input.nextRole) {
    return [
      {
        actorCredentialId: null,
        actorKind: "system",
        actorUserId: null,
        eventType: "member_role_changed",
        organizationId: input.organizationId,
        payload: {
          memberUserId: input.userId,
          membershipId: input.membershipId,
          nextRole: input.nextRole,
          previousRole: input.previous.role,
        },
        targetId: input.membershipId,
        targetKind: "membership",
      },
    ];
  }

  return [];
}

const UNIQUE_VIOLATION = "23505";
const DEADLOCK_DETECTED = "40P01";

function isConcurrentSyncError(error: unknown): boolean {
  for (let current = error; current instanceof Error; current = current.cause) {
    if (
      "code" in current &&
      (current.code === UNIQUE_VIOLATION || current.code === DEADLOCK_DETECTED)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Runs a sync in a transaction, and once more when another request got in its way.
 *
 * The first page someone opens sends several requests that each sync them. An upsert only waits
 * for a conflict on its own target, the WorkOS ID, so the second insert can fail on the email
 * instead. By then the first one is saved, and a second try updates its row. An email that is
 * really someone else's fails again.
 *
 * Requests can also deadlock, because each locks only the rows it changes: one renames the workspace
 * and then needs the user, while another updates the user and then needs the workspace. PostgreSQL
 * ends one of them, and by its second try the other has usually finished.
 */
async function syncInTransaction<T>(
  database: DatabaseClient,
  sync: Parameters<typeof database.transaction<T>>[0],
): Promise<T> {
  try {
    return await database.transaction(sync);
  } catch (error) {
    if (!isConcurrentSyncError(error)) {
      throw error;
    }
    return database.transaction(sync);
  }
}

/**
 * Saves a user as WorkOS has them. Every sign-in check runs this, and almost none find a change, so
 * it reads first and writes only when something differs. The upsert locks the row even when it sets
 * the same values, so requests of one person would wait for each other's open transactions.
 */
async function saveWorkosUser(
  database: DatabaseClient,
  user: WorkosUserSync,
  now: Date,
): Promise<{ id: string; workosUserId: string; email: string }> {
  const profile = {
    email: user.email,
    firstName: user.firstName ?? null,
    lastName: user.lastName ?? null,
    avatarUrl: user.avatarUrl ?? null,
  };

  const [saved] = await database
    .select({
      id: schema.users.id,
      workosUserId: schema.users.workosUserId,
      email: schema.users.email,
      firstName: schema.users.firstName,
      lastName: schema.users.lastName,
      avatarUrl: schema.users.avatarUrl,
    })
    .from(schema.users)
    .where(eq(schema.users.workosUserId, user.workosUserId))
    .limit(1);
  if (
    saved &&
    saved.email === profile.email &&
    saved.firstName === profile.firstName &&
    saved.lastName === profile.lastName &&
    saved.avatarUrl === profile.avatarUrl
  ) {
    return { id: saved.id, workosUserId: saved.workosUserId, email: saved.email };
  }

  const [written] = await database
    .insert(schema.users)
    .values({ workosUserId: user.workosUserId, ...profile })
    .onConflictDoUpdate({
      target: schema.users.workosUserId,
      set: { ...profile, updatedAt: now },
    })
    .returning({
      id: schema.users.id,
      workosUserId: schema.users.workosUserId,
      email: schema.users.email,
      // PostgreSQL leaves xmax at 0 only on a row that this statement added.
      isNew: sql<boolean>`(xmax = 0)`,
    });
  const { isNew, ...account } = written;
  // An invitation's row starts its emails when the invited person signs up, not before.
  if (isNew && !isInvitedPlaceholderWorkosUserId(account.workosUserId)) {
    await userNotificationPreferencesService.startForNewAccount(account.id, database);
  }

  return account;
}

/**
 * Saves an organization as WorkOS has it, and like `saveWorkosUser` writes only a change. Here the
 * lock matters most: the upsert sets the unique slug, so it waits for every open transaction that
 * added a row pointing at the organization, such as a Reports summary that runs for a minute.
 */
async function saveWorkosOrganization(
  database: DatabaseClient,
  organization: WorkosOrganizationSync,
  now: Date,
): Promise<{ id: string; workosOrganizationId: string; name: string; slug: string | null }> {
  const details = { name: organization.name, slug: organization.slug ?? null };
  const columns = {
    id: schema.organizations.id,
    workosOrganizationId: schema.organizations.workosOrganizationId,
    name: schema.organizations.name,
    slug: schema.organizations.slug,
  };

  const [saved] = await database
    .select(columns)
    .from(schema.organizations)
    .where(eq(schema.organizations.workosOrganizationId, organization.workosOrganizationId))
    .limit(1);
  if (saved && saved.name === details.name && saved.slug === details.slug) {
    return saved;
  }

  const [written] = await database
    .insert(schema.organizations)
    .values({ workosOrganizationId: organization.workosOrganizationId, ...details })
    .onConflictDoUpdate({
      target: schema.organizations.workosOrganizationId,
      set: { ...details, updatedAt: now },
    })
    .returning(columns);

  return written;
}

/**
 * Pass `recordActivity` from paths that mirror WorkOS state (webhook, login reconcile)
 * so joins and WorkOS-side role changes reach the activity log. In-app role changes
 * update the local row before WorkOS, so they never look like a change here.
 */
export async function syncWorkosIdentity(
  database: DatabaseClient,
  identity: WorkosIdentitySyncInput,
  options: { recordActivity?: boolean } = {},
): Promise<WorkosSyncResult> {
  const activityLogEvents: ActivityLogEventInput[] = [];
  const result = await syncInTransaction(database, async (tx) => {
    activityLogEvents.length = 0;
    const now = new Date();

    const user = await saveWorkosUser(tx, identity.user, now);
    const organization = await saveWorkosOrganization(tx, identity.organization, now);

    const readMembership = async () => {
      const [saved] = await tx
        .select({
          role: schema.organizationMemberships.role,
          workosMembershipId: schema.organizationMemberships.workosMembershipId,
        })
        .from(schema.organizationMemberships)
        .where(
          and(
            eq(schema.organizationMemberships.organizationId, organization.id),
            eq(schema.organizationMemberships.userId, user.id),
          ),
        )
        .limit(1);
      return saved;
    };

    const savedMembership = await readMembership();
    if (
      savedMembership &&
      savedMembership.role === identity.membership.role &&
      savedMembership.workosMembershipId === (identity.membership.workosMembershipId ?? null)
    ) {
      return { user, organization, membership: savedMembership };
    }

    // Several requests can bring the same change at once. They take turns on the user's row, which
    // exists even before the membership does, and read again, so only the first records the change.
    await tx
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.id, user.id))
      .for("no key update");
    const previousMembership = await readMembership();

    const [membership] = await tx
      .insert(schema.organizationMemberships)
      .values({
        organizationId: organization.id,
        userId: user.id,
        workosMembershipId: identity.membership.workosMembershipId ?? null,
        role: identity.membership.role,
      })
      .onConflictDoUpdate({
        target: [
          schema.organizationMemberships.organizationId,
          schema.organizationMemberships.userId,
        ],
        set: {
          workosMembershipId: identity.membership.workosMembershipId ?? null,
          role: identity.membership.role,
          updatedAt: now,
        },
      })
      .returning({
        id: schema.organizationMemberships.id,
        role: schema.organizationMemberships.role,
        workosMembershipId: schema.organizationMemberships.workosMembershipId,
      });

    if (options.recordActivity) {
      activityLogEvents.push(
        ...membershipSyncActivityEvents({
          organizationId: organization.id,
          userId: user.id,
          membershipId: membership.id,
          previous: previousMembership,
          nextRole: membership.role,
          nextWorkosMembershipId: membership.workosMembershipId,
        }),
      );
    }

    return {
      user,
      organization,
      membership: {
        role: membership.role,
        workosMembershipId: membership.workosMembershipId,
      },
    };
  });

  await enqueueActivityLogEvents(activityLogEvents);

  return result;
}

export async function promoteInvitedPlaceholderUser(
  database: DatabaseClient,
  input: { email: string; workosUserId: string },
): Promise<boolean> {
  const normalizedEmail = input.email?.trim().toLowerCase();
  if (!normalizedEmail) {
    return false;
  }

  const [invitedUser] = await database
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(
      and(
        sql`lower(${schema.users.email}) = ${normalizedEmail}`,
        like(schema.users.workosUserId, `${INVITED_WORKOS_USER_ID_PREFIX}%`),
      ),
    )
    .limit(1);

  if (!invitedUser) {
    return false;
  }

  await database
    .update(schema.users)
    .set({
      workosUserId: input.workosUserId,
      updatedAt: new Date(),
    })
    .where(eq(schema.users.id, invitedUser.id));
  await userNotificationPreferencesService.startForNewAccount(invitedUser.id, database);

  return true;
}

export async function syncWorkosUser(
  database: DatabaseClient,
  user: WorkosUserSync,
): Promise<{ id: string; workosUserId: string; email: string }> {
  return syncInTransaction(database, (tx) => saveWorkosUser(tx, user, new Date()));
}

export async function syncWorkosOrganization(
  database: DatabaseClient,
  organization: WorkosOrganizationSync,
): Promise<{ id: string; workosOrganizationId: string; name: string; slug: string | null }> {
  return saveWorkosOrganization(database, organization, new Date());
}

type RevocationTarget = {
  organizationId: string;
  userId: string;
};

export type RemoveWorkosMembershipResult = {
  organizationMembershipsDeleted: number;
  target: RevocationTarget | null;
};

export async function markPendingMembershipReplacingInvitation(
  database: DatabaseClient,
  membershipId: string,
): Promise<boolean> {
  const result = await database
    .update(schema.organizationMemberships)
    .set({ workosMembershipId: replacingWorkosMembershipId(membershipId) })
    .where(
      and(
        eq(schema.organizationMemberships.id, membershipId),
        isNull(schema.organizationMemberships.workosMembershipId),
      ),
    );

  return Number(result.rowCount ?? 0) > 0;
}

export async function clearPendingMembershipReplacingInvitation(
  database: DatabaseClient,
  membershipId: string,
): Promise<void> {
  await database
    .update(schema.organizationMemberships)
    .set({ workosMembershipId: null })
    .where(
      and(
        eq(schema.organizationMemberships.id, membershipId),
        or(
          eq(schema.organizationMemberships.workosMembershipId, REPLACING_WORKOS_MEMBERSHIP_ID),
          eq(
            schema.organizationMemberships.workosMembershipId,
            replacingWorkosMembershipId(membershipId),
          ),
        ),
      ),
    );
}

export async function removePendingOrganizationMembershipForInvite(
  database: DatabaseClient,
  input: { workosOrganizationId: string; email: string; recordActivity?: boolean },
): Promise<number> {
  const normalizedEmail = input.email.trim().toLowerCase();

  const [organization] = await database
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.workosOrganizationId, input.workosOrganizationId))
    .limit(1);

  if (!organization) {
    return 0;
  }

  const [user] = await database
    .select({
      id: schema.users.id,
      workosUserId: schema.users.workosUserId,
    })
    .from(schema.users)
    .where(sql`lower(${schema.users.email}) = ${normalizedEmail}`)
    .limit(1);

  if (!user) {
    return 0;
  }

  const revokedInvitations = await database.transaction(async (tx) => {
    const revoked = await tx
      .delete(schema.organizationMemberships)
      .where(
        and(
          eq(schema.organizationMemberships.organizationId, organization.id),
          eq(schema.organizationMemberships.userId, user.id),
          isNull(schema.organizationMemberships.workosMembershipId),
        ),
      )
      .returning({ id: schema.organizationMemberships.id });

    if (revoked.length === 0) {
      return revoked;
    }

    // A pending invitee can already hold personal project grants and team memberships.
    // A real account's users row stays, so nothing cascades, and a later re-invite would
    // bring that access back. Same cleanup as member removal.
    await deleteTeamMembershipsAndMcpSessions(tx, {
      organizationId: organization.id,
      userId: user.id,
    });

    if (isInvitedPlaceholderWorkosUserId(user.workosUserId)) {
      await tx.delete(schema.users).where(
        and(
          eq(schema.users.id, user.id),
          like(schema.users.workosUserId, `${INVITED_WORKOS_USER_ID_PREFIX}%`),
          sql`not exists (
            select 1
            from ${schema.organizationMemberships}
            where ${schema.organizationMemberships.userId} = ${schema.users.id}
          )`,
        ),
      );
    }

    return revoked;
  });

  if (input.recordActivity) {
    await enqueueActivityLogEvents(
      revokedInvitations.map((invitation) => ({
        actorCredentialId: null,
        actorKind: "system",
        actorUserId: null,
        eventType: "member_invite_revoked",
        organizationId: organization.id,
        payload: { invitationId: invitation.id },
        targetId: invitation.id,
        targetKind: "invitation",
      })),
    );
  }

  return revokedInvitations.length;
}

export async function removeWorkosMembership(
  database: DatabaseClient,
  input: {
    workosMembershipId?: string;
    workosOrganizationId?: string;
    workosUserId?: string;
  },
): Promise<RemoveWorkosMembershipResult> {
  if (input.workosMembershipId) {
    const deleted = await database
      .delete(schema.organizationMemberships)
      .where(eq(schema.organizationMemberships.workosMembershipId, input.workosMembershipId))
      .returning({
        organizationId: schema.organizationMemberships.organizationId,
        userId: schema.organizationMemberships.userId,
      });

    if (!deleted[0]) {
      return { organizationMembershipsDeleted: 0, target: null };
    }

    return {
      organizationMembershipsDeleted: deleted.length,
      target: deleted[0],
    };
  }

  if (!input.workosOrganizationId || !input.workosUserId) {
    return { organizationMembershipsDeleted: 0, target: null };
  }

  const [organization] = await database
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.workosOrganizationId, input.workosOrganizationId))
    .limit(1);

  const [user] = await database
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.workosUserId, input.workosUserId))
    .limit(1);

  if (!organization || !user) {
    return { organizationMembershipsDeleted: 0, target: null };
  }

  const target: RevocationTarget = {
    organizationId: organization.id,
    userId: user.id,
  };

  const result = await database
    .delete(schema.organizationMemberships)
    .where(
      and(
        eq(schema.organizationMemberships.organizationId, organization.id),
        eq(schema.organizationMemberships.userId, user.id),
      ),
    );

  const organizationMembershipsDeleted = Number(result.rowCount ?? 0);
  if (organizationMembershipsDeleted === 0) {
    return { organizationMembershipsDeleted: 0, target: null };
  }

  return { organizationMembershipsDeleted, target };
}

export type RevokeOrganizationMembershipAccessResult = {
  organizationMembershipsDeleted: number;
  teamMembershipsDeleted: number;
  projectAccessGrantsDeleted: number;
  mcpSessionsDeleted: number;
  apiKeysRevoked: number;
  figmaOauthTokensRevoked: number;
  canvaOauthTokensRevoked: number;
};

export type MembershipRevocationActor = {
  type: "user" | "system";
  id: string;
};

async function resolveRevocationTarget(
  database: DatabaseClient,
  input: {
    workosMembershipId?: string;
    workosOrganizationId?: string;
    workosUserId?: string;
  },
): Promise<{ organizationId: string; userId: string } | null> {
  if (input.workosMembershipId) {
    const [membership] = await database
      .select({
        organizationId: schema.organizationMemberships.organizationId,
        userId: schema.organizationMemberships.userId,
      })
      .from(schema.organizationMemberships)
      .where(eq(schema.organizationMemberships.workosMembershipId, input.workosMembershipId))
      .limit(1);

    if (membership) {
      return membership;
    }
    // Dashboard offboard deletes the membership row first. The later WorkOS
    // webhook still carries organization_id and user_id for leftover tokens.
  }

  if (!input.workosOrganizationId || !input.workosUserId) {
    return null;
  }

  const [orgRow] = await database
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.workosOrganizationId, input.workosOrganizationId))
    .limit(1);

  const [userRow] = await database
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.workosUserId, input.workosUserId))
    .limit(1);

  const organization = orgRow;
  const user = userRow;

  if (!organization || !user) {
    return null;
  }

  return {
    organizationId: organization.id,
    userId: user.id,
  };
}

async function revokeOrganizationApiKeysForUser(
  database: DatabaseClient,
  target: RevocationTarget,
  actor: MembershipRevocationActor,
  log?: AccessTokenAuditLogger,
  activityLogEvents?: ActivityLogEventInput[],
): Promise<Pick<RevokeOrganizationMembershipAccessResult, "apiKeysRevoked">> {
  const revokedKeys = await database
    .update(schema.organizationApiKeys)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(schema.organizationApiKeys.organizationId, target.organizationId),
        eq(schema.organizationApiKeys.createdByUserId, target.userId),
        isNull(schema.organizationApiKeys.revokedAt),
      ),
    )
    .returning({
      id: schema.organizationApiKeys.id,
      keyPrefix: schema.organizationApiKeys.keyPrefix,
      name: schema.organizationApiKeys.name,
      organizationId: schema.organizationApiKeys.organizationId,
      createdByUserId: schema.organizationApiKeys.createdByUserId,
    });

  const auditActor =
    actor.type === "user" ? sessionAccessTokenActor(actor.id) : systemAccessTokenActor(actor.id);

  for (const token of revokedKeys) {
    emitPatRevoked(log, {
      actor: auditActor,
      ownerUserId: token.createdByUserId,
      organizationId: token.organizationId,
      tokenId: token.id,
      keyPrefix: token.keyPrefix,
      reason: ACCESS_TOKEN_REVOKE_REASONS.membershipRemoved,
    });
    activityLogEvents?.push(
      organizationApiKeyRevokedActivity({
        actorCredentialId: null,
        actorKind: actor.type === "user" ? "user" : "system",
        actorUserId: actor.type === "user" ? actor.id : null,
        apiKeyId: token.id,
        keyPrefix: token.keyPrefix,
        name: token.name,
        organizationId: token.organizationId,
        reason: "membership_removed",
      }),
    );
  }

  return {
    apiKeysRevoked: revokedKeys.length,
  };
}

async function revokePluginOauthTokensForUser(
  database: DatabaseClient,
  target: RevocationTarget,
): Promise<
  Pick<
    RevokeOrganizationMembershipAccessResult,
    "figmaOauthTokensRevoked" | "canvaOauthTokensRevoked"
  >
> {
  const now = new Date();
  const figmaRevoked = await database
    .update(schema.figmaOauthTokens)
    .set({ revokedAt: now })
    .where(
      and(
        eq(schema.figmaOauthTokens.userId, target.userId),
        eq(schema.figmaOauthTokens.organizationId, target.organizationId),
        isNull(schema.figmaOauthTokens.revokedAt),
      ),
    )
    .returning({ id: schema.figmaOauthTokens.id });

  const canvaRevoked = await database
    .update(schema.canvaOauthTokens)
    .set({ revokedAt: now })
    .where(
      and(
        eq(schema.canvaOauthTokens.userId, target.userId),
        eq(schema.canvaOauthTokens.organizationId, target.organizationId),
        isNull(schema.canvaOauthTokens.revokedAt),
      ),
    )
    .returning({ id: schema.canvaOauthTokens.id });

  return {
    figmaOauthTokensRevoked: figmaRevoked.length,
    canvaOauthTokensRevoked: canvaRevoked.length,
  };
}

async function deleteTeamMembershipsAndMcpSessions(
  database: DatabaseClient,
  target: RevocationTarget,
): Promise<
  Pick<
    RevokeOrganizationMembershipAccessResult,
    "teamMembershipsDeleted" | "projectAccessGrantsDeleted" | "mcpSessionsDeleted"
  >
> {
  const teamIds = database
    .select({ id: schema.teams.id })
    .from(schema.teams)
    .where(eq(schema.teams.organizationId, target.organizationId));

  const teamMembershipsDeleted = await database
    .delete(schema.teamMemberships)
    .where(
      and(
        eq(schema.teamMemberships.userId, target.userId),
        inArray(schema.teamMemberships.teamId, teamIds),
      ),
    );

  // Personal project grants go too: the users row stays, so nothing cascades, and a later
  // re-invite would otherwise bring the grant back. Matches go-svc member-revoke.go.
  const projectAccessGrantsDeleted = await database
    .delete(schema.projectAccessGrants)
    .where(
      and(
        eq(schema.projectAccessGrants.userId, target.userId),
        eq(schema.projectAccessGrants.organizationId, target.organizationId),
      ),
    );

  const mcpSessionsDeleted = await database
    .delete(schema.mcpSessions)
    .where(
      and(
        eq(schema.mcpSessions.userId, target.userId),
        eq(schema.mcpSessions.organizationId, target.organizationId),
      ),
    );

  return {
    teamMembershipsDeleted: Number(teamMembershipsDeleted.rowCount ?? 0),
    projectAccessGrantsDeleted: Number(projectAccessGrantsDeleted.rowCount ?? 0),
    mcpSessionsDeleted: Number(mcpSessionsDeleted.rowCount ?? 0),
  };
}

async function revokeMembershipAccessForTarget(
  database: DatabaseClient,
  target: RevocationTarget,
  actor: MembershipRevocationActor,
  log?: AccessTokenAuditLogger,
  activityLogEvents?: ActivityLogEventInput[],
): Promise<RevokeOrganizationMembershipAccessResult> {
  const deletedMemberships = await database
    .delete(schema.organizationMemberships)
    .where(
      and(
        eq(schema.organizationMemberships.organizationId, target.organizationId),
        eq(schema.organizationMemberships.userId, target.userId),
      ),
    )
    .returning({ id: schema.organizationMemberships.id });

  if (actor.type === "system" && deletedMemberships[0]) {
    activityLogEvents?.push({
      actorCredentialId: null,
      actorKind: "system",
      actorUserId: null,
      eventType: "member_removed",
      organizationId: target.organizationId,
      payload: {
        memberUserId: target.userId,
        membershipId: deletedMemberships[0].id,
      },
      targetId: deletedMemberships[0].id,
      targetKind: "membership",
    });
  }

  const dependentDeletes = await deleteTeamMembershipsAndMcpSessions(database, target);
  if (deletedMemberships[0]) {
    await releaseRemovedMemberTasks(database, target);
    await pauseRemovedMemberAutomations(database, target, actor, activityLogEvents);
  }
  const pluginOauthRevocation = await revokePluginOauthTokensForUser(database, target);
  const apiKeyRevocation = await revokeOrganizationApiKeysForUser(
    database,
    target,
    actor,
    log,
    activityLogEvents,
  );

  return {
    organizationMembershipsDeleted: deletedMemberships.length,
    ...dependentDeletes,
    ...pluginOauthRevocation,
    ...apiKeyRevocation,
  };
}

/**
 * Takes the open tasks a removed person owns off them, so nobody who can no longer sign in holds
 * work. A task given to a vendor team or another audience goes back to it (the job change pump
 * gives an `auto` task out again and tells a `claim` task's audience it is available); any other
 * task is left with no owner, and the pump tells its maker and the localization managers, who hand
 * it out. The change records no actor: whoever removed the person did not give the tasks back, so
 * they hear about them too. Finished tasks keep their owner for the record. Keep in step with
 * releaseRemovedMemberTasks in apps/go-svc/member-revoke.go.
 */
async function releaseRemovedMemberTasks(
  database: DatabaseClient,
  target: RevocationTarget,
): Promise<void> {
  await updateJobs(database, {
    actorUserId: null,
    set: { ownerUserId: null, assigneeType: null, updatedAt: new Date() },
    where: and(
      eq(schema.jobs.organizationId, target.organizationId),
      eq(schema.jobs.ownerUserId, target.userId),
      inArray(schema.jobs.status, ["queued", "running", "waiting_for_review"]),
    ),
  });
}

/**
 * Pauses the active automations whose tools sign in with an account the removed person connected,
 * so they stop instead of failing on their next run. Each tool keeps the connecting person's WorkOS
 * user under `workosUserId` in `tool_config`. An admin reconnects the tool and resumes the
 * automation. Keep in step with pauseRemovedMemberAutomations in apps/go-svc/member-revoke.go.
 */
async function pauseRemovedMemberAutomations(
  database: DatabaseClient,
  target: RevocationTarget,
  actor: MembershipRevocationActor,
  activityLogEvents?: ActivityLogEventInput[],
): Promise<void> {
  const [user] = await database
    .select({ workosUserId: schema.users.workosUserId })
    .from(schema.users)
    .where(eq(schema.users.id, target.userId))
    .limit(1);
  if (!user?.workosUserId) {
    return;
  }
  const automations = schema.workspaceAutomations;
  const paused = await database
    .update(automations)
    .set({ status: "paused", updatedAt: new Date() })
    .where(
      and(
        eq(automations.organizationId, target.organizationId),
        eq(automations.status, "active"),
        sql`jsonb_typeof(${automations.toolConfig}) = 'object'`,
        sql`exists (
          select 1 from jsonb_each(${automations.toolConfig}) tool
          where jsonb_typeof(tool.value) = 'object' and tool.value->>'workosUserId' = ${user.workosUserId}
        )`,
      ),
    )
    .returning({ id: automations.id, name: automations.name });

  for (const automation of paused) {
    activityLogEvents?.push({
      actorCredentialId: null,
      actorKind: actor.type === "user" ? "user" : "system",
      actorUserId: actor.type === "user" ? actor.id : null,
      eventType: "automation_disabled",
      organizationId: target.organizationId,
      payload: {
        automationId: automation.id,
        name: automation.name,
        status: "paused",
        reason: "member_removed",
        memberUserId: target.userId,
      },
      targetId: automation.id,
      targetKind: "automation",
    });
  }
}

function isRootDatabaseClient(database: DatabaseClient): database is typeof db {
  return "transaction" in database && typeof database.transaction === "function";
}

export async function revokeOrganizationMembershipAccess(
  database: DatabaseClient,
  input: {
    workosMembershipId?: string;
    workosOrganizationId?: string;
    workosUserId?: string;
    actor?: MembershipRevocationActor;
    log?: AccessTokenAuditLogger;
    activityLogEvents?: ActivityLogEventInput[];
  },
): Promise<RevokeOrganizationMembershipAccessResult> {
  const target = await resolveRevocationTarget(database, input);
  const actor = input.actor ?? { type: "system", id: "membership_reconcile" };

  if (!target) {
    return {
      organizationMembershipsDeleted: 0,
      teamMembershipsDeleted: 0,
      projectAccessGrantsDeleted: 0,
      mcpSessionsDeleted: 0,
      apiKeysRevoked: 0,
      figmaOauthTokensRevoked: 0,
      canvaOauthTokensRevoked: 0,
    };
  }

  if (isRootDatabaseClient(database)) {
    const activityLogEvents = input.activityLogEvents ?? [];
    const result = await database.transaction((tx) =>
      revokeMembershipAccessForTarget(tx, target, actor, input.log, activityLogEvents),
    );

    if (!input.activityLogEvents) {
      await enqueueActivityLogEvents(activityLogEvents);
    }

    return result;
  }

  if (!input.activityLogEvents) {
    throw new Error("activity_log_events_collector_required_for_transaction");
  }

  return revokeMembershipAccessForTarget(
    database,
    target,
    actor,
    input.log,
    input.activityLogEvents,
  );
}
