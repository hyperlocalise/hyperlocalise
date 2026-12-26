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
import { and, desc, eq, inArray, max, ne } from "drizzle-orm";

import {
  isServiceSyncProvider,
  normalizeContentSyncConfig,
  SERVICE_SYNC_SETUP,
  type ContentSyncConfig,
} from "@/lib/agents/content-sync/content-sync-types";
import { db, schema } from "@/lib/database/client";
import { runNeedsLook } from "@/lib/projects/content-sync/project-content-sources";
import { lastSyncedTimes } from "@/lib/projects/content-sync/project-content-sync";

/** How the syncs that use one service are doing, over all projects of a workspace. */
export type AccountSyncs = {
  provider: ContentSyncConfig["provider"];
  /** When one of them last worked. */
  lastSyncedAt: string | null;
  /** How many failed on their last run. */
  stopped: number;
  /** How many worked, but left something for a person to look at. */
  needLook: number;
};

/** Each member signs in to these with an account of their own. */
function usesOwnAccount(provider: ContentSyncConfig["provider"]) {
  return isServiceSyncProvider(provider) && SERVICE_SYNC_SETUP[provider].account === "own";
}

type Outcome = {
  provider: ContentSyncConfig["provider"];
  state: "stopped" | "needs_look" | "fine";
  lastSyncedAt: Date | null;
};

async function projectSyncOutcomes(input: {
  organizationId: string;
  workosUserId: string;
}): Promise<Outcome[]> {
  const { projectContentSyncs: syncs, projectContentSyncRuns: runs } = schema;
  const rows = await db
    .select({ id: syncs.id, syncConfig: syncs.syncConfig })
    .from(syncs)
    .where(eq(syncs.organizationId, input.organizationId));
  const own = rows.flatMap(({ id, syncConfig }) => {
    const config = normalizeContentSyncConfig(syncConfig);
    return config &&
      (!usesOwnAccount(config.provider) || config.connectionId === input.workosUserId)
      ? [{ id, provider: config.provider }]
      : [];
  });
  if (own.length === 0) {
    return [];
  }
  const syncIds = own.map(({ id }) => id);
  const [latest, lastSynced] = await Promise.all([
    db
      .selectDistinctOn([runs.syncId], {
        syncId: runs.syncId,
        status: runs.status,
        summary: runs.summary,
      })
      .from(runs)
      .where(
        and(
          eq(runs.organizationId, input.organizationId),
          inArray(runs.syncId, syncIds),
          // A sync that runs again is still as it was until that run ends.
          ne(runs.status, "running"),
        ),
      )
      .orderBy(runs.syncId, desc(runs.createdAt)),
    lastSyncedTimes({ organizationId: input.organizationId, syncIds }),
  ]);
  const latestBySync = new Map(latest.map((run) => [run.syncId, run]));
  return own.map(({ id, provider }) => {
    const run = latestBySync.get(id);
    return {
      provider,
      state:
        run?.status === "failed" ? "stopped" : run && runNeedsLook(run) ? "needs_look" : "fine",
      lastSyncedAt: lastSynced.get(id) ?? null,
    };
  });
}

/** Repositories that sync by the settings of their own in Integrations. */
async function githubRepositoryOutcomes(organizationId: string): Promise<Outcome[]> {
  const jobs = schema.githubRepositoryAutomationJobs;
  const settings = schema.githubRepositoryAutomationSettings;
  const repositories = schema.githubInstallationRepositories;
  const [latest, lastWorked] = await Promise.all([
    db
      .selectDistinctOn([jobs.githubInstallationRepositoryId], {
        id: jobs.githubInstallationRepositoryId,
        status: jobs.status,
      })
      .from(jobs)
      .innerJoin(
        repositories,
        and(
          eq(repositories.id, jobs.githubInstallationRepositoryId),
          eq(repositories.enabled, true),
          eq(repositories.archived, false),
        ),
      )
      .innerJoin(
        settings,
        eq(settings.githubInstallationRepositoryId, jobs.githubInstallationRepositoryId),
      )
      .where(
        and(eq(jobs.organizationId, organizationId), inArray(jobs.status, ["succeeded", "failed"])),
      )
      .orderBy(jobs.githubInstallationRepositoryId, desc(jobs.createdAt)),
    db
      .select({ id: jobs.githubInstallationRepositoryId, at: max(jobs.completedAt) })
      .from(jobs)
      .where(and(eq(jobs.organizationId, organizationId), eq(jobs.status, "succeeded")))
      .groupBy(jobs.githubInstallationRepositoryId),
  ]);
  const workedAt = new Map(lastWorked.map(({ id, at }) => [id, at]));
  return latest.map(({ id, status }) => ({
    provider: "github",
    state: status === "failed" ? "stopped" : "fine",
    lastSyncedAt: workedAt.get(id) ?? null,
  }));
}

/** One entry for each service that something syncs with. */
export async function listAccountSyncs(input: {
  organizationId: string;
  /** The member who asks. Where members sign in themselves, they only see the syncs of their own account. */
  workosUserId: string;
}): Promise<AccountSyncs[]> {
  const outcomes = (
    await Promise.all([projectSyncOutcomes(input), githubRepositoryOutcomes(input.organizationId)])
  ).flat();
  const providers = [...new Set(outcomes.map(({ provider }) => provider))].toSorted();
  return providers.map((provider) => {
    const own = outcomes.filter((outcome) => outcome.provider === provider);
    const times = own.flatMap(({ lastSyncedAt }) => (lastSyncedAt ? [lastSyncedAt.getTime()] : []));
    return {
      provider,
      lastSyncedAt: times.length > 0 ? new Date(Math.max(...times)).toISOString() : null,
      stopped: own.filter(({ state }) => state === "stopped").length,
      needLook: own.filter(({ state }) => state === "needs_look").length,
    };
  });
}
