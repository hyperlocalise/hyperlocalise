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
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { mockAudit } from "evlog";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  clearPendingMembershipReplacingInvitation,
  markPendingMembershipReplacingInvitation,
  promoteInvitedPlaceholderUser,
  removePendingOrganizationMembershipForInvite,
  revokeOrganizationMembershipAccess,
  syncWorkosIdentity,
  syncWorkosUser,
} from "@/api/auth/workos-sync";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { clearReplacingWorkosMembershipSentinel } from "@/api/test-cleanup";
import { db, schema } from "@/lib/database/client";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { generateApiKey, getApiKeyPrefix, hashApiKey } from "@/lib/security/api-keys";
import {
  ACCESS_TOKEN_AUDIT_ACTIONS,
  ACCESS_TOKEN_REVOKE_REASONS,
} from "@/lib/security/access-token-audit";
import { INVITED_WORKOS_USER_ID_PREFIX, replacingWorkosMembershipId } from "@/lib/workos/constants";

const { enqueueActivityLogEventsMock } = vi.hoisted(() => ({
  enqueueActivityLogEventsMock: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/activity-log/activity-log-writer", () => ({
  enqueueActivityLogEvents: enqueueActivityLogEventsMock,
}));

const { createWorkosIdentity, createWorkosIdentityForOrganization, cleanup, trackWorkosUserId } =
  createAuthTestFixture();

function enqueuedActivityEvents() {
  return enqueueActivityLogEventsMock.mock.calls.flatMap(([events]) => events);
}

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(() => {
  enqueueActivityLogEventsMock.mockClear();
});

afterEach(async () => {
  await cleanup();
});

describe("syncWorkosIdentity activity", () => {
  it("records member_joined when a pending invite becomes an active membership", async () => {
    const ownerIdentity = createWorkosIdentity();
    await syncWorkosIdentity(db, ownerIdentity);
    const invitedIdentity = createWorkosIdentityForOrganization(
      ownerIdentity.organization,
      "translator",
    );
    await syncWorkosIdentity(db, {
      ...invitedIdentity,
      membership: { role: "translator" },
    });
    enqueueActivityLogEventsMock.mockClear();

    const synced = await syncWorkosIdentity(db, invitedIdentity, { recordActivity: true });

    expect(enqueuedActivityEvents()).toEqual([
      expect.objectContaining({
        actorKind: "user",
        actorUserId: synced.user.id,
        eventType: "member_joined",
        organizationId: synced.organization.id,
        payload: expect.objectContaining({ memberUserId: synced.user.id, role: "translator" }),
        targetKind: "membership",
      }),
    ]);
  });

  it("records member_role_changed when WorkOS changes an active member role", async () => {
    const ownerIdentity = createWorkosIdentity();
    await syncWorkosIdentity(db, ownerIdentity);
    const memberIdentity = createWorkosIdentityForOrganization(
      ownerIdentity.organization,
      "translator",
    );
    await syncWorkosIdentity(db, memberIdentity);
    enqueueActivityLogEventsMock.mockClear();

    const synced = await syncWorkosIdentity(
      db,
      { ...memberIdentity, membership: { ...memberIdentity.membership, role: "reviewer" } },
      { recordActivity: true },
    );

    expect(enqueuedActivityEvents()).toEqual([
      expect.objectContaining({
        actorKind: "system",
        eventType: "member_role_changed",
        organizationId: synced.organization.id,
        payload: expect.objectContaining({ nextRole: "reviewer", previousRole: "translator" }),
      }),
    ]);
  });

  it("records nothing when an active membership is re-synced unchanged", async () => {
    const identity = createWorkosIdentity();
    await syncWorkosIdentity(db, identity);
    enqueueActivityLogEventsMock.mockClear();

    await syncWorkosIdentity(db, identity, { recordActivity: true });

    expect(enqueuedActivityEvents()).toEqual([]);
  });
});

async function savedEmailSettings(userId: string) {
  const [row] = await db
    .select({
      emailEnabled: schema.userNotificationPreferences.emailEnabled,
      emailFormat: schema.userNotificationPreferences.emailFormat,
    })
    .from(schema.userNotificationPreferences)
    .where(eq(schema.userNotificationPreferences.userId, userId));
  return row ?? null;
}

describe("notification emails of a new account", () => {
  const digest = { emailEnabled: true, emailFormat: "digest" };

  it("start as a digest, also when several requests create the account", async () => {
    const { user } = createWorkosIdentity();
    const [saved] = await Promise.all(Array.from({ length: 4 }, () => syncWorkosUser(db, user)));
    expect(await savedEmailSettings(saved!.id)).toEqual(digest);
  });

  it("stay off for an account from before, even when its profile changes", async () => {
    const { user } = createWorkosIdentity();
    const { id } = await syncWorkosUser(db, user);
    await db
      .delete(schema.userNotificationPreferences)
      .where(eq(schema.userNotificationPreferences.userId, id));

    await syncWorkosUser(db, { ...user, firstName: "Renamed" });
    expect(await savedEmailSettings(id)).toBeNull();
  });

  it("stay off after the person turned them off", async () => {
    const { user } = createWorkosIdentity();
    const { id } = await syncWorkosUser(db, user);
    await db
      .update(schema.userNotificationPreferences)
      .set({ emailEnabled: false })
      .where(eq(schema.userNotificationPreferences.userId, id));

    await syncWorkosUser(db, { ...user, firstName: "Renamed" });
    expect(await savedEmailSettings(id)).toEqual({ ...digest, emailEnabled: false });
  });

  it("start for an invited person when they sign up, not when they are invited", async () => {
    const { user } = createWorkosIdentity();
    const invited = await syncWorkosUser(db, {
      ...user,
      workosUserId: `${INVITED_WORKOS_USER_ID_PREFIX}${randomUUID()}`,
    });
    expect(await savedEmailSettings(invited.id)).toBeNull();

    await promoteInvitedPlaceholderUser(db, user);
    const joined = await syncWorkosUser(db, user);
    expect(joined.id).toBe(invited.id);
    expect(await savedEmailSettings(joined.id)).toEqual(digest);
  });
});

describe("first sign-in on several requests at once", () => {
  it("saves one user, workspace and membership, whichever request is first", async () => {
    for (let round = 0; round < 10; round += 1) {
      const identity = createWorkosIdentity();
      const synced = await Promise.all(
        Array.from({ length: 4 }, () => syncWorkosIdentity(db, identity)),
      );
      expect(new Set(synced.map(({ user }) => user.id)).size).toBe(1);
      expect(new Set(synced.map(({ organization }) => organization.id)).size).toBe(1);
    }
  });

  it("saves one user when only the user is synced", async () => {
    for (let round = 0; round < 10; round += 1) {
      const { user } = createWorkosIdentity();
      const synced = await Promise.all(Array.from({ length: 4 }, () => syncWorkosUser(db, user)));
      expect(new Set(synced.map(({ id }) => id)).size).toBe(1);
    }
  });

  it("records a join and a role change once", async () => {
    for (let round = 0; round < 10; round += 1) {
      const identity = createWorkosIdentity();
      const syncTogether = (membership: typeof identity.membership) =>
        Promise.all(
          Array.from({ length: 4 }, () =>
            syncWorkosIdentity(db, { ...identity, membership }, { recordActivity: true }),
          ),
        );
      await syncWorkosUser(db, identity.user);
      enqueueActivityLogEventsMock.mockClear();

      await syncTogether({ ...identity.membership, role: "translator" });
      await syncTogether({ ...identity.membership, role: "reviewer" });

      expect(enqueuedActivityEvents().map(({ eventType }) => eventType)).toEqual([
        "member_joined",
        "member_role_changed",
      ]);
    }
  });

  it("still refuses an email that belongs to someone else", async () => {
    const { user } = createWorkosIdentity();
    const other = createWorkosIdentity();
    await syncWorkosUser(db, user);
    await expect(syncWorkosUser(db, { ...other.user, email: user.email })).rejects.toThrow();
  });
});

describe("syncing an account that has not changed", () => {
  it("does not wait for a transaction that has the user and workspace locked", async () => {
    const identity = createWorkosIdentity();
    const { user, organization } = await syncWorkosIdentity(db, identity);
    const client = await db.$client.connect();
    let sync: Promise<unknown> | undefined;
    try {
      await client.query("begin");
      // As another request's sync of the same person.
      await client.query("select 1 from users where id = $1 for no key update", [user.id]);
      // As a foreign key check, which a Reports summary runs for the rows it adds.
      await client.query("select 1 from organizations where id = $1 for key share", [
        organization.id,
      ]);

      sync = Promise.all([syncWorkosUser(db, identity.user), syncWorkosIdentity(db, identity)]);
      const outcome = await Promise.race([
        sync.then(() => "synced"),
        new Promise((resolve) => setTimeout(resolve, 2_000, "blocked")),
      ]);

      expect(outcome).toBe("synced");
    } finally {
      await client.query("rollback");
      client.release();
      await sync;
    }
  });

  it("still saves a changed profile, name and slug, and clears removed ones", async () => {
    const identity = createWorkosIdentity();
    const first = await syncWorkosIdentity(db, {
      ...identity,
      user: { ...identity.user, firstName: "Ada", avatarUrl: "https://example.com/a.png" },
    });
    const name = `${identity.organization.name} renamed`;
    const slug = `${identity.organization.slug}-renamed`;

    const second = await syncWorkosIdentity(db, {
      ...identity,
      user: { ...identity.user, firstName: "Grace", avatarUrl: undefined },
      organization: { ...identity.organization, name, slug },
    });

    expect(second.user.id).toBe(first.user.id);
    expect(second.organization).toMatchObject({ id: first.organization.id, name, slug });
    const [saved] = await db
      .select({ firstName: schema.users.firstName, avatarUrl: schema.users.avatarUrl })
      .from(schema.users)
      .where(eq(schema.users.id, first.user.id));
    expect(saved).toEqual({ firstName: "Grace", avatarUrl: null });
  });

  it("writes no row", async () => {
    const identity = createWorkosIdentity();
    const { user, organization } = await syncWorkosIdentity(db, identity);
    // PostgreSQL gives a row a new version on every write, even one that sets the same values.
    const rowVersions = async () => {
      const { rows } = await db.$client.query(
        `select u.xmin as "user", o.xmin as organization, m.xmin as membership
         from users u, organizations o, organization_memberships m
         where u.id = $1 and o.id = $2 and m.user_id = u.id and m.organization_id = o.id`,
        [user.id, organization.id],
      );
      expect(rows).toHaveLength(1);
      return rows[0];
    };
    const before = await rowVersions();

    await syncWorkosIdentity(db, identity);
    await syncWorkosUser(db, identity.user);

    expect(await rowVersions()).toEqual(before);
  });

  it.each([
    { firstName: "Grace" },
    { lastName: "Hopper" },
    { avatarUrl: "https://example.com/new.png" },
    { email: `changed-${randomUUID()}@example.com` },
  ])("saves a change to one field of the user: %o", async (change) => {
    const { user } = createWorkosIdentity();
    const profile = {
      ...user,
      firstName: "Ada",
      lastName: "Lovelace",
      avatarUrl: "https://example.com/a.png",
    };
    await syncWorkosUser(db, profile);

    await syncWorkosUser(db, { ...profile, ...change });

    const [saved] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.workosUserId, user.workosUserId));
    expect(saved).toMatchObject({ ...profile, ...change });
  });

  it.each(["name", "slug"] as const)("saves a change to only the workspace %s", async (field) => {
    const identity = createWorkosIdentity();
    await syncWorkosIdentity(db, identity);
    const organization = {
      ...identity.organization,
      [field]: `${identity.organization[field]}-changed`,
    };

    await syncWorkosIdentity(db, { ...identity, organization });

    const [saved] = await db
      .select()
      .from(schema.organizations)
      .where(
        eq(schema.organizations.workosOrganizationId, identity.organization.workosOrganizationId),
      );
    expect(saved).toMatchObject(organization);
  });
});

describe("a sync that another request got in the way of", () => {
  /** Rolls back the first `failures` transactions with `code`, once their work is done. */
  function databaseFailingWith(code: string, failures: number) {
    let attempts = 0;
    const database = {
      transaction: (sync: Parameters<typeof db.transaction>[0]) => {
        attempts += 1;
        const fails = attempts <= failures;
        return db.transaction(async (tx) => {
          const result = await sync(tx);
          if (fails) {
            throw new Error("Failed query", { cause: Object.assign(new Error(code), { code }) });
          }
          return result;
        });
      },
    } as unknown as typeof db;
    return { database, attempts: () => attempts };
  }

  it("finishes after PostgreSQL ends it to break a deadlock", async () => {
    const identity = createWorkosIdentity();
    const { user, organization } = await syncWorkosIdentity(db, identity);
    enqueueActivityLogEventsMock.mockClear();
    const other = await db.$client.connect();
    let sync: ReturnType<typeof syncWorkosIdentity> | undefined;
    try {
      // The other request has saved the user, and needs the workspace next.
      await other.query("begin");
      await other.query("update users set first_name = 'Other' where id = $1", [user.id]);
      const { rows } = await other.query("select pg_backend_pid() as pid");

      // This one renames the workspace, and then waits for the user.
      sync = syncWorkosIdentity(
        db,
        {
          ...identity,
          organization: { ...identity.organization, name: "Renamed" },
          membership: { ...identity.membership, role: "translator" },
        },
        { recordActivity: true },
      );
      sync.catch(() => undefined);
      await vi.waitFor(
        async () => {
          const waiting = await db.$client.query(
            "select 1 from pg_stat_activity where $1 = any(pg_blocking_pids(pid))",
            [rows[0].pid],
          );
          expect(waiting.rowCount).toBe(1);
        },
        { interval: 10 },
      );

      // Now each waits for the other. PostgreSQL ends the one that has waited a second first, the
      // sync's, so this query only succeeds after that.
      await other.query("update organizations set updated_at = now() where id = $1", [
        organization.id,
      ]);
      await other.query("commit");

      await expect(sync).resolves.toMatchObject({
        organization: { id: organization.id, name: "Renamed" },
        membership: { role: "translator" },
      });
      expect(enqueuedActivityEvents().map(({ eventType }) => eventType)).toEqual([
        "member_role_changed",
      ]);
    } finally {
      await other.query("rollback");
      other.release();
      await sync?.catch(() => undefined);
    }
  });

  it.each(["40P01", "23505"])("runs once more after %s and logs the change once", async (code) => {
    const identity = createWorkosIdentity();
    const { database, attempts } = databaseFailingWith(code, 1);

    const synced = await syncWorkosIdentity(database, identity, { recordActivity: true });

    expect(attempts()).toBe(2);
    expect(synced.membership.role).toBe(identity.membership.role);
    expect(enqueuedActivityEvents().map(({ eventType }) => eventType)).toEqual(["member_joined"]);
  });

  it("gives up when the second try fails too, and logs nothing", async () => {
    const { database, attempts } = databaseFailingWith("40P01", 2);

    await expect(
      syncWorkosIdentity(database, createWorkosIdentity(), { recordActivity: true }),
    ).rejects.toMatchObject({ cause: { code: "40P01" } });

    expect(attempts()).toBe(2);
    expect(enqueuedActivityEvents()).toEqual([]);
  });

  it("does not try again after any other error", async () => {
    const { database, attempts } = databaseFailingWith("57014", 1);

    await expect(syncWorkosIdentity(database, createWorkosIdentity())).rejects.toMatchObject({
      cause: { code: "57014" },
    });

    expect(attempts()).toBe(1);
  });
});

describe("removePendingOrganizationMembershipForInvite", () => {
  it("does not delete memberships marked as replacing an invitation", async () => {
    const ownerIdentity = createWorkosIdentity();
    const invitedIdentity = createWorkosIdentity();
    await syncWorkosIdentity(db, ownerIdentity);
    await syncWorkosIdentity(db, invitedIdentity);

    const [organization] = await db
      .select({ id: schema.organizations.id })
      .from(schema.organizations)
      .where(
        eq(
          schema.organizations.workosOrganizationId,
          ownerIdentity.organization.workosOrganizationId,
        ),
      )
      .limit(1);

    const [invitedUser] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.workosUserId, invitedIdentity.user.workosUserId))
      .limit(1);

    expect(organization).toBeDefined();
    expect(invitedUser).toBeDefined();

    const [membership] = await db
      .insert(schema.organizationMemberships)
      .values({
        organizationId: organization!.id,
        userId: invitedUser!.id,
        role: "member",
        workosMembershipId: null,
      })
      .returning({ id: schema.organizationMemberships.id });

    await clearReplacingWorkosMembershipSentinel(db);
    const marked = await markPendingMembershipReplacingInvitation(db, membership.id);
    expect(marked).toBe(true);

    const deleted = await removePendingOrganizationMembershipForInvite(db, {
      workosOrganizationId: ownerIdentity.organization.workosOrganizationId,
      email: invitedIdentity.user.email,
    });
    expect(deleted).toBe(0);

    const [remaining] = await db
      .select({ workosMembershipId: schema.organizationMemberships.workosMembershipId })
      .from(schema.organizationMemberships)
      .where(eq(schema.organizationMemberships.id, membership.id))
      .limit(1);

    expect(remaining?.workosMembershipId).toBe(replacingWorkosMembershipId(membership.id));

    await clearPendingMembershipReplacingInvitation(db, membership.id);
    await db
      .delete(schema.organizationMemberships)
      .where(eq(schema.organizationMemberships.id, membership.id));
  });

  it("marks two pending memberships replacing without colliding on the unique index", async () => {
    const ownerIdentity = createWorkosIdentity();
    const firstInvite = createWorkosIdentity();
    const secondInvite = createWorkosIdentity();
    await syncWorkosIdentity(db, ownerIdentity);
    await syncWorkosIdentity(db, firstInvite);
    await syncWorkosIdentity(db, secondInvite);

    const [organization] = await db
      .select({ id: schema.organizations.id })
      .from(schema.organizations)
      .where(
        eq(
          schema.organizations.workosOrganizationId,
          ownerIdentity.organization.workosOrganizationId,
        ),
      )
      .limit(1);

    const [firstUser] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.workosUserId, firstInvite.user.workosUserId))
      .limit(1);
    const [secondUser] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.workosUserId, secondInvite.user.workosUserId))
      .limit(1);

    expect(organization).toBeDefined();
    expect(firstUser).toBeDefined();
    expect(secondUser).toBeDefined();

    const [firstMembership] = await db
      .insert(schema.organizationMemberships)
      .values({
        organizationId: organization!.id,
        userId: firstUser!.id,
        role: "member",
        workosMembershipId: null,
      })
      .returning({ id: schema.organizationMemberships.id });
    const [secondMembership] = await db
      .insert(schema.organizationMemberships)
      .values({
        organizationId: organization!.id,
        userId: secondUser!.id,
        role: "member",
        workosMembershipId: null,
      })
      .returning({ id: schema.organizationMemberships.id });

    const [firstMarked, secondMarked] = await Promise.all([
      markPendingMembershipReplacingInvitation(db, firstMembership.id),
      markPendingMembershipReplacingInvitation(db, secondMembership.id),
    ]);
    expect(firstMarked).toBe(true);
    expect(secondMarked).toBe(true);

    await db
      .delete(schema.organizationMemberships)
      .where(eq(schema.organizationMemberships.id, firstMembership.id));
    await db
      .delete(schema.organizationMemberships)
      .where(eq(schema.organizationMemberships.id, secondMembership.id));
  });

  it("removes pending invite rows for revoked invitations", async () => {
    const ownerIdentity = createWorkosIdentity();
    await syncWorkosIdentity(db, ownerIdentity);

    const pendingEmail = `revoked-${randomUUID()}@example.com`;
    const placeholderUserId = `${INVITED_WORKOS_USER_ID_PREFIX}${randomUUID()}`;

    trackWorkosUserId(placeholderUserId);

    await syncWorkosIdentity(db, {
      user: {
        workosUserId: placeholderUserId,
        email: pendingEmail,
      },
      organization: ownerIdentity.organization,
      membership: {
        role: "member",
      },
    });

    const deleted = await removePendingOrganizationMembershipForInvite(db, {
      workosOrganizationId: ownerIdentity.organization.workosOrganizationId,
      email: pendingEmail,
    });

    expect(deleted).toBe(1);
  });

  it("removes the invitee's project grants and team memberships so a re-invite starts clean", async () => {
    const ownerIdentity = createWorkosIdentity();
    const inviteeIdentity = createWorkosIdentity();
    const owner = await syncWorkosIdentity(db, ownerIdentity);
    // A real account with its own workspace, so the users row survives the revoke.
    const invitee = await syncWorkosIdentity(db, inviteeIdentity);
    const organizationId = owner.organization.id;

    const insertPendingInvite = () =>
      db.insert(schema.organizationMemberships).values({
        organizationId,
        userId: invitee.user.id,
        role: "member",
        workosMembershipId: null,
      });
    const insertProject = async (projectOrganizationId: string, createdByUserId: string) => {
      const projectId = `project_${randomUUID()}`;
      await db.insert(schema.projects).values({
        id: projectId,
        identifier: uniqueTestProjectIdentifier(),
        organizationId: projectOrganizationId,
        teamId: null,
        createdByUserId,
        name: "Granted Project",
        description: "",
        translationContext: "",
        source: "native",
        sourceLocale: "en",
        targetLocales: ["fr"],
      });
      return projectId;
    };

    await insertPendingInvite();
    const projectId = await insertProject(organizationId, owner.user.id);
    const ownProjectId = await insertProject(invitee.organization.id, invitee.user.id);
    await db.insert(schema.projectAccessGrants).values([
      { organizationId, projectId, userId: invitee.user.id },
      { organizationId, projectId, userId: owner.user.id },
      { organizationId: invitee.organization.id, projectId: ownProjectId, userId: invitee.user.id },
    ]);
    const [team] = await db
      .insert(schema.teams)
      .values({ organizationId, name: "Invite Team", slug: `invite-${randomUUID()}` })
      .returning({ id: schema.teams.id });
    await db.insert(schema.teamMemberships).values([
      { teamId: team!.id, userId: invitee.user.id, role: "member" },
      { teamId: team!.id, userId: owner.user.id, role: "member" },
    ]);

    const deleted = await removePendingOrganizationMembershipForInvite(db, {
      workosOrganizationId: ownerIdentity.organization.workosOrganizationId,
      email: inviteeIdentity.user.email,
    });
    expect(deleted).toBe(1);

    const grantsFor = (userId: string) =>
      db
        .select({ projectId: schema.projectAccessGrants.projectId })
        .from(schema.projectAccessGrants)
        .where(eq(schema.projectAccessGrants.userId, userId));
    const teamMembersOf = () =>
      db
        .select({ userId: schema.teamMemberships.userId })
        .from(schema.teamMemberships)
        .where(eq(schema.teamMemberships.teamId, team!.id));

    // Access in the invitee's own workspace is untouched.
    expect(await grantsFor(invitee.user.id)).toEqual([{ projectId: ownProjectId }]);
    expect(await grantsFor(owner.user.id)).toEqual([{ projectId }]);
    expect(await teamMembersOf()).toEqual([{ userId: owner.user.id }]);

    // Re-inviting must not bring the earlier access back.
    await insertPendingInvite();
    expect(await grantsFor(invitee.user.id)).toEqual([{ projectId: ownProjectId }]);
    expect(await teamMembersOf()).toEqual([{ userId: owner.user.id }]);

    await db
      .delete(schema.organizationMemberships)
      .where(
        and(
          eq(schema.organizationMemberships.organizationId, organizationId),
          eq(schema.organizationMemberships.userId, invitee.user.id),
        ),
      );
  });

  it("records member_invite_revoked for each revoked pending invite", async () => {
    const ownerIdentity = createWorkosIdentity();
    const owner = await syncWorkosIdentity(db, ownerIdentity);

    const pendingEmail = `revoked-${randomUUID()}@example.com`;
    const placeholderUserId = `${INVITED_WORKOS_USER_ID_PREFIX}${randomUUID()}`;
    trackWorkosUserId(placeholderUserId);

    await syncWorkosIdentity(db, {
      user: { workosUserId: placeholderUserId, email: pendingEmail },
      organization: ownerIdentity.organization,
      membership: { role: "member" },
    });
    enqueueActivityLogEventsMock.mockClear();

    await removePendingOrganizationMembershipForInvite(db, {
      workosOrganizationId: ownerIdentity.organization.workosOrganizationId,
      email: pendingEmail,
      recordActivity: true,
    });

    expect(enqueuedActivityEvents()).toEqual([
      expect.objectContaining({
        actorKind: "system",
        eventType: "member_invite_revoked",
        organizationId: owner.organization.id,
        targetKind: "invitation",
      }),
    ]);
  });
});

describe("promoteInvitedPlaceholderUser", () => {
  it("returns false when no placeholder user exists for the email", async () => {
    const promoted = await promoteInvitedPlaceholderUser(db, {
      email: "missing@example.com",
      workosUserId: "user_real",
    });

    expect(promoted).toBe(false);
  });

  it("returns false when the email is blank", async () => {
    const promoted = await promoteInvitedPlaceholderUser(db, {
      email: "   ",
      workosUserId: "user_real",
    });

    expect(promoted).toBe(false);
  });
});

describe("revokeOrganizationMembershipAccess pauses automations", () => {
  it("pauses the active automations that sign in with the departing member's account", async () => {
    const ownerIdentity = createWorkosIdentity();
    const departingIdentity = createWorkosIdentityForOrganization(
      ownerIdentity.organization,
      "translator",
    );
    await syncWorkosIdentity(db, ownerIdentity);
    const departing = await syncWorkosIdentity(db, departingIdentity);
    const organizationId = departing.organization.id;
    const workosUserId = departingIdentity.user.workosUserId;

    const seeded = await db
      .insert(schema.workspaceAutomations)
      .values([
        {
          organizationId,
          name: "Theirs",
          instructions: "",
          status: "active" as const,
          toolConfig: { hubspot: { workosUserId } },
        },
        {
          organizationId,
          name: "Archived",
          instructions: "",
          status: "archived" as const,
          toolConfig: { hubspot: { workosUserId } },
        },
        {
          organizationId,
          name: "Someone else",
          instructions: "",
          status: "active" as const,
          toolConfig: { hubspot: { workosUserId: "user_other" } },
        },
      ])
      .returning({ id: schema.workspaceAutomations.id, name: schema.workspaceAutomations.name });

    await revokeOrganizationMembershipAccess(db, {
      workosMembershipId: departingIdentity.membership.workosMembershipId,
      workosOrganizationId: ownerIdentity.organization.workosOrganizationId,
      workosUserId,
      actor: { type: "system", id: "workos_webhook" },
    });

    const rows = await db
      .select({
        name: schema.workspaceAutomations.name,
        status: schema.workspaceAutomations.status,
      })
      .from(schema.workspaceAutomations)
      .where(eq(schema.workspaceAutomations.organizationId, organizationId));
    expect(Object.fromEntries(rows.map((row) => [row.name, row.status]))).toEqual({
      Theirs: "paused",
      Archived: "archived",
      "Someone else": "active",
    });

    const theirs = seeded.find((row) => row.name === "Theirs")!;
    expect(
      enqueuedActivityEvents().filter((event) => event.eventType === "automation_disabled"),
    ).toEqual([
      expect.objectContaining({
        actorKind: "system",
        targetId: theirs.id,
        targetKind: "automation",
        payload: expect.objectContaining({ reason: "member_removed", status: "paused" }),
      }),
    ]);
  });
});

describe("revokeOrganizationMembershipAccess", () => {
  it("is a no-op when the membership id is unknown", async () => {
    const result = await revokeOrganizationMembershipAccess(db, {
      workosMembershipId: "membership_missing",
    });

    expect(result).toEqual({
      organizationMembershipsDeleted: 0,
      teamMembershipsDeleted: 0,
      projectAccessGrantsDeleted: 0,
      mcpSessionsDeleted: 0,
      apiKeysRevoked: 0,
      figmaOauthTokensRevoked: 0,
      canvaOauthTokensRevoked: 0,
    });
  });

  it("revokes leftover plugin tokens when the membership row is already gone", async () => {
    const identity = createWorkosIdentity();
    const synced = await syncWorkosIdentity(db, identity);
    const [apiKey] = await db
      .insert(schema.organizationApiKeys)
      .values({
        organizationId: synced.organization.id,
        name: "Figma leftover PAT",
        keyHash: `hash_figma_${randomUUID()}`,
        keyPrefix: "hl_figma",
        createdByUserId: synced.user.id,
      })
      .returning({ id: schema.organizationApiKeys.id });
    const [figmaConnection] = await db
      .insert(schema.figmaConnections)
      .values({
        organizationId: synced.organization.id,
        apiKeyId: apiKey!.id,
        displayName: "Leftover Figma",
        connectionTokenHash: `figma_conn_gone_${randomUUID()}`,
        connectionTokenPrefix: "hl_figma",
      })
      .returning({ id: schema.figmaConnections.id });
    const [figmaToken] = await db
      .insert(schema.figmaOauthTokens)
      .values({
        connectionId: figmaConnection!.id,
        userId: synced.user.id,
        organizationId: synced.organization.id,
        accessTokenHash: `figma_at_gone_${randomUUID()}`,
        refreshTokenHash: `figma_rt_gone_${randomUUID()}`,
        accessTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        refreshTokenExpiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      })
      .returning({ id: schema.figmaOauthTokens.id });

    await db
      .delete(schema.organizationMemberships)
      .where(eq(schema.organizationMemberships.userId, synced.user.id));

    const result = await revokeOrganizationMembershipAccess(db, {
      workosMembershipId: identity.membership.workosMembershipId,
      workosOrganizationId: identity.organization.workosOrganizationId,
      workosUserId: identity.user.workosUserId,
    });

    expect(result.organizationMembershipsDeleted).toBe(0);
    expect(result.figmaOauthTokensRevoked).toBe(1);
    const [after] = await db
      .select({ revokedAt: schema.figmaOauthTokens.revokedAt })
      .from(schema.figmaOauthTokens)
      .where(eq(schema.figmaOauthTokens.id, figmaToken!.id))
      .limit(1);
    expect(after?.revokedAt).not.toBeNull();
  });

  it("emits membership-removal audits for each revoked token", async () => {
    const captured = mockAudit();
    const identity = createWorkosIdentity();
    const synced = await syncWorkosIdentity(db, identity);
    const plainKey = generateApiKey();

    const [apiKey] = await db
      .insert(schema.organizationApiKeys)
      .values({
        organizationId: synced.organization.id,
        name: "Leaving Member Key",
        keyHash: hashApiKey(plainKey),
        keyPrefix: getApiKeyPrefix(plainKey),
        createdByUserId: synced.user.id,
      })
      .returning({
        id: schema.organizationApiKeys.id,
        keyPrefix: schema.organizationApiKeys.keyPrefix,
      });

    const result = await revokeOrganizationMembershipAccess(db, {
      workosMembershipId: identity.membership.workosMembershipId,
      workosOrganizationId: identity.organization.workosOrganizationId,
      workosUserId: identity.user.workosUserId,
      actor: { type: "system", id: "workos_webhook" },
    });

    expect(result.apiKeysRevoked).toBe(1);
    const event = captured.assertAudit({
      action: ACCESS_TOKEN_AUDIT_ACTIONS.revoked,
      actor: { type: "system", id: "workos_webhook" },
      target: { id: apiKey!.id },
    });
    expect(event.reason).toBe(ACCESS_TOKEN_REVOKE_REASONS.membershipRemoved);
    expect(event.target).toMatchObject({
      organizationId: synced.organization.id,
      ownerUserId: synced.user.id,
      keyPrefix: apiKey!.keyPrefix,
    });
    expect(JSON.stringify(event)).not.toContain(plainKey);
    expect(JSON.stringify(event)).not.toContain(identity.user.email);
    captured.restore();
  });

  it("revokes only the departing member's unrevoked personal access tokens", async () => {
    const ownerIdentity = createWorkosIdentity();
    const departingIdentity = createWorkosIdentityForOrganization(
      ownerIdentity.organization,
      "translator",
    );

    await syncWorkosIdentity(db, ownerIdentity);
    await syncWorkosIdentity(db, departingIdentity);

    const [organization] = await db
      .select({ id: schema.organizations.id })
      .from(schema.organizations)
      .where(
        eq(
          schema.organizations.workosOrganizationId,
          ownerIdentity.organization.workosOrganizationId,
        ),
      )
      .limit(1);

    const [ownerUser] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.workosUserId, ownerIdentity.user.workosUserId))
      .limit(1);

    const [departingUser] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.workosUserId, departingIdentity.user.workosUserId))
      .limit(1);

    expect(organization).toBeDefined();
    expect(ownerUser).toBeDefined();
    expect(departingUser).toBeDefined();

    const [ownerKey] = await db
      .insert(schema.organizationApiKeys)
      .values({
        organizationId: organization!.id,
        name: "Owner Token",
        keyHash: `hash_owner_${randomUUID()}`,
        keyPrefix: "hl_owner",
        permissions: ["jobs:read"],
        createdByUserId: ownerUser!.id,
      })
      .returning({ id: schema.organizationApiKeys.id });

    const [departingKey] = await db
      .insert(schema.organizationApiKeys)
      .values({
        organizationId: organization!.id,
        name: "Departing Token",
        keyHash: `hash_departing_${randomUUID()}`,
        keyPrefix: "hl_depar",
        permissions: ["jobs:read"],
        createdByUserId: departingUser!.id,
      })
      .returning({ id: schema.organizationApiKeys.id });

    const [alreadyRevokedKey] = await db
      .insert(schema.organizationApiKeys)
      .values({
        organizationId: organization!.id,
        name: "Already Revoked Token",
        keyHash: `hash_revoked_${randomUUID()}`,
        keyPrefix: "hl_revok",
        permissions: ["jobs:read"],
        createdByUserId: departingUser!.id,
        revokedAt: new Date("2026-01-01T00:00:00.000Z"),
      })
      .returning({
        id: schema.organizationApiKeys.id,
        revokedAt: schema.organizationApiKeys.revokedAt,
      });

    const result = await revokeOrganizationMembershipAccess(db, {
      workosMembershipId: departingIdentity.membership.workosMembershipId,
      workosOrganizationId: ownerIdentity.organization.workosOrganizationId,
      workosUserId: departingIdentity.user.workosUserId,
    });

    expect(result.organizationMembershipsDeleted).toBe(1);
    expect(result.apiKeysRevoked).toBe(1);

    const [ownerKeyAfter] = await db
      .select({ revokedAt: schema.organizationApiKeys.revokedAt })
      .from(schema.organizationApiKeys)
      .where(eq(schema.organizationApiKeys.id, ownerKey!.id))
      .limit(1);
    const [departingKeyAfter] = await db
      .select({ revokedAt: schema.organizationApiKeys.revokedAt })
      .from(schema.organizationApiKeys)
      .where(eq(schema.organizationApiKeys.id, departingKey!.id))
      .limit(1);
    const [alreadyRevokedAfter] = await db
      .select({ revokedAt: schema.organizationApiKeys.revokedAt })
      .from(schema.organizationApiKeys)
      .where(eq(schema.organizationApiKeys.id, alreadyRevokedKey!.id))
      .limit(1);

    expect(ownerKeyAfter?.revokedAt).toBeNull();
    expect(departingKeyAfter?.revokedAt).not.toBeNull();
    expect(alreadyRevokedAfter?.revokedAt?.toISOString()).toBe(
      alreadyRevokedKey!.revokedAt!.toISOString(),
    );
  });

  it("deletes the departing member's personal project grants in this workspace", async () => {
    const ownerIdentity = createWorkosIdentity();
    const departingIdentity = createWorkosIdentityForOrganization(
      ownerIdentity.organization,
      "member",
    );
    const owner = await syncWorkosIdentity(db, ownerIdentity);
    const departing = await syncWorkosIdentity(db, departingIdentity);
    const organizationId = departing.organization.id;

    const projectId = `project_${randomUUID()}`;
    await db.insert(schema.projects).values({
      id: projectId,
      identifier: uniqueTestProjectIdentifier(),
      organizationId,
      teamId: null,
      createdByUserId: owner.user.id,
      name: "Granted Project",
      description: "",
      translationContext: "",
      source: "native",
      sourceLocale: "en",
      targetLocales: ["fr"],
    });
    await db.insert(schema.projectAccessGrants).values([
      { organizationId, projectId, userId: departing.user.id },
      { organizationId, projectId, userId: owner.user.id },
    ]);

    // The WorkOS webhook and reconcile both revoke through this function.
    const result = await revokeOrganizationMembershipAccess(db, {
      workosMembershipId: departingIdentity.membership.workosMembershipId,
      workosOrganizationId: ownerIdentity.organization.workosOrganizationId,
      workosUserId: departingIdentity.user.workosUserId,
    });

    expect(result.organizationMembershipsDeleted).toBe(1);
    expect(result.projectAccessGrantsDeleted).toBe(1);
    const remaining = await db
      .select({ userId: schema.projectAccessGrants.userId })
      .from(schema.projectAccessGrants)
      .where(eq(schema.projectAccessGrants.projectId, projectId));
    expect(remaining).toEqual([{ userId: owner.user.id }]);
  });

  it("gives the departing member's open tasks back and keeps finished ones", async () => {
    const ownerIdentity = createWorkosIdentity();
    const departingIdentity = createWorkosIdentityForOrganization(
      ownerIdentity.organization,
      "translator",
    );
    await syncWorkosIdentity(db, ownerIdentity);
    const departing = await syncWorkosIdentity(db, departingIdentity);
    const organizationId = departing.organization.id;

    const jobId = (status: string) => `job_${status}_${randomUUID()}`;
    const tasks = {
      queued: jobId("queued"),
      waiting_for_review: jobId("waiting"),
      succeeded: jobId("succeeded"),
      cancelled: jobId("cancelled"),
    } as const;
    await db.insert(schema.jobs).values(
      Object.entries(tasks).map(([status, id]) => ({
        id,
        organizationId,
        kind: "sync" as const,
        status: status as keyof typeof tasks,
        inputPayload: {},
        ownerUserId: departing.user.id,
        assigneeType: "user" as const,
      })),
    );

    // The WorkOS webhook removes a member through this function.
    await revokeOrganizationMembershipAccess(db, {
      workosMembershipId: departingIdentity.membership.workosMembershipId,
      workosOrganizationId: ownerIdentity.organization.workosOrganizationId,
      workosUserId: departingIdentity.user.workosUserId,
      actor: { type: "system", id: "workos_webhook" },
    });

    const rows = await db
      .select({ id: schema.jobs.id, ownerUserId: schema.jobs.ownerUserId })
      .from(schema.jobs)
      .where(eq(schema.jobs.organizationId, organizationId));
    const owners = Object.fromEntries(rows.map((row) => [row.id, row.ownerUserId]));
    expect(owners).toEqual({
      [tasks.queued]: null,
      [tasks.waiting_for_review]: null,
      [tasks.succeeded]: departing.user.id,
      [tasks.cancelled]: departing.user.id,
    });

    // Recorded as an assignee change, so the job change pump gives the tasks out again.
    const changes = await db
      .select({ jobId: schema.jobChangeEvents.jobId })
      .from(schema.jobChangeEvents)
      .where(
        and(
          eq(schema.jobChangeEvents.organizationId, organizationId),
          eq(schema.jobChangeEvents.type, "job.assignee_changed"),
        ),
      );
    expect(changes.map((change) => change.jobId).sort()).toEqual(
      [tasks.queued, tasks.waiting_for_review].sort(),
    );
  });

  it("revokes the departing member's Figma and Canva OAuth tokens", async () => {
    const ownerIdentity = createWorkosIdentity();
    const departingIdentity = createWorkosIdentityForOrganization(
      ownerIdentity.organization,
      "admin",
    );

    await syncWorkosIdentity(db, ownerIdentity);
    const departing = await syncWorkosIdentity(db, departingIdentity);

    const [ownerUser] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.workosUserId, ownerIdentity.user.workosUserId))
      .limit(1);

    const [apiKey] = await db
      .insert(schema.organizationApiKeys)
      .values({
        organizationId: departing.organization.id,
        name: "Plugin PAT",
        keyHash: `hash_plugin_${randomUUID()}`,
        keyPrefix: "hl_plugi",
        permissions: ["files:write", "jobs:write"],
        createdByUserId: ownerUser!.id,
      })
      .returning({ id: schema.organizationApiKeys.id });

    const [figmaConnection] = await db
      .insert(schema.figmaConnections)
      .values({
        organizationId: departing.organization.id,
        apiKeyId: apiKey!.id,
        displayName: "Org Figma",
        connectionTokenHash: `figma_conn_${randomUUID()}`,
        connectionTokenPrefix: "hl_figma",
      })
      .returning({ id: schema.figmaConnections.id });

    const [canvaConnection] = await db
      .insert(schema.canvaConnections)
      .values({
        organizationId: departing.organization.id,
        apiKeyId: apiKey!.id,
        displayName: "Org Canva",
        connectionTokenHash: `canva_conn_${randomUUID()}`,
        connectionTokenPrefix: "hl_canva",
      })
      .returning({ id: schema.canvaConnections.id });

    const [ownerFigmaToken] = await db
      .insert(schema.figmaOauthTokens)
      .values({
        connectionId: figmaConnection!.id,
        userId: ownerUser!.id,
        organizationId: departing.organization.id,
        accessTokenHash: `figma_at_owner_${randomUUID()}`,
        refreshTokenHash: `figma_rt_owner_${randomUUID()}`,
        accessTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        refreshTokenExpiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      })
      .returning({ id: schema.figmaOauthTokens.id });

    const [departingFigmaToken] = await db
      .insert(schema.figmaOauthTokens)
      .values({
        connectionId: figmaConnection!.id,
        userId: departing.user.id,
        organizationId: departing.organization.id,
        accessTokenHash: `figma_at_leaving_${randomUUID()}`,
        refreshTokenHash: `figma_rt_leaving_${randomUUID()}`,
        accessTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        refreshTokenExpiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      })
      .returning({ id: schema.figmaOauthTokens.id });

    const [departingCanvaToken] = await db
      .insert(schema.canvaOauthTokens)
      .values({
        connectionId: canvaConnection!.id,
        userId: departing.user.id,
        organizationId: departing.organization.id,
        accessTokenHash: `canva_at_leaving_${randomUUID()}`,
        refreshTokenHash: `canva_rt_leaving_${randomUUID()}`,
        accessTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        refreshTokenExpiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      })
      .returning({ id: schema.canvaOauthTokens.id });

    const alreadyRevokedAt = new Date("2026-01-01T00:00:00.000Z");
    const [alreadyRevokedFigmaToken] = await db
      .insert(schema.figmaOauthTokens)
      .values({
        connectionId: figmaConnection!.id,
        userId: departing.user.id,
        organizationId: departing.organization.id,
        accessTokenHash: `figma_at_revoked_${randomUUID()}`,
        refreshTokenHash: `figma_rt_revoked_${randomUUID()}`,
        accessTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        refreshTokenExpiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
        revokedAt: alreadyRevokedAt,
      })
      .returning({
        id: schema.figmaOauthTokens.id,
        revokedAt: schema.figmaOauthTokens.revokedAt,
      });

    const result = await revokeOrganizationMembershipAccess(db, {
      workosMembershipId: departingIdentity.membership.workosMembershipId,
      workosOrganizationId: ownerIdentity.organization.workosOrganizationId,
      workosUserId: departingIdentity.user.workosUserId,
    });

    expect(result.organizationMembershipsDeleted).toBe(1);
    expect(result.figmaOauthTokensRevoked).toBe(1);
    expect(result.canvaOauthTokensRevoked).toBe(1);

    const [ownerFigmaAfter] = await db
      .select({ revokedAt: schema.figmaOauthTokens.revokedAt })
      .from(schema.figmaOauthTokens)
      .where(eq(schema.figmaOauthTokens.id, ownerFigmaToken!.id))
      .limit(1);
    const [departingFigmaAfter] = await db
      .select({ revokedAt: schema.figmaOauthTokens.revokedAt })
      .from(schema.figmaOauthTokens)
      .where(eq(schema.figmaOauthTokens.id, departingFigmaToken!.id))
      .limit(1);
    const [departingCanvaAfter] = await db
      .select({ revokedAt: schema.canvaOauthTokens.revokedAt })
      .from(schema.canvaOauthTokens)
      .where(eq(schema.canvaOauthTokens.id, departingCanvaToken!.id))
      .limit(1);
    const [alreadyRevokedAfter] = await db
      .select({ revokedAt: schema.figmaOauthTokens.revokedAt })
      .from(schema.figmaOauthTokens)
      .where(eq(schema.figmaOauthTokens.id, alreadyRevokedFigmaToken!.id))
      .limit(1);

    expect(ownerFigmaAfter?.revokedAt).toBeNull();
    expect(departingFigmaAfter?.revokedAt).not.toBeNull();
    expect(departingCanvaAfter?.revokedAt).not.toBeNull();
    expect(alreadyRevokedAfter?.revokedAt?.toISOString()).toBe(
      alreadyRevokedFigmaToken!.revokedAt!.toISOString(),
    );
  });
});
