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

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import type { WebhookEventType } from "@/lib/outbound-webhooks/webhook-event-types";

import { dispatchContentChangeEvents } from "./content-change-event-pump";

const organizationIds: string[] = [];
const userIds: string[] = [];

afterEach(async () => {
  for (const id of organizationIds.splice(0)) {
    await db
      .delete(schema.contentChangeEvents)
      .where(eq(schema.contentChangeEvents.organizationId, id));
    await db
      .delete(schema.contentProgressStates)
      .where(eq(schema.contentProgressStates.organizationId, id));
    await db.delete(schema.organizations).where(eq(schema.organizations.id, id));
  }
  for (const id of userIds.splice(0)) {
    await db.delete(schema.users).where(eq(schema.users.id, id));
  }
});

/** A native project translated into French, with one source file holding `keys` strings. */
async function seedProject(keys: number) {
  const suffix = randomUUID();
  const organizationId = randomUUID();
  const userId = randomUUID();
  const projectId = `project_${suffix.slice(0, 8)}`;
  organizationIds.push(organizationId);
  userIds.push(userId);
  await db.execute(sql`INSERT INTO users (id, workos_user_id, email)
    VALUES (${userId}, ${`user_${suffix}`}, ${`${suffix}@example.com`})`);
  await db.execute(sql`INSERT INTO organizations (id, workos_organization_id, name, slug, lifecycle_status)
    VALUES (${organizationId}, ${`org_${suffix}`}, ${`Hooks ${suffix}`}, ${`hooks-${suffix.slice(0, 12)}`}, 'active')`);
  await db.execute(sql`INSERT INTO projects (id, organization_id, created_by_user_id, name, identifier, source, source_locale, target_locales)
    VALUES (${projectId}, ${organizationId}, ${userId}, 'Project', ${`W${suffix.replaceAll("-", "").slice(0, 8).toUpperCase()}`},
      'native', 'en', '["fr"]'::jsonb)`);
  const file = await db.execute<{ id: string }>(sql`INSERT INTO repository_source_files
      (organization_id, project_id, source_path)
    VALUES (${organizationId}, ${projectId}, 'en.json') RETURNING id`);
  const fileId = file.rows[0]!.id;

  async function addKeys(count: number, offset = 0) {
    const rows = await db.execute<{ id: string }>(sql`INSERT INTO project_translation_keys
        (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
      SELECT ${organizationId}, ${projectId}, ${fileId}, 'key_' || n, 'Source ' || n, 'source ' || n
      FROM generate_series(${offset + 1}::int, ${offset + count}::int) n ORDER BY n RETURNING id`);
    return rows.rows.map((row) => row.id);
  }

  return { organizationId, projectId, fileId, addKeys, keyIds: await addKeys(keys) };
}

async function addEndpoint(organizationId: string, eventTypes: WebhookEventType[]) {
  const [endpoint] = await db
    .insert(schema.webhookEndpoints)
    .values({
      organizationId,
      url: "https://hooks.example.com/in",
      eventTypes,
      secret: { algorithm: "aes-256-gcm", keyVersion: 1, ciphertext: "x", iv: "x", authTag: "x" },
    })
    .returning();
  return endpoint!;
}

function eventsOf(organizationId: string) {
  return db
    .select()
    .from(schema.contentChangeEvents)
    .where(eq(schema.contentChangeEvents.organizationId, organizationId))
    .orderBy(asc(schema.contentChangeEvents.occurredAt));
}

async function translate(
  seed: { organizationId: string; projectId: string },
  keyIds: string[],
  status: "draft" | "approved",
) {
  await db
    .insert(schema.projectTranslations)
    .values(
      keyIds.map((translationKeyId) => ({
        organizationId: seed.organizationId,
        projectId: seed.projectId,
        translationKeyId,
        targetLocale: "fr",
        text: "Bonjour",
        status,
      })),
    )
    .onConflictDoUpdate({
      target: [
        schema.projectTranslations.translationKeyId,
        schema.projectTranslations.targetLocale,
      ],
      set: { status: sql`excluded.status`, text: sql`excluded.text` },
    });
}

describe("content_change_events triggers", () => {
  it("logs nothing while no endpoint wants content events", async () => {
    const seed = await seedProject(2);
    await addEndpoint(seed.organizationId, ["job.created"]);
    await translate(seed, seed.keyIds, "draft");
    expect(await eventsOf(seed.organizationId)).toEqual([]);
  });

  it("logs strings and translations in chunks with their ids", async () => {
    const seed = await seedProject(0);
    await addEndpoint(seed.organizationId, [
      "string.added",
      "translation.updated",
      "translation.approved",
    ]);
    const keyIds = await seed.addKeys(150);

    const added = (await eventsOf(seed.organizationId)).filter((e) => e.type === "string.added");
    expect(added.map((event) => event.entityIds.length).sort((a, b) => b - a)).toEqual([100, 50]);
    expect(new Set(added.flatMap((event) => event.entityIds))).toEqual(new Set(keyIds));
    expect(added[0]).toMatchObject({
      projectId: seed.projectId,
      branchName: "main",
      repositorySourceFileId: seed.fileId,
    });

    await translate(seed, keyIds.slice(0, 2), "draft");
    const updated = (await eventsOf(seed.organizationId)).filter(
      (event) => event.type === "translation.updated",
    );
    expect(updated).toHaveLength(1);
    expect(updated[0]).toMatchObject({ targetLocale: "fr", repositorySourceFileId: seed.fileId });
    expect([...updated[0]!.translationKeyIds].sort()).toEqual(keyIds.slice(0, 2).sort());

    await translate(seed, keyIds.slice(0, 1), "approved");
    const types = (await eventsOf(seed.organizationId)).map((event) => event.type);
    expect(types.filter((type) => type === "translation.approved")).toHaveLength(1);
    expect(types.filter((type) => type === "translation.updated")).toHaveLength(1);
  });

  it("logs deleted strings and source text changes", async () => {
    const seed = await seedProject(2);
    await addEndpoint(seed.organizationId, ["string.updated", "string.deleted"]);
    await db
      .update(schema.projectTranslationKeys)
      .set({ sourceText: "Changed" })
      .where(eq(schema.projectTranslationKeys.id, seed.keyIds[0]!));
    await db
      .update(schema.projectTranslationKeys)
      .set({ context: "only context" })
      .where(eq(schema.projectTranslationKeys.id, seed.keyIds[1]!));
    await db
      .delete(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.id, seed.keyIds[1]!));

    const events = await eventsOf(seed.organizationId);
    expect(events.map((event) => [event.type, event.entityIds])).toEqual([
      ["string.updated", [seed.keyIds[0]]],
      ["string.deleted", [seed.keyIds[1]]],
    ]);
  });

  it("logs new comments and queries with what they are about", async () => {
    const seed = await seedProject(1);
    const scope = { organizationId: seed.organizationId, projectId: seed.projectId };
    const [stringId] = seed.keyIds;
    const addQuery = (values: Partial<typeof schema.issueSheetIssues.$inferInsert> = {}) =>
      db
        .insert(schema.issueSheetIssues)
        .values({ ...scope, title: "Which tone?", ...values })
        .returning({ id: schema.issueSheetIssues.id })
        .then(([query]) => query!.id);
    const addComment = (
      values: { translationKeyId: string } | { repositorySourceFileId: string },
    ) =>
      db
        .insert(schema.projectTranslationComments)
        .values({ ...scope, ...values, targetLocale: "fr", text: "Too long" })
        .returning({ id: schema.projectTranslationComments.id })
        .then(([comment]) => comment!.id);

    await addEndpoint(seed.organizationId, ["string.added"]);
    await addQuery();
    expect(await eventsOf(seed.organizationId)).toEqual([]);

    await addEndpoint(seed.organizationId, ["comment.added", "query.added"]);
    const general = await addQuery();
    const onString = await addQuery({ translationKeyId: stringId, targetLocale: "fr" });
    const stringComment = await addComment({ translationKeyId: stringId! });
    const fileComment = await addComment({ repositorySourceFileId: seed.fileId });
    const [reply] = await db
      .insert(schema.issueSheetComments)
      .values({ ...scope, issueId: general, path: "1", body: "Friendly" })
      .returning({ id: schema.issueSheetComments.id });
    // A change of a comment or a query is not a new one.
    await db
      .update(schema.issueSheetIssues)
      .set({ status: "resolved" })
      .where(eq(schema.issueSheetIssues.id, general));

    const events = await eventsOf(seed.organizationId);
    const inFrench = {
      branchName: "main",
      repositorySourceFileId: seed.fileId,
      targetLocale: "fr",
    };
    const nowhere = { branchName: null, repositorySourceFileId: null, targetLocale: null };
    expect(events).toMatchObject([
      { type: "query.added", ...nowhere, entityIds: [general], translationKeyIds: [] },
      { type: "query.added", ...inFrench, entityIds: [onString], translationKeyIds: [stringId] },
      {
        type: "comment.added",
        ...inFrench,
        queryId: null,
        entityIds: [stringComment],
        translationKeyIds: [stringId],
      },
      { type: "comment.added", ...inFrench, entityIds: [fileComment], translationKeyIds: [] },
      {
        type: "comment.added",
        ...nowhere,
        queryId: general,
        entityIds: [reply!.id],
        translationKeyIds: [],
      },
    ]);
    expect(events).toHaveLength(5);

    const sent = await dispatchContentChangeEvents({ organizationId: seed.organizationId });
    expect(sent).toMatchObject({ dispatched: 5, webhookDeliveries: 5 });
  });

  it("logs many imported queries in chunks", async () => {
    const seed = await seedProject(0);
    await addEndpoint(seed.organizationId, ["query.added"]);
    await db.execute(sql`INSERT INTO issue_sheet_issues (organization_id, project_id, number, identifier, title)
      SELECT ${seed.organizationId}, ${seed.projectId}, n, 'Q-' || n, 'Query ' || n FROM generate_series(1, 120) n`);
    const events = await eventsOf(seed.organizationId);
    expect(events.map((event) => event.entityIds.length).sort((a, b) => b - a)).toEqual([100, 20]);
  });

  it("logs an ingested source file version", async () => {
    const seed = await seedProject(0);
    await addEndpoint(seed.organizationId, ["source_file.uploaded"]);
    const stored = await db.execute<{ id: string }>(sql`INSERT INTO stored_files
        (id, organization_id, role, source_kind, storage_provider, storage_key, storage_url,
          filename, content_type, byte_size, sha256)
      VALUES (${randomUUID()}, ${seed.organizationId}, 'source', 'repository_file', 'test', 'k',
        'https://files.example.com/k', 'en.json', 'application/json', 2, 'sha')
      RETURNING id`);
    const version = await db.execute<{ id: string }>(sql`INSERT INTO repository_source_file_versions
        (repository_source_file_id, organization_id, project_id, source_path, stored_file_id)
      VALUES (${seed.fileId}, ${seed.organizationId}, ${seed.projectId}, 'en.json', ${stored.rows[0]!.id})
      RETURNING id`);
    expect(await eventsOf(seed.organizationId)).toEqual([]);

    await db.execute(sql`UPDATE repository_source_file_versions SET ingest_state = 'ingested'
      WHERE id = ${version.rows[0]!.id}`);
    const events = await eventsOf(seed.organizationId);
    expect(events.map((event) => [event.type, event.sourceFileVersionId])).toEqual([
      ["source_file.uploaded", version.rows[0]!.id],
    ]);
  });

  it("logs nothing when a published version is re-ingested or its re-ingest is rolled back", async () => {
    const seed = await seedProject(0);
    await addEndpoint(seed.organizationId, ["source_file.uploaded"]);
    const stored = await db.execute<{ id: string }>(sql`INSERT INTO stored_files
        (id, organization_id, role, source_kind, storage_provider, storage_key, storage_url,
          filename, content_type, byte_size, sha256)
      VALUES (${randomUUID()}, ${seed.organizationId}, 'source', 'repository_file', 'test', 'k',
        'https://files.example.com/k', 'en.json', 'application/json', 2, 'sha')
      RETURNING id`);
    const version = await db.execute<{ id: string }>(sql`INSERT INTO repository_source_file_versions
        (repository_source_file_id, organization_id, project_id, source_path, stored_file_id,
          ingest_state, ingested_at)
      VALUES (${seed.fileId}, ${seed.organizationId}, ${seed.projectId}, 'en.json', ${stored.rows[0]!.id},
        'ingested', now())
      RETURNING id`);
    const versionId = version.rows[0]!.id;

    // A re-ingest that runs to the end.
    await db.execute(sql`UPDATE repository_source_file_versions
      SET ingest_state = 'pending', ingested_at = NULL, reingest_requested_at = now()
      WHERE id = ${versionId}`);
    await db.execute(sql`UPDATE repository_source_file_versions
      SET ingest_state = 'ingested', ingested_at = now() WHERE id = ${versionId}`);

    // A re-ingest whose enqueue fails, so the row goes back to how it was.
    await db.execute(sql`UPDATE repository_source_file_versions
      SET ingest_state = 'pending', ingested_at = NULL, reingest_requested_at = now()
      WHERE id = ${versionId}`);
    await db.execute(sql`UPDATE repository_source_file_versions
      SET ingest_state = 'ingested', ingested_at = now(), reingest_requested_at = NULL
      WHERE id = ${versionId}`);

    expect(await eventsOf(seed.organizationId)).toEqual([]);
  });
});

describe("dispatchContentChangeEvents", () => {
  it("delivers content events only to endpoints that list them", async () => {
    const seed = await seedProject(0);
    const listed = await addEndpoint(seed.organizationId, ["string.added"]);
    const everyJob = await addEndpoint(seed.organizationId, []);
    const keyIds = await seed.addKeys(1);

    const result = await dispatchContentChangeEvents({ organizationId: seed.organizationId });
    expect(result).toMatchObject({ dispatched: 1, webhookDeliveries: 1 });

    const deliveries = await db
      .select()
      .from(schema.webhookDeliveries)
      .where(inArray(schema.webhookDeliveries.endpointId, [listed.id, everyJob.id]));
    expect(deliveries.map((delivery) => delivery.endpointId)).toEqual([listed.id]);
    expect(deliveries[0]!.payload).toMatchObject({
      type: "string.added",
      data: {
        project: { id: seed.projectId, branch: "main" },
        file: { id: seed.fileId },
        strings: [{ id: keyIds[0] }],
      },
    });
  });

  it("sends file and project progress once each time a locale reaches 100%", async () => {
    const seed = await seedProject(2);
    const endpoint = await addEndpoint(seed.organizationId, [
      "file.translated",
      "file.approved",
      "project.translated",
      "project.approved",
    ]);

    // Progress events are written during one tick and sent with the next.
    async function tick() {
      await dispatchContentChangeEvents({ organizationId: seed.organizationId });
      await dispatchContentChangeEvents({ organizationId: seed.organizationId });
    }
    async function sent() {
      const rows = await db
        .select({
          type: schema.webhookDeliveries.eventType,
          payload: schema.webhookDeliveries.payload,
        })
        .from(schema.webhookDeliveries)
        .where(eq(schema.webhookDeliveries.endpointId, endpoint.id));
      return rows.map((row) => row.type).sort();
    }

    await translate(seed, seed.keyIds.slice(0, 1), "draft");
    await tick();
    expect(await sent()).toEqual([]);

    await translate(seed, seed.keyIds.slice(1), "draft");
    await tick();
    expect(await sent()).toEqual(["file.translated", "project.translated"]);

    const [fileEvent] = await db
      .select({ payload: schema.webhookDeliveries.payload })
      .from(schema.webhookDeliveries)
      .where(
        and(
          eq(schema.webhookDeliveries.endpointId, endpoint.id),
          eq(schema.webhookDeliveries.eventType, "file.translated"),
        ),
      );
    expect(fileEvent!.payload).toMatchObject({
      data: { project: { id: seed.projectId }, file: { id: seed.fileId }, locale: "fr" },
    });

    // Still 100%: nothing new.
    await translate(seed, seed.keyIds.slice(0, 1), "draft");
    await tick();
    expect(await sent()).toEqual(["file.translated", "project.translated"]);

    await translate(seed, seed.keyIds, "approved");
    await tick();
    expect(await sent()).toEqual([
      "file.approved",
      "file.translated",
      "project.approved",
      "project.translated",
    ]);

    // A new string drops the file below 100%; translating it reaches 100% again.
    const [added] = await seed.addKeys(1, 10);
    await tick();
    await translate(seed, [added!], "draft");
    await tick();
    expect((await sent()).filter((type) => type === "file.translated")).toHaveLength(2);
  });

  it("sends progress again when a string is added and finished between two ticks", async () => {
    const seed = await seedProject(1);
    const endpoint = await addEndpoint(seed.organizationId, ["file.translated", "file.approved"]);
    async function tick() {
      await dispatchContentChangeEvents({ organizationId: seed.organizationId });
      await dispatchContentChangeEvents({ organizationId: seed.organizationId });
      const rows = await db
        .select({ type: schema.webhookDeliveries.eventType })
        .from(schema.webhookDeliveries)
        .where(eq(schema.webhookDeliveries.endpointId, endpoint.id));
      return rows.map((row) => row.type).sort();
    }

    await translate(seed, seed.keyIds, "approved");
    const first = ["file.approved", "file.translated"];
    expect(await tick()).toEqual(first);

    const added = await seed.addKeys(1, 10);
    await translate(seed, added, "approved");
    const second = ["file.approved", "file.approved", "file.translated", "file.translated"];
    expect(await tick()).toEqual(second);
    expect(await tick()).toEqual(second);

    // A changed translation is approved again: always translated, but newly approved.
    await translate(seed, added, "draft");
    await translate(seed, added, "approved");
    const third = ["file.approved", ...second];
    expect(await tick()).toEqual(third);

    // A new string that is hidden at once never held the file back.
    const [hidden] = await seed.addKeys(1, 20);
    await db
      .update(schema.projectTranslationKeys)
      .set({ isHidden: true })
      .where(eq(schema.projectTranslationKeys.id, hidden!));
    expect(await tick()).toEqual(third);
  });

  it("sends progress again after a translation is deleted and added back", async () => {
    const seed = await seedProject(1);
    const endpoint = await addEndpoint(seed.organizationId, ["file.translated"]);
    async function tick() {
      await dispatchContentChangeEvents({ organizationId: seed.organizationId });
      await dispatchContentChangeEvents({ organizationId: seed.organizationId });
    }
    async function sentCount() {
      const rows = await db
        .select({ id: schema.webhookDeliveries.id })
        .from(schema.webhookDeliveries)
        .where(eq(schema.webhookDeliveries.endpointId, endpoint.id));
      return rows.length;
    }

    await translate(seed, seed.keyIds, "draft");
    await tick();
    expect(await sentCount()).toBe(1);

    await db
      .delete(schema.projectTranslations)
      .where(eq(schema.projectTranslations.translationKeyId, seed.keyIds[0]!));
    const deleted = (await eventsOf(seed.organizationId)).filter(
      (event) => event.type === "translation.deleted",
    );
    expect(deleted.map((event) => event.translationKeyIds)).toEqual([[seed.keyIds[0]]]);
    await tick();

    await translate(seed, seed.keyIds, "draft");
    await tick();
    expect(await sentCount()).toBe(2);
  });

  it("checks the progress scopes past a tick's cap on the next tick", async () => {
    const seed = await seedProject(0);
    await addEndpoint(seed.organizationId, ["file.translated"]);
    const keyIds = await seed.addKeys(1);
    // A second file, so the events name two files: four scopes in all with their project.
    const other = await db.execute<{ id: string }>(sql`INSERT INTO repository_source_files
        (organization_id, project_id, source_path)
      VALUES (${seed.organizationId}, ${seed.projectId}, 'other.json') RETURNING id`);
    await db.execute(sql`INSERT INTO project_translation_keys
        (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
      VALUES (${seed.organizationId}, ${seed.projectId}, ${other.rows[0]!.id}, 'other', 'Other', 'other')`);
    expect(keyIds).toHaveLength(1);

    const checked: string[] = [];
    const checkProgress = async (scope: { fileId: string | null }) => {
      checked.push(scope.fileId ?? "project");
      return [];
    };
    await dispatchContentChangeEvents({
      organizationId: seed.organizationId,
      checkProgress,
      maxProgressChecks: 2,
    });
    expect(checked).toHaveLength(2);

    const pending = (await eventsOf(seed.organizationId)).filter(
      (event) => event.progressCheckedAt === null,
    );
    expect(pending).toHaveLength(1);

    await dispatchContentChangeEvents({
      organizationId: seed.organizationId,
      checkProgress,
      maxProgressChecks: 2,
    });
    expect(checked).toEqual([seed.fileId, "project", other.rows[0]!.id, "project"]);
    expect(
      (await eventsOf(seed.organizationId)).every((event) => event.progressCheckedAt !== null),
    ).toBe(true);
  });
});
