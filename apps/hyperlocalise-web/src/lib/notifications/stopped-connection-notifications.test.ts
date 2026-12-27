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
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";

import { runStoppedConnectionSweep } from "./stopped-connection-notifications";

const fixture = createProjectTestFixture();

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
  await fixture.createLocalWorkosIdentity(
    fixture.createWorkosIdentityForOrganization(identity.organization, "localization_manager"),
  );
  const notifications = () =>
    db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.organizationId, organization.id))
      .orderBy(schema.issueNotifications.createdAt);
  return { organizationId: organization.id, ownerId: owner.id, project, notifications };
}

describe("runStoppedConnectionSweep with webhooks", () => {
  async function webhook(
    organizationId: string,
    values: Partial<typeof schema.webhookEndpoints.$inferInsert>,
  ) {
    const [endpoint] = await db
      .insert(schema.webhookEndpoints)
      .values({
        organizationId,
        url: "https://hooks.example.com/services/secret-token",
        secret: {} as never,
        disabledAt: new Date(),
        disabledReason: "too_many_failures",
        ...values,
      })
      .returning({ id: schema.webhookEndpoints.id });
    return endpoint!.id;
  }

  it("tells the admins once, by host, until it is on again", async () => {
    const { organizationId, ownerId, notifications } = await setup();
    const id = await webhook(organizationId, {});
    await runStoppedConnectionSweep();
    await runStoppedConnectionSweep();

    const told = await notifications();
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({
      type: "webhook_stopped",
      recipientUserId: ownerId,
      webhookEndpointId: id,
      projectId: null,
      readAt: null,
      payload: { issueTitle: "hooks.example.com" },
    });
    expect(JSON.stringify(told)).not.toContain("secret-token");

    await db
      .update(schema.webhookEndpoints)
      .set({ disabledAt: null, disabledReason: null })
      .where(eq(schema.webhookEndpoints.id, id));
    await runStoppedConnectionSweep();
    expect((await notifications())[0]!.readAt).not.toBeNull();
  });

  it("says nothing about one a person switched off, or one that is on", async () => {
    const { organizationId, notifications } = await setup();
    await webhook(organizationId, { disabledReason: null });
    await webhook(organizationId, { disabledAt: null, disabledReason: null });
    await runStoppedConnectionSweep();
    expect(await notifications()).toEqual([]);
  });
});

describe("runStoppedConnectionSweep with content syncs", () => {
  async function contentSync() {
    const context = await setup();
    const { organizationId, project } = context;
    const [sync] = await db
      .insert(schema.projectContentSyncs)
      .values({
        organizationId,
        projectId: project.id,
        syncConfig: { provider: "contentful" } as never,
      })
      .returning({ id: schema.projectContentSyncs.id });
    let minutesAgo = 60;
    const run = async (values: Partial<typeof schema.projectContentSyncRuns.$inferInsert>) => {
      minutesAgo -= 1;
      const at = new Date(Date.now() - minutesAgo * 60_000);
      const [added] = await db
        .insert(schema.projectContentSyncRuns)
        .values({
          syncId: sync!.id,
          organizationId,
          projectId: project.id,
          trigger: "scheduled",
          status: "failed",
          startedAt: at,
          createdAt: at,
          ...values,
        } as typeof schema.projectContentSyncRuns.$inferInsert)
        .returning({ id: schema.projectContentSyncRuns.id });
      return added!.id;
    };
    return { ...context, syncId: sync!.id, run };
  }

  it("tells the admins once per series of failures", async () => {
    const { ownerId, project, syncId, run, notifications } = await contentSync();
    const errorCode = "content_sync_service_needs_reconnect";
    const errorMessage = "Reconnect the service.";
    const runId = await run({ errorCode, errorMessage });
    await runStoppedConnectionSweep();
    await run({ errorCode });
    await runStoppedConnectionSweep();

    const told = await notifications();
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({
      type: "content_sync_failed",
      recipientUserId: ownerId,
      projectId: project.id,
      contentSyncId: syncId,
      readAt: null,
      payload: {
        issueTitle: project.name,
        contentSyncId: syncId,
        syncProvider: "contentful",
        runId,
        errorCode,
        errorMessage,
      },
    });

    await run({ status: "succeeded", trigger: "manual" });
    await runStoppedConnectionSweep();
    const recovered = await notifications();
    expect(recovered).toHaveLength(1);
    expect(recovered[0]!.readAt).not.toBeNull();

    await run({ errorCode });
    await runStoppedConnectionSweep();
    expect(await notifications()).toHaveLength(2);
  });

  it("says nothing about a failure of a run someone started by hand", async () => {
    const { run, notifications } = await contentSync();
    await run({ trigger: "manual" });
    await runStoppedConnectionSweep();
    expect(await notifications()).toEqual([]);
  });

  it("says nothing about an archived project", async () => {
    const { project, run, notifications } = await contentSync();
    await run({});
    await db
      .update(schema.projects)
      .set({ isActive: false })
      .where(eq(schema.projects.id, project.id));
    await runStoppedConnectionSweep();
    expect(await notifications()).toEqual([]);
  });
});
