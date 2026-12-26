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

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vite-plus/test";

import { db } from "@/lib/database/client";

beforeAll(async () => {
  await db.$client.query("select 1");
});

/** The plan Postgres picks when it must read through an index, as plain text lines. */
async function indexPlan(query: string): Promise<string> {
  return db.transaction(async (tx) => {
    // The test table is tiny, so a sequential scan would win on cost; turn it off to see
    // whether an index can serve the ORDER BY at all.
    await tx.execute(sql`set local enable_seqscan = off`);
    await tx.execute(sql`set local enable_bitmapscan = off`);
    const result = await tx.execute(sql.raw(`explain ${query}`));
    return result.rows.map((row) => String(Object.values(row)[0])).join("\n");
  });
}

describe("idx_project_translation_keys_file_position", () => {
  // go-svc editor-cat-queue reads each file's keys through a lateral in this order, and
  // translationKeysQueueOrderBy and OTA snapshots use the same one. Keys in formats without an
  // order (YAML, PO, Android) all have a null position, so unless `key, id` are in the index
  // Postgres sorts every key in the file for each page.
  it("serves a file's key page in position, key, id order without sorting", async () => {
    const fileId = randomUUID();
    const plan = await indexPlan(`
      select k.id
      from project_translation_keys k
      where k.repository_source_file_id = '${fileId}'
      order by k.position, k.key, k.id
      limit 50`);

    expect(plan).toContain("idx_project_translation_keys_file_position");
    expect(plan).not.toMatch(/Sort/);
  });
});
