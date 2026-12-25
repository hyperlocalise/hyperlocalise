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

import { runFailedRunSweep } from "./run-failure-notifications";

const fixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

type Role = "admin" | "localization_manager" | "translator";
type WorkflowRun = Partial<typeof schema.visualWorkflowRuns.$inferInsert>;

async function setup() {
  const { identity, organization, user: owner } = await fixture.createStoredProjectFixture();
  const organizationId = organization.id;

  async function member(role: Role) {
    const { user } = await fixture.createLocalWorkosIdentity(
      fixture.createWorkosIdentityForOrganization(identity.organization, role),
    );
    return user.id;
  }

  /** A published workflow, with a function that adds runs to it, each newer than the one before. */
  async function workflow(authorUserId: string | null) {
    const [created] = await db
      .insert(schema.visualWorkflows)
      .values({ organizationId, authorUserId, name: "Nightly sync", status: "active" })
      .returning({ id: schema.visualWorkflows.id });
    let minutesAgo = 60;
    const run = async (values: WorkflowRun) => {
      minutesAgo -= 1;
      const [added] = await db
        .insert(schema.visualWorkflowRuns)
        .values({
          organizationId,
          visualWorkflowId: created!.id,
          triggerSource: "scheduled",
          createdAt: new Date(Date.now() - minutesAgo * 60_000),
          ...values,
        })
        .returning({ id: schema.visualWorkflowRuns.id });
      return added!.id;
    };
    return { id: created!.id, run };
  }

  const notifications = () =>
    db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.organizationId, organizationId))
      .orderBy(schema.issueNotifications.createdAt);

  return { organizationId, ownerId: owner.id, member, workflow, notifications };
}

describe("runFailedRunSweep", () => {
  it("tells the maker once, until a run works again", async () => {
    const { member, workflow, notifications } = await setup();
    const maker = await member("localization_manager");
    const { id, run } = await workflow(maker);
    const runId = await run({ status: "failed", error: { code: "x", message: "Token expired" } });

    await runFailedRunSweep();
    await run({ status: "needs_attention" });
    await runFailedRunSweep();

    const told = await notifications();
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({
      type: "run_failed",
      recipientUserId: maker,
      visualWorkflowId: id,
      projectId: null,
      readAt: null,
      payload: {
        issueTitle: "Nightly sync",
        visualWorkflowId: id,
        runId,
        errorMessage: "Token expired",
      },
    });

    await run({ status: "succeeded" });
    await runFailedRunSweep();
    const [recovered, ...others] = await notifications();
    expect(others).toEqual([]);
    expect(recovered!.readAt).not.toBeNull();

    const next = await run({ status: "failed" });
    await runFailedRunSweep();
    const after = await notifications();
    expect(after).toHaveLength(2);
    expect(after.find(({ readAt }) => !readAt)?.payload.runId).toBe(next);
  });

  it("tells each maker of each workflow, and only of those they were not told of", async () => {
    const { member, workflow, notifications } = await setup();
    const [first, second] = [await member("admin"), await member("localization_manager")];
    const known = await workflow(first);
    await known.run({ status: "failed" });
    await runFailedRunSweep();

    const others = [await workflow(first), await workflow(second)];
    await known.run({ status: "failed" });
    for (const { run } of others) await run({ status: "failed" });
    await runFailedRunSweep();
    const told = await notifications();
    expect(told).toHaveLength(3);
    expect(told.map((row) => [row.visualWorkflowId, row.recipientUserId])).toEqual(
      expect.arrayContaining([
        [known.id, first],
        [others[0]!.id, first],
        [others[1]!.id, second],
      ]),
    );
  });

  it("tells of an error with an emoji where it is cut", async () => {
    const { member, workflow, notifications } = await setup();
    const { run } = await workflow(await member("admin"));
    const start = "x".repeat(299);
    await run({ status: "failed", error: { code: "x", message: `${start}\u{1F600} and more` } });

    await runFailedRunSweep();
    expect((await notifications()).map(({ payload }) => payload.errorMessage)).toEqual([start]);
  });

  it("does not notify of a manual run, a test run or a run inside another workflow", async () => {
    const { member, workflow, notifications } = await setup();
    const { run } = await workflow(await member("admin"));
    const parentRunId = await run({ status: "running" });
    await run({ status: "failed", triggerSource: "manual" });
    await run({ status: "failed", mode: "mock" });
    await run({ status: "failed", parentRunId });

    await runFailedRunSweep();
    expect(await notifications()).toEqual([]);
  });

  it("does not take a test run for a run that works again", async () => {
    const { member, workflow, notifications } = await setup();
    const { run } = await workflow(await member("admin"));
    await run({ status: "failed" });
    await run({ status: "succeeded", mode: "mock" });

    await runFailedRunSweep();
    expect(await notifications()).toHaveLength(1);
  });

  it("tells the admins when the maker may no longer open workflows", async () => {
    const { ownerId, member, workflow, notifications } = await setup();
    await db
      .update(schema.organizationMemberships)
      .set({ role: "admin" })
      .where(eq(schema.organizationMemberships.userId, ownerId));
    const { run } = await workflow(await member("translator"));
    await member("localization_manager");
    await run({ status: "failed" });

    await runFailedRunSweep();
    expect((await notifications()).map((row) => row.recipientUserId)).toEqual([ownerId]);
  });

  it("tells the maker of an automation", async () => {
    const { organizationId, member, notifications } = await setup();
    const maker = await member("admin");
    const [automation] = await db
      .insert(schema.workspaceAutomations)
      .values({ organizationId, authorUserId: maker, name: "Triage", instructions: "Triage" })
      .returning({ id: schema.workspaceAutomations.id });
    const [run] = await db
      .insert(schema.workspaceAutomationRuns)
      .values({
        organizationId,
        automationId: automation!.id,
        triggerSource: "github",
        status: "failed",
        idempotencyKey: randomUUID(),
      })
      .returning({ id: schema.workspaceAutomationRuns.id });

    await runFailedRunSweep();
    expect(await notifications()).toMatchObject([
      {
        recipientUserId: maker,
        automationId: automation!.id,
        payload: { issueTitle: "Triage", runId: run!.id },
      },
    ]);
  });
});
