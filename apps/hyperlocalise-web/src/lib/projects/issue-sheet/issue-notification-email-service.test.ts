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
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { insertJobs } from "@/lib/job-change-events/job-writes";
import { userNotificationPreferencesService } from "@/lib/notifications/user-notification-preferences-service";
import {
  ISSUE_NOTIFICATION_DIGEST_MIN_AGE_MS,
  IssueNotificationEmailService,
} from "@/lib/projects/issue-sheet/issue-notification-email-service";
import { IssueNotificationService } from "@/lib/projects/issue-sheet/issue-notification-service";
import { IssueSheetService } from "@/lib/projects/issue-sheet/issue-sheet-service";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";
import type { IssueNotificationEmailEventData } from "@/lib/workflow/types";

const enqueueMock = vi.fn(async (_event: IssueNotificationEmailEventData) => ({
  ids: ["workflow_run_1"],
}));

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    env: {
      ...actual.env,
      RESEND_API_KEY: "test-resend-api-key",
      RESEND_FROM_ADDRESS: "notifications@example.com",
      RESEND_FROM_NAME: "Hyperlocalise",
      HYPERLOCALISE_PUBLIC_APP_URL: "https://app.example.com",
    },
  };
});

const authFixture = createAuthTestFixture();
const notificationService = new IssueNotificationService();
const emailService = new IssueNotificationEmailService(db, {
  enqueue: enqueueMock,
});
const issueSheetService = new IssueSheetService();

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(() => {
  enqueueMock.mockClear();
});

afterEach(async () => {
  await authFixture.cleanup();
});

async function createAssignedNotification() {
  const actorIdentity = authFixture.createWorkosIdentityWithRole("admin");
  await authFixture.authHeadersFor(actorIdentity);
  const { organization, user: actor } = await authFixture.createLocalWorkosIdentity(actorIdentity);

  const memberIdentity = authFixture.createWorkosIdentityForOrganization(
    actorIdentity.organization,
    "member",
  );
  await authFixture.authHeadersFor(memberIdentity);
  const assigneeUserId = await authFixture.getLocalUserId(memberIdentity.user.workosUserId);
  const { user: assignee } = await authFixture.createLocalWorkosIdentity(memberIdentity);

  const team = await ensureDefaultWorkspaceTeam(organization.id);
  await db
    .insert(schema.teamMemberships)
    .values({
      teamId: team.id,
      userId: assigneeUserId,
      role: "member",
    })
    .onConflictDoNothing();

  await authFixture.authHeadersFor(actorIdentity);

  await db
    .update(schema.organizations)
    .set({ slug: organization.slug ?? `org-${randomUUID().slice(0, 8)}` })
    .where(eq(schema.organizations.id, organization.id));

  const [org] = await db
    .select()
    .from(schema.organizations)
    .where(eq(schema.organizations.id, organization.id))
    .limit(1);

  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      organizationId: organization.id,
      teamId: team.id,
      createdByUserId: actor.id,
      name: "Email Notification Project",
      description: "",
      translationContext: "",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    })
    .returning();

  const issue = await issueSheetService.createIssue({
    organizationId: organization.id,
    projectId: project.id,
    actorUserId: actor.id,
    body: {
      title: "Email me",
      assigneeUserId,
    },
  });

  const [notification] = await db
    .select()
    .from(schema.issueNotifications)
    .where(eq(schema.issueNotifications.issueId, issue.id))
    .limit(1);

  return {
    actor,
    assignee,
    assigneeUserId,
    organization: org ?? organization,
    project,
    issue,
    notification,
  };
}

describe("IssueNotificationEmailService", () => {
  it("skips enqueue when preferences are disabled", async () => {
    const { notification, assigneeUserId } = await createAssignedNotification();
    expect(notification).toBeTruthy();

    await userNotificationPreferencesService.upsertForUser(assigneeUserId, {
      emailEnabled: false,
      emailFormat: "immediate",
    });

    await emailService.deliverImmediate([notification!.id]);
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it("enqueues immediate email onto the workflow queue", async () => {
    const { notification, assigneeUserId, assignee } = await createAssignedNotification();
    expect(notification).toBeTruthy();

    await userNotificationPreferencesService.upsertForUser(assigneeUserId, {
      emailEnabled: true,
      emailFormat: "immediate",
    });

    await emailService.deliverImmediate([notification!.id]);

    expect(enqueueMock).toHaveBeenCalledTimes(1);
    const event = enqueueMock.mock.calls[0]?.[0];
    expect(event).toMatchObject({
      kind: "issue_notification_email",
      recipientUserId: assigneeUserId,
      emailFormat: "immediate",
      to: assignee.email,
      notificationIds: [notification!.id],
    });
    expect(event!.subject).toMatch(/ assigned Email me to you$/);
    expect(event!.html).toContain("Open the query");
    expect(event!.html).toContain(`/inbox/notifications/${notification!.id}"`);
    expect(event!.text).toContain("Open your Inbox");

    // emailed_at is marked by the workflow consumer, not the producer.
    const [updated] = await db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.id, notification!.id))
      .limit(1);
    expect(updated?.emailedAt).toBeNull();
  });

  it("writes to people in the language and time zone of their Preferences", async () => {
    const { notification, assigneeUserId } = await createAssignedNotification();
    await userNotificationPreferencesService.upsertForUser(assigneeUserId, {
      emailEnabled: true,
      emailFormat: "immediate",
    });
    await db.insert(schema.userPreferences).values({
      userId: assigneeUserId,
      theme: "light",
      locale: "vi-VN",
      timezone: "Not/AZone",
      hourCycle: "h23",
    });

    await emailService.deliverImmediate([notification!.id]);
    // A time zone that this server does not know does not stop the email.
    expect(enqueueMock.mock.calls[0]?.[0].html).toContain('lang="vi-VN"');
  });

  it("uses the workspace's own words in the reader's language, else those for every language", async () => {
    const { notification, assigneeUserId, organization, project } =
      await createAssignedNotification();
    await userNotificationPreferencesService.upsertForUser(assigneeUserId, {
      emailEnabled: true,
      emailFormat: "immediate",
    });
    await db.insert(schema.notificationEmailTexts).values([
      {
        organizationId: organization.id,
        type: "assigned",
        locale: "all",
        subject: "{{title}} in {{project}}",
        message: "Reply within a day.",
      },
      {
        organizationId: organization.id,
        type: "assigned",
        locale: "vi-VN",
        subject: "",
        message: "Vui lòng trả lời trong ngày.",
      },
    ]);

    await emailService.deliverImmediate([notification!.id]);
    expect(enqueueMock.mock.calls[0]?.[0]).toMatchObject({
      subject: `Email me in ${project!.name}`,
      text: expect.stringContaining("Reply within a day."),
    });

    await db.insert(schema.userPreferences).values({
      userId: assigneeUserId,
      theme: "light",
      locale: "vi-VN",
      timezone: "UTC",
      hourCycle: "h23",
    });
    enqueueMock.mockClear();
    await emailService.deliverImmediate([notification!.id]);
    const event = enqueueMock.mock.calls[0]?.[0];
    expect(event?.text).toContain("Vui lòng trả lời trong ngày.");
    expect(event?.text).not.toContain("Reply within a day.");
    expect(event?.subject).toContain("Email me");
    expect(event?.subject).not.toBe(`Email me in ${project!.name}`);
  });

  it.each([
    ["a group that is off", ["queries" as const], null],
    ["a muted project", [], "muted" as const],
  ])("emails nothing of %s, now or later", async (_, emailOff, level) => {
    const { notification, assigneeUserId, project } = await createAssignedNotification();
    const save = (emailOff: "queries"[] = []) =>
      userNotificationPreferencesService.upsertForUser(assigneeUserId, {
        emailEnabled: true,
        emailFormat: "immediate",
        emailOff,
      });
    await save([...emailOff]);
    if (level) {
      await db
        .insert(schema.userProjectNotificationLevels)
        .values({ userId: assigneeUserId, projectId: project!.id, level });
    }

    await emailService.deliverImmediate([notification!.id]);
    await save();
    await db
      .delete(schema.userProjectNotificationLevels)
      .where(eq(schema.userProjectNotificationLevels.userId, assigneeUserId));
    await emailService.deliverImmediate([notification!.id]);
    expect(enqueueMock).not.toHaveBeenCalled();
    const [row] = await db
      .select({ readAt: schema.issueNotifications.readAt })
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.id, notification!.id));
    expect(row?.readAt).toBeNull();
  });

  it("emails work given to someone in a project set to mentions only", async () => {
    const { notification, assigneeUserId, project } = await createAssignedNotification();
    await userNotificationPreferencesService.upsertForUser(assigneeUserId, {
      emailEnabled: true,
      emailFormat: "immediate",
    });
    await db
      .insert(schema.userProjectNotificationLevels)
      .values({ userId: assigneeUserId, projectId: project!.id, level: "mentions" });
    await emailService.deliverImmediate([notification!.id]);
    expect(enqueueMock).toHaveBeenCalledOnce();
  });

  it("links a vendor to the task and My jobs, since the Inbox is closed to them", async () => {
    const { actor, assigneeUserId, organization, project } = await createAssignedNotification();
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
      .values({ teamId: team!.id, userId: assigneeUserId, role: "member" });
    const jobId = `job_${randomUUID()}`;
    await insertJobs(db, {
      values: {
        id: jobId,
        organizationId: organization.id,
        projectId: project!.id,
        createdByUserId: actor.id,
        kind: "proofread",
        status: "queued",
        assigneeType: "user",
        ownerUserId: assigneeUserId,
        inputPayload: { targetLocales: ["fr-FR", "ar"] },
      },
    });
    await userNotificationPreferencesService.upsertForUser(assigneeUserId, {
      emailEnabled: true,
      emailFormat: "immediate",
    });
    const ids = await notificationService.notifyJob({
      organizationId: organization.id,
      projectId: project!.id,
      jobId,
      actorUserId: actor.id,
      recipientUserIds: [assigneeUserId],
      type: "job_assigned",
      dedupeKeyFor: (recipientUserId) => `${jobId}:${recipientUserId}`,
      payload: { issueTitle: "Vendor task" },
      deferEmail: true,
    });
    enqueueMock.mockClear();

    await emailService.deliverImmediate(ids);
    expect(enqueueMock).toHaveBeenCalledOnce();
    const { html, text } = enqueueMock.mock.calls[0]![0];
    const workspaceUrl = `https://app.example.com/org/${organization.slug}`;
    expect(html).toContain(`${workspaceUrl}/projects/${project!.id}/jobs/${jobId}"`);
    expect(text).toContain(`Open My jobs: ${workspaceUrl}/my-jobs`);
    expect(text).toContain(`or unsubscribe: ${workspaceUrl}/my-jobs#task-updates`);
    expect(html).not.toContain("/inbox");
    // The languages come from the job, and the project from the notification.
    expect(html).toContain("French (France)");
    expect(html).toContain("Arabic");
    expect(text).toContain(project!.name);
  });

  it("skips enqueue when the inbox item is already read", async () => {
    const { notification, assigneeUserId } = await createAssignedNotification();
    expect(notification).toBeTruthy();

    await userNotificationPreferencesService.upsertForUser(assigneeUserId, {
      emailEnabled: true,
      emailFormat: "immediate",
    });
    await db
      .update(schema.issueNotifications)
      .set({ readAt: new Date() })
      .where(eq(schema.issueNotifications.id, notification!.id));

    await emailService.deliverImmediate([notification!.id]);
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it("digest tick enqueues aged unread notifications", async () => {
    const { notification, assigneeUserId } = await createAssignedNotification();
    expect(notification).toBeTruthy();

    await userNotificationPreferencesService.upsertForUser(assigneeUserId, {
      emailEnabled: true,
      emailFormat: "digest",
    });

    const agedCreatedAt = new Date(Date.now() - ISSUE_NOTIFICATION_DIGEST_MIN_AGE_MS - 1000);
    await db
      .update(schema.issueNotifications)
      .set({ createdAt: agedCreatedAt, emailedAt: null, readAt: null })
      .where(eq(schema.issueNotifications.id, notification!.id));

    const results = await emailService.runDigestTick();
    expect(results.emailsEnqueued).toBeGreaterThanOrEqual(1);
    expect(enqueueMock).toHaveBeenCalled();
    expect(enqueueMock.mock.calls[0]?.[0]).toMatchObject({
      recipientUserId: assigneeUserId,
      emailFormat: "digest",
    });

    enqueueMock.mockClear();
    const preferenceSpy = vi
      .spyOn(userNotificationPreferencesService, "getForUser")
      .mockResolvedValue({ emailEnabled: false, emailFormat: "digest" });
    try {
      const optedOutResults = await emailService.runDigestTick();
      expect(optedOutResults.emailsEnqueued).toBe(0);
      expect(optedOutResults.notificationsQueued).toBe(0);
      expect(enqueueMock).not.toHaveBeenCalled();
    } finally {
      preferenceSpy.mockRestore();
    }
  });

  describe("once a day", () => {
    async function createDailyReader(timezone: string) {
      const created = await createAssignedNotification();
      const userId = created.assigneeUserId;
      await userNotificationPreferencesService.upsertForUser(userId, {
        emailEnabled: true,
        emailFormat: "daily",
      });
      await db
        .insert(schema.userPreferences)
        .values({ userId, theme: "light", locale: "en", timezone, hourCycle: "h12" });
      enqueueMock.mockClear();
      return { ...created, userId, id: created.notification!.id };
    }
    const emailsTo = (userId: string) =>
      enqueueMock.mock.calls
        .map(([email]) => email)
        .filter((email) => email.recipientUserId === userId);

    it("sends what came before nine o'clock of the reader, and leaves the rest for tomorrow", async () => {
      const { id, userId } = await createDailyReader("Asia/Tokyo");
      const cameAt = (createdAt: string) =>
        db
          .update(schema.issueNotifications)
          .set({ createdAt: new Date(createdAt), emailedAt: null, readAt: null })
          .where(eq(schema.issueNotifications.id, id));

      // Nine in the morning in Tokyo is midnight in UTC.
      await cameAt("2026-12-27T10:00:00Z");
      await emailService.runDigestTick(db, new Date("2026-12-27T23:59:00Z"));
      expect(emailsTo(userId)).toEqual([]);
      await emailService.runDigestTick(db, new Date("2026-12-28T00:15:00Z"));
      expect(emailsTo(userId)).toEqual([
        expect.objectContaining({ emailFormat: "daily", notificationIds: [id] }),
      ]);

      enqueueMock.mockClear();
      await cameAt("2026-12-28T00:05:00Z");
      await emailService.runDigestTick(db, new Date("2026-12-28T20:00:00Z"));
      expect(emailsTo(userId)).toEqual([]);
      await emailService.runDigestTick(db, new Date("2026-12-29T00:00:00Z"));
      expect(emailsTo(userId)).toHaveLength(1);
    });

    it("does not let late work wait for the morning", async () => {
      const { id, userId } = await createDailyReader("UTC");
      await emailService.deliverImmediate([id]);
      expect(emailsTo(userId)).toEqual([]);

      await db
        .update(schema.issueNotifications)
        .set({ type: "job_overdue" })
        .where(eq(schema.issueNotifications.id, id));
      await emailService.deliverImmediate([id]);
      expect(emailsTo(userId)).toEqual([expect.objectContaining({ emailFormat: "daily" })]);
    });
  });

  it("sends the other digests when one person's fails", async () => {
    // More people than are handled at once, so some come after the one that fails.
    const recipients: string[] = [];
    for (let index = 0; index < 7; index += 1) {
      const { notification, assigneeUserId } = await createAssignedNotification();
      await userNotificationPreferencesService.upsertForUser(assigneeUserId, {
        emailEnabled: true,
        emailFormat: "digest",
      });
      const age = ISSUE_NOTIFICATION_DIGEST_MIN_AGE_MS + (10 - index) * 1000;
      await db
        .update(schema.issueNotifications)
        .set({ createdAt: new Date(Date.now() - age), emailedAt: null, readAt: null })
        .where(eq(schema.issueNotifications.id, notification!.id));
      recipients.push(assigneeUserId);
    }
    const [failing, ...others] = recipients;
    enqueueMock.mockClear();
    const getForUser = userNotificationPreferencesService.getForUser.bind(
      userNotificationPreferencesService,
    );
    const preferenceSpy = vi
      .spyOn(userNotificationPreferencesService, "getForUser")
      .mockImplementation(async (userId, database) => {
        if (userId === failing) throw new Error("connection lost");
        return getForUser(userId, database);
      });
    try {
      const results = await emailService.runDigestTick();
      expect(results.recipientsFailed).toBe(1);
      const emailed = enqueueMock.mock.calls.map(([email]) => email.recipientUserId);
      expect(emailed).toEqual(expect.arrayContaining(others));
      expect(emailed).not.toContain(failing);
    } finally {
      preferenceSpy.mockRestore();
    }
  });

  it("suppresses email and skips enqueue when recipient lacks project access", async () => {
    const { notification, assigneeUserId, project } = await createAssignedNotification();
    expect(notification).toBeTruthy();
    expect(project.teamId).toBeTruthy();

    await userNotificationPreferencesService.upsertForUser(assigneeUserId, {
      emailEnabled: true,
      emailFormat: "immediate",
    });

    // Remove team membership so the assignee can no longer access the project.
    await db
      .delete(schema.teamMemberships)
      .where(
        and(
          eq(schema.teamMemberships.userId, assigneeUserId),
          eq(schema.teamMemberships.teamId, project.teamId!),
        ),
      );

    await emailService.deliverImmediate([notification!.id]);
    expect(enqueueMock).not.toHaveBeenCalled();

    const [updated] = await db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.id, notification!.id))
      .limit(1);
    expect(updated?.emailedAt).not.toBeNull();

    // Digest must not keep retrying suppressed inaccessible rows.
    const agedCreatedAt = new Date(Date.now() - ISSUE_NOTIFICATION_DIGEST_MIN_AGE_MS - 1000);
    await db
      .update(schema.issueNotifications)
      .set({ createdAt: agedCreatedAt, emailedAt: null, readAt: null })
      .where(eq(schema.issueNotifications.id, notification!.id));
    await userNotificationPreferencesService.upsertForUser(assigneeUserId, {
      emailEnabled: true,
      emailFormat: "digest",
    });

    enqueueMock.mockClear();
    await emailService.runDigestTick();
    expect(
      enqueueMock.mock.calls.some((call) => call[0]?.notificationIds?.includes(notification!.id)),
    ).toBe(false);

    const [afterDigest] = await db
      .select({ emailedAt: schema.issueNotifications.emailedAt })
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.id, notification!.id))
      .limit(1);
    expect(afterDigest?.emailedAt).not.toBeNull();
  });

  it("emails a glossary decision to a member, and not once they leave the workspace", async () => {
    const { organization, assigneeUserId } = await createAssignedNotification();
    await userNotificationPreferencesService.upsertForUser(assigneeUserId, {
      emailEnabled: true,
      emailFormat: "immediate",
    });
    const [glossary] = await db
      .insert(schema.glossaries)
      .values({ organizationId: organization.id, name: "Brand", sourceLocale: "en-US" })
      .returning();
    const createDecision = async () => {
      const [row] = await db
        .insert(schema.issueNotifications)
        .values({
          organizationId: organization.id,
          recipientUserId: assigneeUserId,
          glossaryId: glossary!.id,
          type: "glossary_proposal_rejected",
          dedupeKey: `glossary-proposal:${randomUUID()}`,
          payload: { issueTitle: "Rabais", glossaryId: glossary!.id, glossaryName: "Brand" },
        })
        .returning();
      return row!;
    };

    enqueueMock.mockClear();
    await emailService.deliverImmediate([(await createDecision()).id]);
    expect(enqueueMock).toHaveBeenCalledOnce();

    enqueueMock.mockClear();
    await db
      .delete(schema.organizationMemberships)
      .where(
        and(
          eq(schema.organizationMemberships.userId, assigneeUserId),
          eq(schema.organizationMemberships.organizationId, organization.id),
        ),
      );
    await emailService.deliverImmediate([(await createDecision()).id]);
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it("emails about AI credit and webhooks to admins only", async () => {
    const { organization, assigneeUserId } = await createAssignedNotification();
    await userNotificationPreferencesService.upsertForUser(assigneeUserId, {
      emailEnabled: true,
      emailFormat: "immediate",
    });
    const deliverAs = async (role: "admin" | "localization_manager") => {
      await db
        .update(schema.organizationMemberships)
        .set({ role })
        .where(
          and(
            eq(schema.organizationMemberships.userId, assigneeUserId),
            eq(schema.organizationMemberships.organizationId, organization.id),
          ),
        );
      const [row] = await db
        .insert(schema.issueNotifications)
        .values({
          organizationId: organization.id,
          recipientUserId: assigneeUserId,
          type: "ai_credit_low",
          dedupeKey: `ai_credit_low:${randomUUID()}`,
          payload: { issueTitle: "Acme" },
        })
        .returning();
      enqueueMock.mockClear();
      await emailService.deliverImmediate([row!.id]);
      return enqueueMock.mock.calls.length;
    };

    expect(await deliverAs("admin")).toBe(1);
    expect(await deliverAs("localization_manager")).toBe(0);
  });

  it("clears emailed_at when a notification is re-opened via dedupe upsert", async () => {
    const { notification, assigneeUserId, organization, project, actor, issue } =
      await createAssignedNotification();
    expect(notification).toBeTruthy();

    await db
      .update(schema.issueNotifications)
      .set({ emailedAt: new Date(), readAt: new Date() })
      .where(eq(schema.issueNotifications.id, notification!.id));

    await notificationService.notifyAssigned({
      organizationId: organization.id,
      projectId: project.id,
      issueId: issue.id,
      actorUserId: actor.id,
      assigneeUserId,
      issueTitle: "Email me",
    });

    const [updated] = await db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.id, notification!.id))
      .limit(1);

    expect(updated?.readAt).toBeNull();
    expect(updated?.emailedAt).toBeNull();
  });
});
