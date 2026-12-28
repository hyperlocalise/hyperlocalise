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
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { insertJobs } from "@/lib/job-change-events/job-writes";
import {
  commentExcerpt,
  IssueNotificationService,
} from "@/lib/projects/issue-sheet/issue-notification-service";
import { IssueSheetCommentService } from "@/lib/projects/issue-sheet/issue-sheet-comment-service";
import { IssueSheetService } from "@/lib/projects/issue-sheet/issue-sheet-service";
import { IssueSubscriptionService } from "@/lib/projects/issue-sheet/issue-subscription-service";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

const authFixture = createAuthTestFixture();
const notificationService = new IssueNotificationService();
const issueSheetService = new IssueSheetService();
const commentService = new IssueSheetCommentService();
const subscriptionService = new IssueSubscriptionService();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await authFixture.cleanup();
});

async function createProjectWithAssignee() {
  const actorIdentity = authFixture.createWorkosIdentityWithRole("admin");
  await authFixture.authHeadersFor(actorIdentity);
  const { organization, user: actor } = await authFixture.createLocalWorkosIdentity(actorIdentity);

  const memberIdentity = authFixture.createWorkosIdentityForOrganization(
    actorIdentity.organization,
    "member",
  );
  await authFixture.authHeadersFor(memberIdentity);
  const assigneeUserId = await authFixture.getLocalUserId(memberIdentity.user.workosUserId);

  const team = await ensureDefaultWorkspaceTeam(organization.id);
  await db
    .insert(schema.teamMemberships)
    .values({
      teamId: team.id,
      userId: assigneeUserId,
      role: "member",
    })
    .onConflictDoNothing();

  // Restore actor as the active test auth context for mutation calls.
  await authFixture.authHeadersFor(actorIdentity);

  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      organizationId: organization.id,
      teamId: team.id,
      createdByUserId: actor.id,
      name: "Notification Project",
      description: "",
      translationContext: "",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    })
    .returning();

  return {
    actor,
    assigneeUserId,
    actorIdentity,
    memberIdentity,
    organization,
    project,
  };
}

describe("commentExcerpt", () => {
  it("marks a picture, which would read as a file name", () => {
    expect(commentExcerpt("Cut off:\n\n![checkout](/api/orgs/acme/files/file_1)")).toBe(
      "Cut off: 🖼️ checkout",
    );
    expect(commentExcerpt("See [the docs](https://example.com)")).toBe("See the docs");
  });
});

describe("IssueNotificationService", () => {
  it("skips the actor and notifies the assignee on assign", async () => {
    const { actor, assigneeUserId, organization, project } = await createProjectWithAssignee();

    const issue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: {
        title: "Assign me",
        assigneeUserId,
      },
    });

    const rows = await db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipientUserId: assigneeUserId,
      type: "assigned",
      actorUserId: actor.id,
    });
    expect(rows.every((row) => row.recipientUserId !== actor.id)).toBe(true);
  });

  it("returns populated and absent priorities from list and getById", async () => {
    const { actor, assigneeUserId, memberIdentity, organization, project } =
      await createProjectWithAssignee();

    const prioritizedIssue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: {
        title: "Priority notification",
        assigneeUserId,
        priority: "P0",
      },
    });
    const unprioritizedIssue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: {
        title: "Unprioritized notification",
        assigneeUserId,
      },
    });

    await authFixture.authHeadersFor(memberIdentity);
    const auth = globalThis.__testApiAuthContext!;
    const listed = await notificationService.list(auth, { limit: 10 });
    const prioritizedNotification = listed.notifications.find(
      (notification) => notification.issueId === prioritizedIssue.id,
    );
    const unprioritizedNotification = listed.notifications.find(
      (notification) => notification.issueId === unprioritizedIssue.id,
    );

    expect(prioritizedNotification).toMatchObject({
      issueId: prioritizedIssue.id,
      priority: "P0",
    });
    expect(unprioritizedNotification).toMatchObject({
      issueId: unprioritizedIssue.id,
      priority: null,
    });

    await expect(
      notificationService.getById(auth, prioritizedNotification!.id),
    ).resolves.toMatchObject({
      issueId: prioritizedIssue.id,
      priority: "P0",
    });
    await expect(
      notificationService.getById(auth, unprioritizedNotification!.id),
    ).resolves.toMatchObject({
      issueId: unprioritizedIssue.id,
      priority: null,
    });
  });

  it("dedupes repeated assignment notifications for the same assignee", async () => {
    const { actor, assigneeUserId, organization, project } = await createProjectWithAssignee();
    const issue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: { title: "Dedupe assign" },
    });

    await notificationService.notifyAssigned({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      actorUserId: actor.id,
      assigneeUserId,
    });
    await notificationService.notifyAssigned({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      actorUserId: actor.id,
      assigneeUserId,
    });

    const rows = await db
      .select()
      .from(schema.issueNotifications)
      .where(
        and(
          eq(schema.issueNotifications.issueId, issue.id),
          eq(schema.issueNotifications.recipientUserId, assigneeUserId),
          eq(schema.issueNotifications.type, "assigned"),
        ),
      );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.readAt).toBeNull();
  });

  it("sends mention notifications without also sending a comment notification to the same user", async () => {
    const { actor, assigneeUserId, organization, project } = await createProjectWithAssignee();
    const issue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: {
        title: "Comment watchers",
        assigneeUserId,
      },
    });

    await db
      .delete(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    const auth = globalThis.__testApiAuthContext!;
    const created = await commentService.create({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      actorUserId: actor.id,
      role: "admin",
      auth,
      body: {
        body: "Hello assignee",
        mentionedUserIds: [assigneeUserId],
      },
    });
    expect(created.ok).toBe(true);

    const rows = await db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipientUserId: assigneeUserId,
      type: "mentioned",
    });
  });

  it("notifies implicit watchers on status change and excludes the actor", async () => {
    const { actor, assigneeUserId, organization, project } = await createProjectWithAssignee();
    const issue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: {
        title: "Status watch",
        assigneeUserId,
      },
    });

    await db
      .delete(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    await issueSheetService.updateIssue({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      actorUserId: actor.id,
      body: { status: "in_progress" },
    });

    const rows = await db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    expect(rows.some((row) => row.type === "status_changed")).toBe(true);
    expect(rows.every((row) => row.recipientUserId !== actor.id)).toBe(true);
    expect(rows.some((row) => row.recipientUserId === assigneeUserId)).toBe(true);
  });

  it("resolves watchers from persisted subscriptions", async () => {
    const { actor, assigneeUserId, organization, project } = await createProjectWithAssignee();
    const issue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: {
        title: "Watchers",
        assigneeUserId,
      },
    });

    const auth = globalThis.__testApiAuthContext!;
    await commentService.create({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      actorUserId: actor.id,
      role: "admin",
      auth,
      body: {
        body: "mention assignee again",
        mentionedUserIds: [assigneeUserId],
      },
    });

    const watchers = await notificationService.resolveWatchers(issue.id);
    expect(watchers.has(actor.id)).toBe(true);
    expect(watchers.has(assigneeUserId)).toBe(true);
  });

  it("notifies the new assignee and previous assignee watchers on reassignment", async () => {
    const { actor, assigneeUserId, organization, project, actorIdentity } =
      await createProjectWithAssignee();

    const nextIdentity = authFixture.createWorkosIdentityForOrganization(
      actorIdentity.organization,
      "member",
    );
    await authFixture.authHeadersFor(nextIdentity);
    const nextAssigneeUserId = await authFixture.getLocalUserId(nextIdentity.user.workosUserId);
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    await db
      .insert(schema.teamMemberships)
      .values({
        teamId: team.id,
        userId: nextAssigneeUserId,
        role: "member",
      })
      .onConflictDoNothing();
    await authFixture.authHeadersFor(actorIdentity);

    const issue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: {
        title: "Reassign me",
        assigneeUserId,
      },
    });

    await db
      .delete(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    await issueSheetService.updateIssue({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      actorUserId: actor.id,
      body: { assigneeUserId: nextAssigneeUserId },
    });

    const rows = await db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    expect(
      rows.some((row) => row.type === "assigned" && row.recipientUserId === nextAssigneeUserId),
    ).toBe(true);
    expect(
      rows.some((row) => row.type === "assignee_changed" && row.recipientUserId === assigneeUserId),
    ).toBe(true);
    expect(
      rows.some(
        (row) => row.type === "assignee_changed" && row.recipientUserId === nextAssigneeUserId,
      ),
    ).toBe(false);
    expect(rows.every((row) => row.recipientUserId !== actor.id)).toBe(true);
  });

  it("notifies the previous assignee on unassign without creating an assigned notification", async () => {
    const { actor, assigneeUserId, organization, project } = await createProjectWithAssignee();
    const issue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: {
        title: "Unassign me",
        assigneeUserId,
      },
    });

    await db
      .delete(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    await issueSheetService.updateIssue({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      actorUserId: actor.id,
      body: { assigneeUserId: null },
    });

    const rows = await db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    expect(rows.some((row) => row.type === "assigned")).toBe(false);
    expect(
      rows.some((row) => row.type === "assignee_changed" && row.recipientUserId === assigneeUserId),
    ).toBe(true);
    expect(rows.every((row) => row.recipientUserId !== actor.id)).toBe(true);
  });

  it("no-ops assignee-changed fan-out when the issue row is missing", async () => {
    const { actor, assigneeUserId, organization, project } = await createProjectWithAssignee();

    await notificationService.notifyAssigneeChanged({
      organizationId: organization.id,
      projectId: project.id,
      issueId: randomUUID(),
      actorUserId: actor.id,
      previousAssigneeUserId: assigneeUserId,
      nextAssigneeUserId: null,
    });

    const rows = await db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.organizationId, organization.id));

    expect(rows).toHaveLength(0);
  });

  it("stops status fan-out after an assignee unsubscribes", async () => {
    const { actor, assigneeUserId, organization, project } = await createProjectWithAssignee();
    const issue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: {
        title: "Unwatch stops fan-out",
        assigneeUserId,
      },
    });

    await subscriptionService.unsubscribe({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      userId: assigneeUserId,
    });

    await db
      .delete(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    await issueSheetService.updateIssue({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      actorUserId: actor.id,
      body: { status: "in_progress" },
    });

    const rows = await db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    expect(
      rows.some((row) => row.type === "status_changed" && row.recipientUserId === assigneeUserId),
    ).toBe(false);
  });

  it("notifies an explicit third-party subscriber on status change", async () => {
    const { actor, assigneeUserId, organization, project, actorIdentity } =
      await createProjectWithAssignee();

    const watcherIdentity = authFixture.createWorkosIdentityForOrganization(
      actorIdentity.organization,
      "member",
    );
    await authFixture.authHeadersFor(watcherIdentity);
    const watcherUserId = await authFixture.getLocalUserId(watcherIdentity.user.workosUserId);
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    await db
      .insert(schema.teamMemberships)
      .values({
        teamId: team.id,
        userId: watcherUserId,
        role: "member",
      })
      .onConflictDoNothing();
    await authFixture.authHeadersFor(actorIdentity);

    const issue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: {
        title: "Explicit watcher",
        assigneeUserId,
      },
    });

    await subscriptionService.subscribe({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      userId: watcherUserId,
    });

    await db
      .delete(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    await issueSheetService.updateIssue({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      actorUserId: actor.id,
      body: { status: "in_progress" },
    });

    const rows = await db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    expect(
      rows.some((row) => row.type === "status_changed" && row.recipientUserId === watcherUserId),
    ).toBe(true);
    expect(
      rows.some((row) => row.type === "status_changed" && row.recipientUserId === assigneeUserId),
    ).toBe(true);
    expect(rows.every((row) => row.recipientUserId !== actor.id)).toBe(true);
  });

  it("does not notify org members who lack project team access on mention", async () => {
    const { actor, assigneeUserId, organization, project, actorIdentity } =
      await createProjectWithAssignee();
    const issue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: {
        title: "Team-scoped mention",
        assigneeUserId,
      },
    });

    await db
      .delete(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    const outsiderIdentity = authFixture.createWorkosIdentityForOrganization(
      actorIdentity.organization,
      "member",
    );
    await authFixture.authHeadersFor(outsiderIdentity);
    const outsiderUserId = await authFixture.getLocalUserId(outsiderIdentity.user.workosUserId);
    await authFixture.authHeadersFor(actorIdentity);

    const auth = globalThis.__testApiAuthContext!;
    const created = await commentService.create({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      actorUserId: actor.id,
      role: "admin",
      auth,
      body: {
        body: "ping outsider",
        mentionedUserIds: [assigneeUserId, outsiderUserId],
      },
    });
    expect(created.ok).toBe(true);

    const rows = await db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    expect(
      rows.some((row) => row.recipientUserId === assigneeUserId && row.type === "mentioned"),
    ).toBe(true);
    expect(rows.some((row) => row.recipientUserId === outsiderUserId)).toBe(false);
  });

  it("notifies newly added mentions when a comment is edited", async () => {
    const { actor, assigneeUserId, organization, project } = await createProjectWithAssignee();
    const issue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: {
        title: "Mention on edit",
        assigneeUserId,
      },
    });

    const auth = globalThis.__testApiAuthContext!;
    const created = await commentService.create({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      actorUserId: actor.id,
      role: "admin",
      auth,
      body: { body: "Initial comment" },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }

    await db
      .delete(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    const updated = await commentService.update({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      commentId: created.value.id,
      actorUserId: actor.id,
      role: "admin",
      auth,
      body: {
        body: "Updated with mention",
        mentionedUserIds: [assigneeUserId],
      },
    });
    expect(updated.ok).toBe(true);

    const rows = await db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipientUserId: assigneeUserId,
      type: "mentioned",
    });
  });

  it("does not bump mention notification readAt when mentions are unchanged on edit", async () => {
    const { actor, assigneeUserId, organization, project } = await createProjectWithAssignee();
    const issue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: {
        title: "Keep mention",
        assigneeUserId,
      },
    });

    const auth = globalThis.__testApiAuthContext!;
    const created = await commentService.create({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      actorUserId: actor.id,
      role: "admin",
      auth,
      body: {
        body: "Hello assignee",
        mentionedUserIds: [assigneeUserId],
      },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }

    const readAt = new Date("2026-01-01T00:00:00.000Z");
    await db
      .update(schema.issueNotifications)
      .set({ readAt })
      .where(
        and(
          eq(schema.issueNotifications.issueId, issue.id),
          eq(schema.issueNotifications.recipientUserId, assigneeUserId),
          eq(schema.issueNotifications.type, "mentioned"),
        ),
      );

    const updated = await commentService.update({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      commentId: created.value.id,
      actorUserId: actor.id,
      role: "admin",
      auth,
      body: {
        body: "Hello assignee again",
        mentionedUserIds: [assigneeUserId],
      },
    });
    expect(updated.ok).toBe(true);

    const [row] = await db
      .select()
      .from(schema.issueNotifications)
      .where(
        and(
          eq(schema.issueNotifications.issueId, issue.id),
          eq(schema.issueNotifications.recipientUserId, assigneeUserId),
          eq(schema.issueNotifications.type, "mentioned"),
        ),
      );

    expect(row?.readAt?.toISOString()).toBe(readAt.toISOString());
  });

  it("does not send comment notifications to watchers when a mention is added on edit", async () => {
    const { actor, assigneeUserId, organization, project } = await createProjectWithAssignee();
    const issue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: {
        title: "Watcher on edit",
        assigneeUserId,
      },
    });

    const auth = globalThis.__testApiAuthContext!;
    const created = await commentService.create({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      actorUserId: actor.id,
      role: "admin",
      auth,
      body: { body: "No mention yet" },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }

    const commentRowsBefore = await db
      .select()
      .from(schema.issueNotifications)
      .where(
        and(
          eq(schema.issueNotifications.issueId, issue.id),
          eq(schema.issueNotifications.recipientUserId, assigneeUserId),
          eq(schema.issueNotifications.type, "comment"),
        ),
      );
    expect(commentRowsBefore).toHaveLength(1);

    const updated = await commentService.update({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      commentId: created.value.id,
      actorUserId: actor.id,
      role: "admin",
      auth,
      body: {
        body: "Now with mention",
        mentionedUserIds: [assigneeUserId],
      },
    });
    expect(updated.ok).toBe(true);

    const commentRowsAfter = await db
      .select()
      .from(schema.issueNotifications)
      .where(
        and(
          eq(schema.issueNotifications.issueId, issue.id),
          eq(schema.issueNotifications.recipientUserId, assigneeUserId),
          eq(schema.issueNotifications.type, "comment"),
        ),
      );
    expect(commentRowsAfter).toHaveLength(1);

    const mentionedRows = await db
      .select()
      .from(schema.issueNotifications)
      .where(
        and(
          eq(schema.issueNotifications.issueId, issue.id),
          eq(schema.issueNotifications.recipientUserId, assigneeUserId),
          eq(schema.issueNotifications.type, "mentioned"),
        ),
      );
    expect(mentionedRows).toHaveLength(1);
  });

  it("notifies only newly added mentions when a comment edit replaces mentions", async () => {
    const { actor, assigneeUserId, organization, project, actorIdentity } =
      await createProjectWithAssignee();
    const issue = await issueSheetService.createIssue({
      organizationId: organization.id,
      projectId: project.id,
      actorUserId: actor.id,
      body: {
        title: "Replace mentions on edit",
        assigneeUserId,
      },
    });

    const replacementIdentity = authFixture.createWorkosIdentityForOrganization(
      actorIdentity.organization,
      "member",
    );
    await authFixture.authHeadersFor(replacementIdentity);
    const replacementUserId = await authFixture.getLocalUserId(
      replacementIdentity.user.workosUserId,
    );
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    await db
      .insert(schema.teamMemberships)
      .values({
        teamId: team.id,
        userId: replacementUserId,
        role: "member",
      })
      .onConflictDoNothing();
    await authFixture.authHeadersFor(actorIdentity);

    const auth = globalThis.__testApiAuthContext!;
    const created = await commentService.create({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      actorUserId: actor.id,
      role: "admin",
      auth,
      body: {
        body: "Mention assignee first",
        mentionedUserIds: [assigneeUserId],
      },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }

    await db
      .delete(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));

    const updated = await commentService.update({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      commentId: created.value.id,
      actorUserId: actor.id,
      role: "admin",
      auth,
      body: {
        body: "Now mention replacement only",
        mentionedUserIds: [replacementUserId],
      },
    });
    expect(updated.ok).toBe(true);

    const rows = await db
      .select()
      .from(schema.issueNotifications)
      .where(
        and(
          eq(schema.issueNotifications.issueId, issue.id),
          eq(schema.issueNotifications.type, "mentioned"),
        ),
      );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.recipientUserId).toBe(replacementUserId);

    const cleared = await commentService.update({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      commentId: created.value.id,
      actorUserId: actor.id,
      role: "admin",
      auth,
      body: {
        body: "No mentions left",
        mentionedUserIds: [],
      },
    });
    expect(cleared.ok).toBe(true);

    const rowsAfterClear = await db
      .select()
      .from(schema.issueNotifications)
      .where(
        and(
          eq(schema.issueNotifications.issueId, issue.id),
          eq(schema.issueNotifications.type, "mentioned"),
        ),
      );
    // Removing mentions must not emit another notification row.
    expect(rowsAfterClear).toHaveLength(1);
    expect(rowsAfterClear[0]?.recipientUserId).toBe(replacementUserId);
  });

  describe("an answer to the query of someone who has only their task", () => {
    async function createVendorQuery({
      taskLocales = ["fr-FR"],
      ...jobValues
    }: Partial<typeof schema.jobs.$inferInsert> & { taskLocales?: string[] } = {}) {
      const setup = await createProjectWithAssignee();
      const { actor, assigneeUserId: vendorUserId, organization, project } = setup;
      await db
        .delete(schema.teamMemberships)
        .where(eq(schema.teamMemberships.userId, vendorUserId));
      const [team] = await db
        .insert(schema.teams)
        .values({
          organizationId: organization.id,
          slug: `vendor-${randomUUID().slice(0, 8)}`,
          name: "Vendor",
          isVendor: true,
        })
        .returning();
      await db
        .insert(schema.teamMemberships)
        .values({ teamId: team!.id, userId: vendorUserId, role: "member" });

      const storedFileId = `file_${randomUUID()}`;
      await db.insert(schema.storedFiles).values({
        id: storedFileId,
        organizationId: organization.id,
        projectId: project!.id,
        role: "source",
        sourceKind: "repository_file",
        storageProvider: "test",
        storageKey: storedFileId,
        storageUrl: storedFileId,
        filename: "app.json",
        contentType: "application/json",
        byteSize: 10,
        sha256: "deadbeef",
      });
      const [file] = await db
        .insert(schema.repositorySourceFiles)
        .values({
          organizationId: organization.id,
          projectId: project!.id,
          sourcePath: "locales/app.json",
        })
        .returning();
      const [version] = await db
        .insert(schema.repositorySourceFileVersions)
        .values({
          organizationId: organization.id,
          projectId: project!.id,
          repositorySourceFileId: file!.id,
          storedFileId,
          sourcePath: "locales/app.json",
          sourceHash: "deadbeef",
        })
        .returning();
      const [key] = await db
        .insert(schema.projectTranslationKeys)
        .values({
          organizationId: organization.id,
          projectId: project!.id,
          repositorySourceFileId: file!.id,
          key: "greeting",
          sourceText: "Hello",
          normalizedSourceText: "hello",
        })
        .returning();
      const jobId = `job_${randomUUID()}`;
      await insertJobs(db, {
        values: {
          id: jobId,
          organizationId: organization.id,
          projectId: project!.id,
          createdByUserId: actor.id,
          kind: "proofread",
          status: "waiting_for_review",
          assigneeType: "user",
          ownerUserId: vendorUserId,
          inputPayload: { sourceFileId: storedFileId, targetLocales: taskLocales },
          ...jobValues,
        },
      });
      await db
        .insert(schema.translationJobDetails)
        .values({ jobId, type: "file", sourceFileVersionId: version!.id });
      const [query] = await db
        .insert(schema.issueSheetIssues)
        .values({
          organizationId: organization.id,
          projectId: project!.id,
          identifier: "NOT-1",
          number: 1,
          title: "Is this a greeting?",
          issueType: "context_request",
          targetLocale: "fr-FR",
          translationKeyId: key!.id,
          reporterUserId: vendorUserId,
        })
        .returning();
      const answers = () =>
        db
          .select()
          .from(schema.issueNotifications)
          .where(eq(schema.issueNotifications.recipientUserId, vendorUserId));
      const answer = {
        organizationId: organization.id,
        projectId: project!.id,
        issueId: query!.id,
        commentId: randomUUID(),
        commentBody: "Yes, on the **home** page.",
      };
      return { ...setup, answer, answers, jobId, keyId: key!.id, queryId: query!.id };
    }

    it("tells them about their task when a person or the agent answers", async () => {
      const { actor, answer, answers, jobId, keyId, queryId } = await createVendorQuery();

      await notificationService.notifyCommentCreated({
        ...answer,
        actorUserId: actor.id,
        mentionedUserIds: [],
      });
      const [fromPerson] = await answers();
      expect(fromPerson).toMatchObject({
        type: "query_answered",
        jobId,
        issueId: null,
        actorUserId: actor.id,
        payload: {
          issueTitle: "Is this a greeting?",
          queryId,
          commentExcerpt: "Yes, on the home page.",
          translationKeyId: keyId,
          targetLocale: "fr-FR",
        },
      });

      await notificationService.notifyAgentReplied({
        ...answer,
        commentId: randomUUID(),
        recipientUserId: actor.id,
      });
      const all = await answers();
      expect(all).toHaveLength(2);
      const fromAgent = all.find((row) => row.actorUserId === null);
      expect(fromAgent).toMatchObject({ type: "query_answered", payload: { actorKind: "agent" } });
    });

    it("tells them about a query for all languages in the first language of their task", async () => {
      const { answer, answers, jobId, keyId, queryId } = await createVendorQuery({
        taskLocales: ["ja-JP", "de-DE"],
      });
      await db
        .update(schema.issueSheetIssues)
        .set({ targetLocale: null })
        .where(eq(schema.issueSheetIssues.id, queryId));

      await notificationService.notifyAgentReplied({
        ...answer,
        recipientUserId: randomUUID(),
      });
      expect(await answers()).toMatchObject([
        {
          type: "query_answered",
          jobId,
          payload: { queryId, translationKeyId: keyId, targetLocale: "ja-JP" },
        },
      ]);
    });

    it.each([
      ["has ended", { status: "succeeded" as const }],
      ["is in another language", { taskLocales: ["de-DE"] }],
      ["is someone else's", { ownerUserId: null }],
    ])("tells nobody when the task %s", async (_name, jobValues) => {
      const { actor, answer, answers } = await createVendorQuery(jobValues);
      await notificationService.notifyCommentCreated({
        ...answer,
        actorUserId: actor.id,
        mentionedUserIds: [],
      });
      expect(await answers()).toHaveLength(0);
    });
  });
});
