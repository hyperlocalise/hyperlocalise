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
import path from "node:path";

import { and, eq, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { normalizeSourcePath } from "@/lib/file-storage/records";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { inferSupportedSourceUploadFormat } from "@/lib/translation/file-formats";

export type MoveRepositorySourceFileError =
  | { code: "source_file_not_found" }
  | { code: "unsupported_file" }
  | { code: "source_path_format_mismatch" }
  | { code: "source_path_taken" }
  | { code: "source_file_connector_synced" };

const UNIQUE_VIOLATION = "23505";

function isUniqueViolation(error: unknown): boolean {
  for (let current = error; typeof current === "object" && current !== null;) {
    if ("code" in current && current.code === UNIQUE_VIOLATION) return true;
    current = "cause" in current ? current.cause : undefined;
  }
  return false;
}

class SourcePathTakenError extends Error {}

/**
 * Content syncs map an item in the connected app to a path in the project, rebuild that path on
 * every import and read translations back from it on every push. A file they map cannot move:
 * the next import would start an empty file at the old path and pushes would read that one. The
 * public API's sourceFileConnectorSynced checks the same tables.
 */
function connectorSyncedPath(input: { organizationId: string; projectId: string; path: string }) {
  const { organizationId, projectId, path: sourcePath } = input;
  const mapped = (table: string) =>
    sql`select 1 from ${sql.identifier(table)} m
      where m.organization_id = ${organizationId} and m.project_id = ${projectId}
        and m.source_path = ${sourcePath}`;
  return sql<boolean>`select exists (
    ${sql.join(
      [
        "google_drive_file_sync_states",
        "mailchimp_content_sync_states",
        "hubspot_content_sync_states",
        "braze_template_sync_states",
        "braze_campaign_sync_states",
        "intercom_article_sync_states",
        "iterable_template_sync_states",
        "loops_email_sync_states",
        "sanity_document_sync_states",
        "project_content_sync_entries",
      ].map(mapped),
      sql` union all `,
    )}
    union all
    select 1 from storyblok_story_sync_states m
      join workspace_automations a on a.id = m.automation_id
      where m.organization_id = ${organizationId} and a.project_id = ${projectId}
        and m.source_path = ${sourcePath}
    union all
    select 1 from zendesk_item_sync_states m
      join workspace_automations a on a.id = m.automation_id
      where m.organization_id = ${organizationId} and a.project_id = ${projectId}
        and m.source_path = ${sourcePath}
    union all
    select 1 from notion_page_sync_states m
      join workspace_automations a on a.id = m.automation_id
      where m.organization_id = ${organizationId} and a.project_id = ${projectId}
        and m.source_path = ${sourcePath}
    union all
    select 1 from webflow_item_sync_states m
      join workspace_automations a on a.id = m.automation_id
      where m.organization_id = ${organizationId} and a.project_id = ${projectId}
        and 'webflow/' || m.site_id || '/' || m.collection_id || '/' || m.slug || '.json' = ${sourcePath}
  ) as synced`;
}

/**
 * Renames or moves a native project file on its branch. The file keeps its id, versions,
 * strings, translations, comments, jobs and image or video variants; only the path they are found
 * at changes, so later uploads at the new path are new versions of the same file. A file a content
 * sync keeps in step with a connected app is refused. The public API's moveSourceFile does the
 * same.
 */
export async function moveRepositorySourceFile(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  newSourcePath: string;
  /** The file's branch; the default branch when left out. */
  branchName?: string | null;
}): Promise<
  Result<{ repositorySourceFileId: string; sourcePath: string }, MoveRepositorySourceFileError>
> {
  const from = normalizeSourcePath(input.sourcePath);
  const to = normalizeSourcePath(input.newSourcePath.trim());
  const branchName = resolvedProjectBranchName(input.branchName);
  const format = inferSupportedSourceUploadFormat(to);
  if (!format) {
    return err({ code: "unsupported_file" });
  }

  try {
    return await db.transaction(async (tx) => {
      const [file] = await tx
        .select({ id: schema.repositorySourceFiles.id })
        .from(schema.repositorySourceFiles)
        .where(
          and(
            eq(schema.repositorySourceFiles.organizationId, input.organizationId),
            eq(schema.repositorySourceFiles.projectId, input.projectId),
            eq(schema.repositorySourceFiles.sourcePath, from),
            eq(schema.repositorySourceFiles.branchName, branchName),
          ),
        )
        .for("update");
      if (!file) {
        return err({ code: "source_file_not_found" as const });
      }
      if (from === to) {
        return ok({ repositorySourceFileId: file.id, sourcePath: to });
      }
      if (inferSupportedSourceUploadFormat(from) !== format) {
        return err({ code: "source_path_format_mismatch" as const });
      }
      const synced = await tx.execute<{ synced: boolean }>(
        connectorSyncedPath({
          organizationId: input.organizationId,
          projectId: input.projectId,
          path: from,
        }),
      );
      if (synced.rows[0]?.synced) {
        return err({ code: "source_file_connector_synced" as const });
      }

      try {
        await tx
          .update(schema.repositorySourceFiles)
          .set({ sourcePath: to })
          .where(eq(schema.repositorySourceFiles.id, file.id));
        await tx
          .update(schema.repositorySourceFileVersions)
          .set({ sourcePath: to })
          .where(eq(schema.repositorySourceFileVersions.repositorySourceFileId, file.id));
        await tx
          .update(schema.projectImageVariants)
          .set({ sourcePath: to })
          .where(eq(schema.projectImageVariants.repositorySourceFileId, file.id));
        await tx
          .update(schema.projectVideoVariants)
          .set({ sourcePath: to })
          .where(eq(schema.projectVideoVariants.repositorySourceFileId, file.id));
      } catch (error) {
        if (isUniqueViolation(error)) throw new SourcePathTakenError();
        throw error;
      }

      // New jobs read the path from the stored file. Branches share stored files, so one that
      // another branch still has at the old path keeps it.
      await tx.execute(sql`
        update stored_files f set metadata = f.metadata || jsonb_build_object('sourcePath', ${to}::text)
        where f.organization_id = ${input.organizationId} and f.metadata ->> 'sourcePath' = ${from}
          and exists (
            select 1 from repository_source_file_versions v
            where v.stored_file_id = f.id and v.repository_source_file_id = ${file.id}
          )
          and not exists (
            select 1 from repository_source_file_versions v
            where v.stored_file_id = f.id and v.source_path <> ${to}
          )`);
      // A job names its file by the path it was made with: job lists, job search and the job page
      // show that one, so it moves too.
      const inputPayload = schema.jobs.inputPayload;
      const [fromName, toName] = [path.posix.basename(from), path.posix.basename(to)];
      await updateJobs(tx, {
        set: {
          inputPayload: sql`jsonb_set(${inputPayload}, '{metadata}', ${inputPayload} -> 'metadata'
            || jsonb_build_object('sourcePath', ${to}::text)
            || case when ${inputPayload} -> 'metadata' ->> 'sourceFilename' = ${fromName}::text
              then jsonb_build_object('sourceFilename', ${toName}::text) else '{}'::jsonb end)`,
        },
        where: and(
          eq(schema.jobs.organizationId, input.organizationId),
          eq(schema.jobs.projectId, input.projectId),
          sql`${inputPayload} -> 'metadata' ->> 'sourcePath' = ${from}::text`,
          sql`exists (
            select 1 from translation_job_details d
            join repository_source_file_versions v on v.id = d.source_file_version_id
            where d.job_id = "jobs"."id" and v.repository_source_file_id = ${file.id}
          )`,
        ),
      });

      const contexts = schema.projectFileStringRepositoryContexts;
      const onBranch = and(
        eq(contexts.organizationId, input.organizationId),
        eq(contexts.projectId, input.projectId),
        eq(contexts.branchName, branchName),
      );
      // Context looked up for a file that was at the new path before belongs to no file now.
      await tx.delete(contexts).where(and(onBranch, eq(contexts.sourcePath, to)));
      await tx
        .update(contexts)
        .set({ sourcePath: to })
        .where(and(onBranch, eq(contexts.sourcePath, from)));

      return ok({ repositorySourceFileId: file.id, sourcePath: to });
    });
  } catch (error) {
    if (error instanceof SourcePathTakenError) {
      return err({ code: "source_path_taken" });
    }
    throw error;
  }
}
