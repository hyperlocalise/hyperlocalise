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
import { eq, inArray, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { waitForSourceFileVersionIngest } from "@/lib/intercom/wait-for-source-file-ingest";
import { createLogger } from "@/lib/log";
import { unhideKeysSyncHid } from "@/lib/projects/files/hide-keys-missing-from-sync";
import { enqueueSourceFileIngestAfterUpload } from "@/lib/projects/files/source-file-ingest";
import { tagSyncChanges } from "@/lib/sync/sync-changes";

const logger = createLogger("content-sync-source-files");

/** Ingest parses in a sandbox, so a file can take a while; files are waited for together. */
const INGEST_WAIT_TIMEOUT_MS = 120_000;

export type ContentSyncFileReport = {
  /** How many keys were hidden, when more than `missingKeys` lists. */
  missingKeyCount?: number;
  path: string;
  /** Keys whose clash still stands after this run: both sides changed, the project's text kept. */
  clashes: string[];
  /** Keys this run hid because the repository no longer has them. */
  missingKeys: string[];
};

export type SyncedVersion = {
  path: string;
  sourceFileVersionId: string;
  /** Set for a file this run didn't store again. */
  unchanged?: { storedFileId: string };
  /** Set when this run queued the file's ingest again, so its report is this run's. */
  requeued?: boolean;
};

export type IngestOutcome = "ingested" | "skipped" | "failed" | "timeout" | "not_queued";

/** How long a re-queued ingest may take to be picked up before the run gives up on it. */
const INGEST_PICKUP_TIMEOUT_MS = 30_000;
const INGEST_PICKUP_POLL_MS = 500;

/**
 * Waits for the version's ingest. For a file stored by an earlier run, an ingest that never
 * ran or failed is queued again first, and keys an earlier run hid while the repository didn't
 * have the file are shown again, since no ingest will do it.
 */
export async function waitForIngest(
  scope: { organizationId: string; projectId: string },
  version: SyncedVersion,
): Promise<IngestOutcome> {
  if (!version.unchanged) {
    return waitForSourceFileVersionIngest({
      organizationId: scope.organizationId,
      sourceFileVersionId: version.sourceFileVersionId,
      timeoutMs: INGEST_WAIT_TIMEOUT_MS,
    });
  }
  const [row] = await db
    .select({
      ingestState: schema.repositorySourceFileVersions.ingestState,
      ingestWorkflowRunId: schema.repositorySourceFileVersions.ingestWorkflowRunId,
      repositorySourceFileId: schema.repositorySourceFileVersions.repositorySourceFileId,
    })
    .from(schema.repositorySourceFileVersions)
    .where(eq(schema.repositorySourceFileVersions.id, version.sourceFileVersionId))
    .limit(1);
  if (!row) {
    return "failed";
  }
  if (row.ingestState === "pending" || row.ingestState === "failed") {
    try {
      await enqueueSourceFileIngestAfterUpload({
        organizationId: scope.organizationId,
        projectId: scope.projectId,
        storedFileId: version.unchanged.storedFileId,
        sourceFileVersionId: version.sourceFileVersionId,
        sourcePath: version.path,
      });
    } catch (error) {
      logger.warn(
        { sourceFileVersionId: version.sourceFileVersionId, err: error },
        "content sync could not queue an ingest again",
      );
      return "not_queued";
    }
    version.requeued = true;
    // Until an ingest run claims the version it still reads as failed, which the waiter would
    // take as the answer. A claim changes the run id (a fast failure keeps the new one), and
    // another run's claim counts just as well.
    const pickupDeadline = Date.now() + INGEST_PICKUP_TIMEOUT_MS;
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, INGEST_PICKUP_POLL_MS));
      const [latest] = await db
        .select({
          ingestState: schema.repositorySourceFileVersions.ingestState,
          ingestWorkflowRunId: schema.repositorySourceFileVersions.ingestWorkflowRunId,
        })
        .from(schema.repositorySourceFileVersions)
        .where(eq(schema.repositorySourceFileVersions.id, version.sourceFileVersionId))
        .limit(1);
      if (
        !latest ||
        latest.ingestWorkflowRunId !== row.ingestWorkflowRunId ||
        (latest.ingestState !== "pending" && latest.ingestState !== "failed")
      ) {
        break;
      }
      if (Date.now() > pickupDeadline) {
        return "timeout";
      }
    }
  }
  const outcome = await waitForSourceFileVersionIngest({
    organizationId: scope.organizationId,
    sourceFileVersionId: version.sourceFileVersionId,
    timeoutMs: INGEST_WAIT_TIMEOUT_MS,
  });
  if (outcome === "ingested") {
    await db.transaction(async (tx) => {
      await tagSyncChanges(tx, { actor: { actorKind: "system" } });
      await unhideKeysSyncHid(tx, {
        repositorySourceFileId: row.repositorySourceFileId,
        sourceFileVersionId: version.sourceFileVersionId,
      });
    });
  }
  return outcome;
}

/** Remembers which run showed a report, so an unchanged file's report isn't repeated. */
export async function markSyncReportsShown(versionIds: string[], runId: string): Promise<void> {
  if (versionIds.length === 0) {
    return;
  }
  await db
    .update(schema.repositorySourceFileVersions)
    .set({
      syncReport: sql`coalesce(${schema.repositorySourceFileVersions.syncReport}, '{}'::jsonb) || ${JSON.stringify({ reportedRunId: runId })}::jsonb`,
    })
    .where(inArray(schema.repositorySourceFileVersions.id, versionIds));
}

export async function loadSyncReports(
  versions: SyncedVersion[],
  /** Clashes still standing on each unchanged file, by version. */
  settled: Map<string, string[]>,
): Promise<(ContentSyncFileReport & { versionId: string })[]> {
  if (versions.length === 0) {
    return [];
  }
  const rows = await db
    .select({
      id: schema.repositorySourceFileVersions.id,
      syncReport: schema.repositorySourceFileVersions.syncReport,
    })
    .from(schema.repositorySourceFileVersions)
    .where(
      inArray(
        schema.repositorySourceFileVersions.id,
        versions.map((version) => version.sourceFileVersionId),
      ),
    );
  const reportById = new Map(rows.map((row) => [row.id, row.syncReport]));
  return versions
    .map((version) => {
      const report = reportById.get(version.sourceFileVersionId);
      const clashes =
        settled.get(version.sourceFileVersionId) ??
        (report?.clashes ?? []).map((clash) => clash.key);
      const missing =
        report && !(version.unchanged && !version.requeued && report.reportedRunId) ? report : null;
      if (clashes.length === 0 && !missing?.missingKeys?.length) {
        return null;
      }
      return {
        versionId: version.sourceFileVersionId,
        path: version.path,
        clashes,
        missingKeys: missing?.missingKeys ?? [],
        ...(missing?.missingKeyCount ? { missingKeyCount: missing.missingKeyCount } : {}),
      };
    })
    .filter((report) => report !== null);
}
