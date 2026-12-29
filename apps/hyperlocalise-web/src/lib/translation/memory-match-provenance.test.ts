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

import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import type { MemoryProvenanceVisibility } from "@/lib/database/schema/translation-memory";

import { loadMemoryMatchProvenance, seesMemoryProvenance } from "./memory-match-provenance";

const fixture = createProjectTestFixture();

afterEach(async () => {
  await fixture.cleanup();
});

const CHANGED = new Date("2026-12-03T09:00:00.000Z");
const lastChangedAt = CHANGED.toISOString();

/** A project with a memory, whose person has the given name. */
async function setUp(
  visibility: MemoryProvenanceVisibility = "workspace",
  name: { firstName: string | null; lastName: string | null } = {
    firstName: "Ada",
    lastName: "Lovelace",
  },
) {
  const { organization, project, user } = await fixture.createStoredProjectFixture();
  await db.update(schema.users).set(name).where(eq(schema.users.id, user.id));
  const [memory] = await db
    .insert(schema.memories)
    .values({ organizationId: organization.id, name: "TM", provenanceVisibility: visibility })
    .returning();

  async function addEntry(values: Partial<typeof schema.memoryEntries.$inferInsert> = {}) {
    const [entry] = await db
      .insert(schema.memoryEntries)
      .values({
        memoryId: memory!.id,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceText: "Pay",
        normalizedSourceText: randomUUID(),
        targetText: "Payer",
        createdByUserId: user.id,
        updatedAt: CHANGED,
        ...values,
      })
      .returning({ id: schema.memoryEntries.id });
    return entry!.id;
  }

  const accessibleProjectsWhere = vi.fn(async () => sql`false`);
  async function load(
    entryId: string,
    viewer: Partial<Parameters<typeof loadMemoryMatchProvenance>[0]["viewer"]> = {},
    organizationId = organization.id,
  ) {
    const found = await loadMemoryMatchProvenance({
      organizationId,
      projectId: project.id,
      entryIds: [entryId],
      viewer: { managesMemories: false, isVendor: false, accessibleProjectsWhere, ...viewer },
    });
    return found.get(entryId);
  }
  return { organization, project, user, addEntry, load, accessibleProjectsWhere };
}

describe("seesMemoryProvenance", () => {
  const translator = { managesMemories: false, isVendor: false };
  const manager = { managesMemories: true, isVendor: false };
  const vendor = { managesMemories: false, isVendor: true };
  it.each([
    ["everyone", vendor, true],
    ["workspace", translator, true],
    ["workspace", vendor, false],
    ["workspace", { managesMemories: true, isVendor: true }, false],
    ["managers", translator, false],
    ["managers", vendor, false],
    ["managers", manager, true],
    ["managers", { managesMemories: true, isVendor: true }, false],
  ] as const)("%s for %o: %s", (visibility, viewer, sees) => {
    expect(seesMemoryProvenance(visibility, viewer)).toBe(sees);
  });
});

describe("loadMemoryMatchProvenance", () => {
  it("names who approved an entry, before who added it", async () => {
    const { user, project, addEntry, load } = await setUp();
    const approved = await addEntry({
      reviewStatus: "approved",
      reviewedByUserId: user.id,
      metadata: { projectId: project.id },
    });
    expect(await load(approved)).toEqual({
      approvedBy: "Ada Lovelace",
      projectName: project.name,
      lastChangedAt,
    });
    expect(await load(await addEntry({ reviewStatus: "approved" }))).toEqual({
      addedBy: "Ada Lovelace",
      lastChangedAt,
    });
    const returned = await addEntry({ reviewStatus: "pending", reviewedByUserId: user.id });
    expect(await load(returned)).toEqual({ addedBy: "Ada Lovelace", lastChangedAt });
  });

  it.each(["approved_job", "file_job"])(
    "names nobody as the writer of a %s entry",
    async (from) => {
      const { addEntry, load } = await setUp();
      expect(await load(await addEntry({ provenance: from }))).toEqual({ lastChangedAt });
    },
  );

  it("names who made an imported entry in the tool it came from", async () => {
    const { addEntry, load } = await setUp();
    const imported = await addEntry({
      provenance: "import",
      metadata: { externalCreatedBy: "Grace Hopper" },
    });
    expect(await load(imported)).toEqual({ addedBy: "Grace Hopper", lastChangedAt });
  });

  it.each(["alice@example.com", "Alice <alice@example.com>"])(
    "names who imported an entry when its author is the address %s",
    async (externalCreatedBy) => {
      const { addEntry, load } = await setUp();
      const imported = await addEntry({ provenance: "import", metadata: { externalCreatedBy } });
      expect(await load(imported)).toEqual({ addedBy: "Ada Lovelace", lastChangedAt });
    },
  );

  it("gives a synced entry the time it changed in the TMS, or none", async () => {
    const { addEntry, load } = await setUp();
    const synced = await addEntry({
      provenance: "sync",
      metadata: { providerUpdatedAt: "2025-01-02T03:04:05Z" },
    });
    expect(await load(synced)).toEqual({ lastChangedAt: "2025-01-02T03:04:05.000Z" });
    expect(await load(await addEntry({ provenance: "sync" }))).toEqual({});
  });

  it("never shows an email address in place of a name", async () => {
    const { addEntry, load } = await setUp("everyone", { firstName: null, lastName: " " });
    expect(await load(await addEntry())).toEqual({ lastChangedAt });
  });

  it("keeps people and projects from a person the memory hides them from", async () => {
    const { user, project, addEntry, load } = await setUp("managers");
    const entry = await addEntry({
      reviewedByUserId: user.id,
      metadata: { projectId: project.id },
    });
    expect(await load(entry)).toEqual({ lastChangedAt });
    expect(await load(entry, { managesMemories: true })).toEqual({
      approvedBy: "Ada Lovelace",
      projectName: project.name,
      lastChangedAt,
    });
  });

  it("names another project only to people who can open it", async () => {
    const { organization, user, addEntry, load, accessibleProjectsWhere } = await setUp();
    const otherId = `project_${randomUUID()}`;
    await db.insert(schema.projects).values({
      id: otherId,
      organizationId: organization.id,
      createdByUserId: user.id,
      name: "Secret launch",
      identifier: `S${randomUUID().slice(0, 7).toUpperCase()}`,
    });
    const entry = await addEntry({ provenance: "approved_job", metadata: { projectId: otherId } });
    expect(await load(entry)).toEqual({ lastChangedAt });
    expect(accessibleProjectsWhere).toHaveBeenCalledOnce();
    expect(
      await load(entry, {
        accessibleProjectsWhere: async () => eq(schema.projects.id, otherId),
      }),
    ).toEqual({ projectName: "Secret launch", lastChangedAt });
  });

  it("says nothing about an entry of another workspace", async () => {
    const { addEntry, load } = await setUp("everyone");
    const other = await setUp();
    expect(await load(await addEntry(), {}, other.organization.id)).toBeUndefined();
  });
});
