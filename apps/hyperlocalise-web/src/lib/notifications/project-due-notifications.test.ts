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

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";

import { runProjectDueSweep } from "./project-due-notifications";

const fixture = createProjectTestFixture();
const HOUR_MS = 60 * 60 * 1000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR_MS);

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

async function setup() {
  const {
    identity,
    organization,
    project,
    user: owner,
  } = await fixture.createStoredProjectFixture();

  const member = async (role: "admin" | "localization_manager" | "translator") => {
    const { user } = await fixture.createLocalWorkosIdentity(
      fixture.createWorkosIdentityForOrganization(identity.organization, role),
    );
    return user.id;
  };
  const job = async (status: "queued" | "succeeded" = "queued") => {
    const id = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values({
      id,
      organizationId: organization.id,
      projectId: project.id,
      kind: "review",
      status,
      inputPayload: {},
    });
    return id;
  };
  const update = (values: Partial<typeof schema.projects.$inferInsert>) =>
    db.update(schema.projects).set(values).where(eq(schema.projects.id, project.id));
  const notifications = () =>
    db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.organizationId, organization.id))
      .orderBy(schema.issueNotifications.createdAt);

  return { ownerId: owner.id, project, member, job, update, notifications };
}

describe("runProjectDueSweep", () => {
  it("tells the localization managers once that a project is due soon with work left", async () => {
    const { project, member, job, update, notifications } = await setup();
    const manager = await member("localization_manager");
    await member("translator");
    await job();
    await job();
    await job("succeeded");
    const dueAt = inHours(48);
    await update({ dueAt });

    await runProjectDueSweep();
    await runProjectDueSweep();

    const told = await notifications();
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({
      type: "project_due_soon",
      recipientUserId: manager,
      projectId: project.id,
      readAt: null,
      payload: {
        issueTitle: project.name,
        dueAt: dueAt.toISOString(),
        openJobCount: 2,
      },
    });
  });

  it("tells the admins when there is no localization manager", async () => {
    const { ownerId, job, update, notifications } = await setup();
    await job();
    await update({ dueAt: inHours(48) });
    await runProjectDueSweep();
    expect((await notifications()).map((row) => row.recipientUserId)).toEqual([ownerId]);
  });

  it("replaces the reminder once the project is late", async () => {
    const { job, update, notifications } = await setup();
    await job();
    await update({ dueAt: inHours(2) });
    await runProjectDueSweep();
    await runProjectDueSweep({ now: inHours(3) });

    const told = await notifications();
    expect(told.map((row) => [row.type, row.readAt === null])).toEqual([
      ["project_due_soon", false],
      ["project_overdue", true],
    ]);
  });

  it("says nothing without open jobs, for an archived project, or far from the due date", async () => {
    const { job, update, notifications } = await setup();
    await job("succeeded");
    await update({ dueAt: inHours(48) });
    await runProjectDueSweep();

    await job();
    await update({ isActive: false });
    await runProjectDueSweep();

    for (const hours of [24 * 4, -24 * 8]) {
      await update({ isActive: true, dueAt: inHours(hours) });
      await runProjectDueSweep();
    }
    expect(await notifications()).toEqual([]);
  });

  it.each([
    ["the work is done", { jobs: "succeeded" }],
    ["the due date is removed", { project: { dueAt: null } }],
    ["the project is archived", { project: { isActive: false } }],
  ] as const)("reads the reminder when %s", async (_, change) => {
    const { job, update, notifications } = await setup();
    const jobId = await job();
    await update({ dueAt: inHours(48) });
    await runProjectDueSweep();

    if ("jobs" in change) {
      await db.update(schema.jobs).set({ status: change.jobs }).where(eq(schema.jobs.id, jobId));
    } else {
      await update(change.project);
    }
    await runProjectDueSweep();
    const [told, ...others] = await notifications();
    expect(others).toEqual([]);
    expect(told!.readAt).not.toBeNull();
  });

  it("tells again after the due date moves", async () => {
    const { job, update, notifications } = await setup();
    await job();
    await update({ dueAt: inHours(24) });
    await runProjectDueSweep();
    await update({ dueAt: inHours(48) });
    await runProjectDueSweep();
    const told = await notifications();
    expect(told).toHaveLength(2);
    expect(told.filter((row) => row.readAt === null)).toHaveLength(1);
  });
});
