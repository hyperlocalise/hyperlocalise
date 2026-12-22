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

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";

import { alwaysApplyExistingSetupGuidance } from "./always-apply-existing-setup-guidance";
import { ENGINE_SETUP_DOCUMENT_TITLE } from "./setup-guideline-document";

const fixture = createAuthTestFixture();
const BEFORE = new Date("2026-12-01T00:00:00.000Z");

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

async function createOrganization() {
  await fixture.authHeadersFor(fixture.createWorkosIdentity());
  return globalThis.__testApiAuthContext?.organization.localOrganizationId ?? "";
}

async function addDocument(
  organizationId: string,
  values: Partial<typeof schema.guidelineDocuments.$inferInsert> = {},
) {
  const content = values.content ?? "Warm and direct.";
  const [row] = await db
    .insert(schema.guidelineDocuments)
    .values({
      organizationId,
      title: ENGINE_SETUP_DOCUMENT_TITLE,
      storageLocationId: "test",
      storageKey: "test",
      filename: "setup-wizard-guidance.md",
      contentType: "text/markdown",
      byteSize: Buffer.byteLength(content),
      content,
      isGlobal: true,
      status: "ready",
      updatedAt: BEFORE,
      ...values,
    })
    .returning({ id: schema.guidelineDocuments.id });
  return row!.id;
}

async function readDocument(id: string) {
  const [row] = await db
    .select()
    .from(schema.guidelineDocuments)
    .where(eq(schema.guidelineDocuments.id, id));
  return row!;
}

describe("alwaysApplyExistingSetupGuidance", () => {
  it("turns the setting on once and respects an admin who turns it off", async () => {
    const id = await addDocument(await createOrganization());
    const before = await readDocument(id);

    await alwaysApplyExistingSetupGuidance();

    const after = await readDocument(id);
    expect(after.mandatory).toBe(true);
    expect(after.revisionId).toBe(before.revisionId);

    await db
      .update(schema.guidelineDocuments)
      .set({ mandatory: false, updatedAt: new Date("2026-12-24T00:00:00.000Z") })
      .where(eq(schema.guidelineDocuments.id, id));
    await alwaysApplyExistingSetupGuidance();
    expect((await readDocument(id)).mandatory).toBe(false);
  });

  it.each([
    { name: "Chinese text that fits", content: "语".repeat(5_000), on: true },
    { name: "text over the limit", content: "a".repeat(6_001), on: false },
    { name: "emoji, which count twice", content: "😀".repeat(3_100), on: false },
    { name: "a large file in process", content: "", byteSize: 90_000, on: false },
  ])("sets it to $on for $name", async ({ on, name: _name, ...values }) => {
    const id = await addDocument(await createOrganization(), values);

    await alwaysApplyExistingSetupGuidance();

    expect((await readDocument(id)).mandatory).toBe(on);
  });

  it("counts the workspace's other always-applied guidelines", async () => {
    const full = await createOrganization();
    const blocked = await addDocument(full);
    await addDocument(full, { title: "Style guide", content: "b".repeat(5_950), mandatory: true });
    const roomy = await createOrganization();
    const allowed = await addDocument(roomy);
    await addDocument(roomy, { title: "Style guide", content: "b".repeat(500), mandatory: true });
    const searched = await addDocument(roomy, { title: "Manual", content: "c".repeat(9_000) });

    await alwaysApplyExistingSetupGuidance();

    expect((await readDocument(blocked)).mandatory).toBe(false);
    expect((await readDocument(allowed)).mandatory).toBe(true);
    expect((await readDocument(searched)).mandatory).toBe(false);
  });
});
