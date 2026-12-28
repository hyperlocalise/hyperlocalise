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
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { syncWorkosIdentity } from "@/api/auth/workos-sync";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";

import {
  recipientMayDecideApproval,
  runApprovalReminderSweep,
} from "./human-approval-notifications";
import {
  cancelHumanApprovalRequestsForRuns,
  createHumanApprovalRequest,
  decideAuthorizedHumanApprovalRequest,
  timeoutHumanApprovalRequest,
} from "./human-approval-requests";
import type { VisualWorkflowDefinition } from "./schema/types";
import { createVisualWorkflowRun } from "./visual-workflow-runs";
import { createVisualWorkflow, publishVisualWorkflow } from "./visual-workflows";

const fixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

function workflowDefinition(): VisualWorkflowDefinition {
  return {
    schemaVersion: 2,
    name: "Human approval persistence test",
    nodes: [
      {
        id: "trigger",
        type: "trigger.scheduled",
        config: {
          kind: "trigger.scheduled",
          schedule: { cadence: "daily", hourUtc: 9, timezone: "UTC" },
        },
      },
    ],
    edges: [],
    editor: {
      positions: {
        trigger: { x: 0, y: 0 },
      },
    },
  };
}

async function seedApprovalNodeRun() {
  const identity = fixture.createWorkosIdentityWithRole("admin");
  const { user, organization } = await syncWorkosIdentity(db, identity);

  const createdWorkflow = await createVisualWorkflow({
    organizationId: organization.id,
    authorUserId: user.id,
    name: "Human approval persistence test",
    definition: workflowDefinition(),
  });

  if (isErr(createdWorkflow)) {
    throw new Error(createdWorkflow.error.code);
  }

  const publishedWorkflow = await publishVisualWorkflow({
    organizationId: organization.id,
    visualWorkflowId: createdWorkflow.value.id,
    expectedRevision: createdWorkflow.value.revision,
  });

  if (isErr(publishedWorkflow)) {
    throw new Error(publishedWorkflow.error.code);
  }

  const run = await createVisualWorkflowRun({
    organizationId: organization.id,
    visualWorkflowId: createdWorkflow.value.id,
    triggerSource: "manual",
    idempotencyKey: `approval-test-${randomUUID()}`,
  });

  if (!run) {
    throw new Error("failed_to_create_visual_workflow_run");
  }

  const [nodeRun] = await db
    .insert(schema.visualWorkflowNodeRuns)
    .values({
      organizationId: organization.id,
      runId: run.id,
      nodeId: "approval",
      nodeType: "flow.human_approval",
      status: "running",
      startedAt: new Date(),
    })
    .returning();

  if (!nodeRun) {
    throw new Error("failed_to_create_visual_workflow_node_run");
  }

  return {
    organization,
    user,
    workflow: createdWorkflow.value,
    run,
    nodeRun,
  };
}

function requestInput(
  seeded: Awaited<ReturnType<typeof seedApprovalNodeRun>>,
  overrides: Partial<Parameters<typeof createHumanApprovalRequest>[0]> = {},
): Parameters<typeof createHumanApprovalRequest>[0] {
  return {
    organizationId: seeded.organization.id,
    runId: seeded.run.id,
    nodeRunId: seeded.nodeRun.id,
    nodeId: seeded.nodeRun.nodeId,
    reviewerType: "user",
    reviewerId: seeded.user.id,
    prompt: "Review the French release notes before publishing.",
    artifactReference: "artifact://release-notes/fr-FR",
    jobReference: "job_approval_test",
    expiresAt: new Date(Date.now() + 86_400_000),
    ...overrides,
  };
}

const HOUR_MS = 60 * 60 * 1000;

type Seeded = Awaited<ReturnType<typeof seedApprovalNodeRun>>;

async function addMember(seeded: Seeded, role: "reviewer" | "translator" = "reviewer") {
  const identity = fixture.createWorkosIdentityForOrganization(
    {
      workosOrganizationId: seeded.organization.workosOrganizationId,
      name: seeded.organization.name,
      slug: seeded.organization.slug ?? undefined,
    },
    role,
  );
  const { user } = await syncWorkosIdentity(db, identity);
  return user;
}

async function addTeam(
  seeded: Seeded,
  userIds: string[],
  options: { slug?: string; isVendor?: boolean } = {},
) {
  const [team] = await db
    .insert(schema.teams)
    .values({
      organizationId: seeded.organization.id,
      slug: options.slug ?? "reviewers",
      name: "Reviewers",
      isVendor: options.isVendor ?? false,
    })
    .returning({ id: schema.teams.id });
  await db
    .insert(schema.teamMemberships)
    .values(userIds.map((userId) => ({ teamId: team!.id, userId, role: "member" as const })));
  return team!.id;
}

async function ask(
  seeded: Seeded,
  overrides: Partial<Parameters<typeof createHumanApprovalRequest>[0]> = {},
) {
  const result = await createHumanApprovalRequest(requestInput(seeded, overrides));
  if (isErr(result)) throw new Error(result.error.code);
  return result.value;
}

async function notificationsOf(requestId: string) {
  return db
    .select()
    .from(schema.issueNotifications)
    .where(eq(schema.issueNotifications.approvalRequestId, requestId));
}

describe("approval request notifications", () => {
  it("tells the reviewer once, without the prompt, and links to where they decide", async () => {
    const seeded = await seedApprovalNodeRun();
    const request = await ask(seeded);
    await ask(seeded);

    const notifications = await notificationsOf(request.id);
    expect(notifications).toEqual([
      expect.objectContaining({
        type: "approval_requested",
        recipientUserId: seeded.user.id,
        projectId: null,
        readAt: null,
        payload: {
          issueTitle: "Human approval persistence test",
          dueAt: request.expiresAt.toISOString(),
          interactionId: request.interactionId,
        },
      }),
    ]);
    expect(JSON.stringify(notifications)).not.toContain("French release notes");
  });

  it("finds a reviewer saved by their WorkOS id", async () => {
    const seeded = await seedApprovalNodeRun();
    const request = await ask(seeded, { reviewerId: seeded.user.workosUserId });
    const notifications = await notificationsOf(request.id);
    expect(notifications.map((row) => row.recipientUserId)).toEqual([seeded.user.id]);
  });

  it("tells everyone in the reviewing team except vendors", async () => {
    const seeded = await seedApprovalNodeRun();
    const first = await addMember(seeded);
    const second = await addMember(seeded, "translator");
    const vendor = await addMember(seeded, "translator");
    await addMember(seeded);
    const teamId = await addTeam(seeded, [first.id, second.id, vendor.id]);
    await addTeam(seeded, [vendor.id], { slug: "vendor", isVendor: true });

    const request = await ask(seeded, { reviewerType: "team", reviewerId: teamId });
    const notifications = await notificationsOf(request.id);
    expect(notifications.map((row) => row.recipientUserId).toSorted()).toEqual(
      [first.id, second.id].toSorted(),
    );
  });

  it("stops asking the whole team once one of them has decided", async () => {
    const seeded = await seedApprovalNodeRun();
    const first = await addMember(seeded);
    const second = await addMember(seeded);
    const reviewerId = await addTeam(seeded, [first.id, second.id]);
    const request = await ask(seeded, { reviewerType: "team", reviewerId });
    const asked = { approvalRequestId: request.id, recipientUserId: second.id };
    expect(await recipientMayDecideApproval(asked, db)).toBe(true);
    expect(
      await recipientMayDecideApproval({ ...asked, recipientUserId: seeded.user.id }, db),
    ).toBe(false);

    await decideAuthorizedHumanApprovalRequest({
      requestId: request.id,
      organizationId: seeded.organization.id,
      userId: first.id,
      decision: "approved",
    });

    const notifications = await notificationsOf(request.id);
    expect(notifications).toHaveLength(2);
    expect(notifications.every((row) => row.readAt !== null)).toBe(true);
    expect(await recipientMayDecideApproval(asked, db)).toBe(false);
  });

  it("stops asking when the request expires or its run is cancelled", async () => {
    const expiring = await seedApprovalNodeRun();
    const expired = await ask(expiring);
    await timeoutHumanApprovalRequest({
      requestId: expired.id,
      organizationId: expiring.organization.id,
      now: expired.expiresAt,
    });
    expect((await notificationsOf(expired.id))[0]?.readAt).not.toBeNull();

    const cancelling = await seedApprovalNodeRun();
    const cancelled = await ask(cancelling);
    await cancelHumanApprovalRequestsForRuns({
      organizationId: cancelling.organization.id,
      runIds: [cancelling.run.id],
    });
    expect((await notificationsOf(cancelled.id))[0]?.readAt).not.toBeNull();
  });

  it("reminds once, when a quarter of the time is left, in place of the first notice", async () => {
    const seeded = await seedApprovalNodeRun();
    const request = await ask(seeded);
    await db
      .update(schema.issueNotifications)
      .set({ readAt: new Date(), emailedAt: new Date() })
      .where(eq(schema.issueNotifications.approvalRequestId, request.id));
    const before = (hours: number) => new Date(request.expiresAt.getTime() - hours * HOUR_MS);

    await runApprovalReminderSweep({ now: before(7) });
    expect((await notificationsOf(request.id))[0]?.type).toBe("approval_requested");

    await runApprovalReminderSweep({ now: before(5) });
    expect(await notificationsOf(request.id)).toEqual([
      expect.objectContaining({
        type: "approval_due_soon",
        readAt: null,
        emailedAt: null,
        createdAt: before(5),
      }),
    ]);

    await runApprovalReminderSweep({ now: before(4) });
    expect((await notificationsOf(request.id))[0]?.createdAt).toEqual(before(5));
  });

  it("reminds at most a day before a request with a long deadline, and never after it", async () => {
    const seeded = await seedApprovalNodeRun();
    const request = await ask(seeded, { expiresAt: new Date(Date.now() + 30 * 24 * HOUR_MS) });
    const before = (hours: number) => new Date(request.expiresAt.getTime() - hours * HOUR_MS);
    const type = async () => (await notificationsOf(request.id))[0]?.type;

    await runApprovalReminderSweep({ now: before(25) });
    expect(await type()).toBe("approval_requested");
    await runApprovalReminderSweep({ now: before(-1) });
    expect(await type()).toBe("approval_requested");
    await runApprovalReminderSweep({ now: before(23) });
    expect(await type()).toBe("approval_due_soon");
  });

  it("does not remind of a request that was decided", async () => {
    const seeded = await seedApprovalNodeRun();
    const request = await ask(seeded);
    await decideAuthorizedHumanApprovalRequest({
      requestId: request.id,
      organizationId: seeded.organization.id,
      userId: seeded.user.id,
      decision: "rejected",
    });
    await runApprovalReminderSweep({ now: new Date(request.expiresAt.getTime() - HOUR_MS) });
    expect((await notificationsOf(request.id))[0]).toMatchObject({
      type: "approval_requested",
      readAt: expect.any(Date),
    });
  });
});
