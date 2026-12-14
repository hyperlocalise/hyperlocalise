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
import { sql } from "drizzle-orm";

import type { DatabaseClient } from "@/lib/database/client";

/** A visual-context image in object storage that no screenshot points at any more. */
export type BranchScreenshotObject = { location: string; key: string };

type ScreenshotBranch = { id: string; name: string; isDefault: boolean };

/** The branch_id screenshots on the branch carry: null for the default branch. */
function screenshotBranchId(branch: ScreenshotBranch): string | null {
  return branch.isDefault ? null : branch.id;
}

/**
 * Runs inside a merge, after the target has the merged strings. Bindings to the source branch's
 * strings move to the same strings on the target, and the source branch's screenshots move to the
 * target. A target screenshot with the same name is replaced the way an image replacement does it:
 * the target row keeps its id and bindings and takes the branch's image, the branch's bindings win
 * for the strings both bind, and the target's other bindings are flagged missing from the new
 * image. Keep in step with `moveBranchScreenshots` in internal/nativeproject/screenshots.go.
 */
export async function moveBranchScreenshots(
  tx: DatabaseClient,
  input: { projectId: string; source: ScreenshotBranch; target: ScreenshotBranch },
): Promise<BranchScreenshotObject[]> {
  await moveBranchBindings(tx, {
    projectId: input.projectId,
    fromBranchName: input.source.name,
    toBranchName: input.target.name,
  });
  const targetBranchId = screenshotBranchId(input.target);
  const pairs = await tx.execute<{ branchShotId: string; targetShotId: string }>(sql`
    select distinct on (coalesce(t.name, t.filename))
      s.id::text as "branchShotId", t.id::text as "targetShotId"
    from project_visual_context_screenshots s
    join project_visual_context_screenshots t
      on t.project_id = s.project_id and t.status = 'ready'
      and t.branch_id is not distinct from ${targetBranchId}::uuid
      and coalesce(t.name, t.filename) = coalesce(s.name, s.filename)
    where s.project_id = ${input.projectId} and s.branch_id = ${input.source.id}::uuid
      and s.status = 'ready'
    order by coalesce(t.name, t.filename), s.updated_at desc, s.id, t.updated_at desc, t.id
  `);
  const removed: BranchScreenshotObject[] = [];
  for (const pair of pairs.rows) {
    removed.push(await replaceScreenshotFromBranch(tx, pair));
  }
  await tx.execute(sql`
    update project_visual_context_screenshots
    set branch_id = ${targetBranchId}::uuid, updated_at = now()
    where project_id = ${input.projectId} and branch_id = ${input.source.id}::uuid
  `);
  return removed;
}

/**
 * Points bindings at the target's string with the same key in the same file. A screenshot already
 * bound to that target string keeps its own binding. A binding whose string the target lacks
 * stays where it is.
 */
async function moveBranchBindings(
  tx: DatabaseClient,
  input: { projectId: string; fromBranchName: string; toBranchName: string },
) {
  const moved = sql`
    select b.id, b.screenshot_id, tk.id as to_key
    from project_visual_context_bindings b
    join project_translation_keys sk on sk.id = b.translation_key_id
    left join repository_source_files sf on sf.id = sk.repository_source_file_id
    join project_translation_keys tk on tk.project_id = sk.project_id
      and tk.branch_name = ${input.toBranchName} and tk.key = sk.key
    left join repository_source_files tf on tf.id = tk.repository_source_file_id
    where b.project_id = ${input.projectId} and sk.project_id = ${input.projectId}
      and sk.branch_name = ${input.fromBranchName}
      and sf.source_path is not distinct from tf.source_path
  `;
  await tx.execute(sql`
    delete from project_visual_context_bindings d
    using (${moved}) m
    where d.id = m.id and exists (
      select 1 from project_visual_context_bindings e
      where e.screenshot_id = m.screenshot_id and e.translation_key_id = m.to_key
    )
  `);
  await tx.execute(sql`
    update project_visual_context_bindings b
    set translation_key_id = m.to_key, updated_at = now()
    from (${moved}) m
    where b.id = m.id
  `);
}

async function replaceScreenshotFromBranch(
  tx: DatabaseClient,
  pair: { branchShotId: string; targetShotId: string },
): Promise<BranchScreenshotObject> {
  // The branch's markers fit the new image; the target's own marker for the same string does not.
  await tx.execute(sql`
    delete from project_visual_context_bindings t
    using project_visual_context_bindings s
    where t.screenshot_id = ${pair.targetShotId}::uuid and s.screenshot_id = ${pair.branchShotId}::uuid
      and s.translation_key_id = t.translation_key_id
  `);
  // What is left was placed on the old image: keep it, flagged, as an image replacement does.
  await tx.execute(sql`
    update project_visual_context_bindings
    set missing_from_image = true, updated_at = now()
    where screenshot_id = ${pair.targetShotId}::uuid
  `);
  await tx.execute(sql`
    update project_visual_context_bindings
    set screenshot_id = ${pair.targetShotId}::uuid, updated_at = now()
    where screenshot_id = ${pair.branchShotId}::uuid
  `);
  const old = await tx.execute<{ location: string; key: string; storedFileId: string | null }>(sql`
    select object_location as location, object_key as key, stored_file_id as "storedFileId"
    from project_visual_context_screenshots where id = ${pair.targetShotId}::uuid
  `);
  // The branch row goes first: its object key is unique and the target takes it over.
  const image = await tx.execute<{
    storedFileId: string | null;
    location: string;
    key: string;
    filename: string;
    contentType: string;
    width: number | null;
    height: number | null;
  }>(sql`
    delete from project_visual_context_screenshots where id = ${pair.branchShotId}::uuid
    returning stored_file_id as "storedFileId", object_location as location, object_key as key,
      filename, content_type as "contentType", width, height
  `);
  const [previous] = old.rows;
  const [next] = image.rows;
  if (!previous || !next) {
    throw new Error("branch screenshot replacement lost a row");
  }
  await tx.execute(sql`
    update project_visual_context_screenshots
    set stored_file_id = ${next.storedFileId}, object_location = ${next.location},
      object_key = ${next.key}, filename = ${next.filename}, content_type = ${next.contentType},
      width = ${next.width}, height = ${next.height}, updated_at = now()
    where id = ${pair.targetShotId}::uuid
  `);
  if (previous.storedFileId) {
    await tx.execute(sql`delete from stored_files where id = ${previous.storedFileId}`);
  }
  return { location: previous.location, key: previous.key };
}

/** Removes a deleted branch's own screenshots and their stored files. */
export async function deleteBranchScreenshots(
  tx: DatabaseClient,
  branchId: string,
): Promise<BranchScreenshotObject[]> {
  const deleted = await tx.execute<{
    location: string;
    key: string;
    storedFileId: string | null;
  }>(sql`
    delete from project_visual_context_screenshots
    where branch_id = ${branchId}::uuid
    returning object_location as location, object_key as key, stored_file_id as "storedFileId"
  `);
  const storedFileIds = deleted.rows.flatMap((row) => (row.storedFileId ? [row.storedFileId] : []));
  for (const storedFileId of storedFileIds) {
    await tx.execute(sql`delete from stored_files where id = ${storedFileId}`);
  }
  return deleted.rows.map((row) => ({ location: row.location, key: row.key }));
}
