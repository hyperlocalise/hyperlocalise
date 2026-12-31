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
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { db, schema } from "@/lib/database/client";
import { insertJobs } from "@/lib/job-change-events/job-writes";
import { updateNativeJob, type UpdateNativeJobInput } from "./update-native-job";

const organizations: string[] = [];
afterEach(async () => {
  for (const id of organizations.splice(0)) {
    await db.delete(schema.organizations).where(eq(schema.organizations.id, id));
  }
});

async function fixture(task?: "translate" | "edit" | "proofread") {
  const organizationId = randomUUID();
  organizations.push(organizationId);
  await db.insert(schema.organizations).values({
    id: organizationId,
    workosOrganizationId: `org_${organizationId}`,
    slug: organizationId,
    name: "Update job test",
  });
  const projectId = `project_${randomUUID()}`;
  await db.insert(schema.projects).values({ id: projectId, organizationId, name: "Test" });
  const jobId = `job_${randomUUID()}`;
  await insertJobs(db, {
    values: {
      id: jobId,
      organizationId,
      projectId,
      kind: task === "proofread" || task === "edit" ? "proofread" : "translation",
      status: task ? "waiting_for_review" : "running",
      inputPayload: {
        metadata: {
          title: "Same",
          description: "Existing",
          ...(task ? { workflowTaskStep: task } : {}),
        },
      },
      outcomePayload: { a: 1, b: 2 },
      lastError: "existing",
      dueAt: new Date("2026-12-01T00:00:00Z"),
    },
  });
  return {
    organizationId,
    jobId,
    update: (body: UpdateNativeJobInput) =>
      updateNativeJob({
        organizationId,
        jobId,
        body,
        accessWhere: eq(schema.jobs.organizationId, organizationId),
      }),
  };
}

describe("versioned native job updates", () => {
  it("returns only actual changes, with JSON key order and normalized descriptions ignored", async () => {
    const { update } = await fixture();
    const result = await update({
      expectedVersion: 1,
      title: "Same",
      description: " Existing ",
      dueAt: "2026-12-01T01:00:00+01:00",
      outputs: { b: 2, a: 1 },
      errors: "existing",
      auditNote: "Checked",
    });
    expect(result).toMatchObject({ ok: true, value: { version: 2, changedFields: [] } });
    expect(
      await update({
        expectedVersion: 2,
        title: "New",
        description: null,
        outputs: null,
        errors: null,
        dueAt: null,
      }),
    ).toMatchObject({
      ok: true,
      value: { version: 3, changedFields: ["title", "description", "dueAt", "outputs", "errors"] },
    });
  });

  it("allows exactly one concurrent update from a shared version", async () => {
    const { update } = await fixture();
    const results = await Promise.all([
      update({ expectedVersion: 1, title: "A" }),
      update({ expectedVersion: 1, title: "B" }),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ok)).toMatchObject({
      ok: false,
      error: { code: "version_conflict" },
    });
  });

  it.each(["translate", "edit", "proofread"] as const)(
    "refuses %s task lifecycle bypass without changing status, version or audit history",
    async (task) => {
      const { update, jobId } = await fixture(task);
      expect(
        await update({ expectedVersion: 1, transition: "succeeded", auditNote: "Bypass QA" }),
      ).toMatchObject({ ok: false, error: { code: "task_lifecycle_required" } });
      const [stored] = await db
        .select({ version: schema.jobs.version, status: schema.jobs.status })
        .from(schema.jobs)
        .where(eq(schema.jobs.id, jobId));
      expect(stored).toEqual({ version: 1, status: "waiting_for_review" });
      expect(
        await db.select().from(schema.jobAuditNotes).where(eq(schema.jobAuditNotes.jobId, jobId)),
      ).toEqual([]);
    },
  );

  it("leaves cancelling, failing an AI job and ending a sample check to their own actions", async () => {
    const refused = { ok: false, error: { code: "task_lifecycle_required" } };
    const { update, jobId } = await fixture();
    expect(await update({ transition: "cancelled" })).toMatchObject(refused);
    await db.update(schema.jobs).set({ assigneeType: "agent" }).where(eq(schema.jobs.id, jobId));
    expect(await update({ transition: "failed" })).toMatchObject(refused);
    await db
      .update(schema.jobs)
      .set({ kind: "review", status: "waiting_for_review", assigneeType: "user" })
      .where(eq(schema.jobs.id, jobId));
    expect(await update({ transition: "succeeded" })).toMatchObject(refused);
  });

  it("still allows metadata updates on a human task", async () => {
    const { update } = await fixture("proofread");
    expect(await update({ expectedVersion: 1, title: "Updated review title" })).toMatchObject({
      ok: true,
      value: { status: "waiting_for_review", version: 2, changedFields: ["title"] },
    });
  });

  it("applies a non-task transition and rejects stale state", async () => {
    const { update } = await fixture();
    expect(
      await update({ expectedVersion: 1, expectedStatus: "running", transition: "succeeded" }),
    ).toMatchObject({
      ok: true,
      value: { version: 2, status: "succeeded", changedFields: ["status"] },
    });
    expect(
      await update({ expectedVersion: 2, expectedStatus: "running", title: "Stale" }),
    ).toMatchObject({ ok: false, error: { code: "status_conflict" } });
  });
});
