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
import type { z } from "zod";

import type { saveProjectContentSyncBodySchema } from "@/api/routes/project/project-content-sync.schema";
import { enqueueActivityLogEvent } from "@/lib/activity-log/activity-log-writer";
import {
  contentSyncNeedsPathTemplate,
  normalizeContentSyncConfig,
} from "@/lib/agents/content-sync/content-sync-types";
import { env } from "@/lib/env";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { PROJECT_ARCHIVED_ERROR } from "@/lib/projects/archived-project";
import type { ProjectContentSyncQueue } from "@/lib/workflow/types";

import {
  deleteProjectContentSync,
  findContentSyncClash,
  findOverlappingContentSyncAutomation,
  getProjectContentSync,
  githubAutomationCoversProject,
  lastSyncedTimes,
  listProjectContentSyncRuns,
  listProjectContentSyncs,
  otherContentSyncConfigs,
  saveProjectContentSync,
  startProjectContentSyncRun,
  type ContentSyncClash,
  type ProjectContentSyncRow,
} from "./project-content-sync";
import { reconcilePushWebhook } from "./push-webhook";
import { resolveSyncConnection, type SyncConnectionError } from "./sync-connections";
import {
  serializeRun,
  serializeSync,
  syncProvider,
  type SerializedSync,
  type SerializedSyncRun,
} from "./sync-record";

const RECENT_RUN_LIMIT = 10;

/** One of a project's syncs; its first one without `syncId`. */
type SyncTarget = { organizationId: string; projectId: string; syncId?: string };

/** A refused request, with the HTTP status that the web app and go-svc both answer. */
export type SyncRequestError = {
  status: 400 | 404 | 409;
  code: string;
  /** Left out where the code says it all. */
  message?: string;
  details?: { automationId: string };
};

const SYNC_NOT_FOUND: SyncRequestError = { status: 404, code: "content_sync_not_found" };

/** The app's public origin, which a repository's push webhook delivers to. */
export function publicOrigin(requestUrl: string) {
  return env.HYPERLOCALISE_PUBLIC_APP_URL
    ? new URL(env.HYPERLOCALISE_PUBLIC_APP_URL).origin
    : new URL(requestUrl).origin;
}

export type SaveSyncError =
  | SyncConnectionError
  | (ContentSyncClash & { message: string })
  | { code: "content_sync_automation_overlap"; message: string; automationId: string }
  | { code: "content_sync_not_found" | "content_sync_github_automation_overlap"; message: string };

/** Checks a sync's settings and adds it, or changes `existing`. */
async function saveSync(input: {
  project: { id: string; organizationId: string };
  body: z.infer<typeof saveProjectContentSyncBodySchema>;
  existing: ProjectContentSyncRow | null;
  user: { localUserId: string; workosUserId: string };
  origin: string;
}): Promise<Result<ProjectContentSyncRow, SaveSyncError>> {
  const { existing, body } = input;
  const owner = { organizationId: input.project.organizationId, projectId: input.project.id };
  const previous = existing ? normalizeContentSyncConfig(existing.syncConfig) : null;
  const config = await resolveSyncConnection({
    organizationId: owner.organizationId,
    syncConfig:
      contentSyncNeedsPathTemplate(body.syncConfig.provider) &&
      body.syncConfig.commitMessage === undefined
        ? { ...body.syncConfig, commitMessage: previous?.commitMessage }
        : body.syncConfig,
    previous,
    workosUserId: input.user.workosUserId,
  });
  if (isErr(config)) {
    return config;
  }
  const overlapping = await findOverlappingContentSyncAutomation({
    ...owner,
    syncConfig: config.value,
  });
  if (overlapping) {
    return err({
      code: "content_sync_automation_overlap",
      message:
        "An active content sync automation already syncs this repository folder. Pause it first.",
      automationId: overlapping.id,
    });
  }
  // A sync that already reads this repository keeps working next to its Automation settings.
  if (
    config.value.provider === "github" &&
    previous?.connectionId !== config.value.connectionId &&
    (await githubAutomationCoversProject({
      ...owner,
      githubInstallationRepositoryId: config.value.connectionId,
    }))
  ) {
    return err({
      code: "content_sync_github_automation_overlap",
      message:
        "This repository already syncs with the project from its Automation settings in Integrations. Turn that off first.",
    });
  }
  // Checked again when it is saved; here it keeps a refused sync from adding a webhook.
  const clash = findContentSyncClash(
    config.value,
    otherContentSyncConfigs(await listProjectContentSyncs(owner), existing?.id),
  );
  if (clash) {
    return err({ ...clash, message: CLASH_MESSAGES[clash.code] });
  }

  // A sync that runs on push needs its webhook on the repository before it is saved.
  const withWebhook = await reconcilePushWebhook({
    ...owner,
    previous,
    next: config.value,
    origin: input.origin,
  });
  if (isErr(withWebhook)) {
    return withWebhook;
  }
  const saved = await saveProjectContentSync({
    ...owner,
    syncId: existing?.id,
    syncConfig: withWebhook.value ?? config.value,
    schedule: body.schedule,
    userId: input.user.localUserId,
  });
  if (!isErr(saved)) {
    return saved;
  }
  return saved.error.code === "content_sync_not_found"
    ? err({ code: saved.error.code, message: "Someone removed this sync" })
    : err({ ...saved.error, message: CLASH_MESSAGES[saved.error.code] });
}

const CLASH_MESSAGES: Record<ContentSyncClash["code"], string> = {
  content_sync_content_types_taken:
    "Another sync of this project already brings in one of these content types. Change that sync, or choose other content types.",
  content_sync_items_taken:
    "Another sync of this project already brings in some of this content. Change that sync, or choose other content.",
  content_sync_folder_taken:
    "Another sync of this project uses this project folder, one inside it or one around it. Choose a separate folder.",
  content_sync_repository_taken:
    "Another sync of this project already moves these files. Change that sync, or choose another folder or branch.",
};

function saveRequestError(error: SaveSyncError): SyncRequestError {
  switch (error.code) {
    case "content_sync_not_found":
      return SYNC_NOT_FOUND;
    case "content_sync_folder_taken":
    case "content_sync_repository_taken":
    case "content_sync_content_types_taken":
    case "content_sync_items_taken":
      return { status: 409, code: error.code, message: error.message };
    case "content_sync_automation_overlap":
      return {
        status: 409,
        code: error.code,
        message: error.message,
        ...("automationId" in error ? { details: { automationId: error.automationId } } : {}),
      };
    default:
      return { status: 400, code: error.code, message: error.message };
  }
}

async function recordSyncSettingsChange(target: SyncTarget, localUserId: string) {
  await enqueueActivityLogEvent({
    actorCredentialId: null,
    actorKind: "user",
    actorUserId: localUserId,
    eventType: "project_settings_changed",
    organizationId: target.organizationId,
    payload: { changedFields: ["sync"], projectId: target.projectId },
    targetId: target.projectId,
    targetKind: "project",
  });
}

/** A sync with its settings and recent runs. Without `syncId` a project may have none yet. */
export async function readProjectSync(
  target: SyncTarget,
): Promise<
  Result<
    { sync: SerializedSync | null; runs: SerializedSyncRun[]; lastSyncedAt: string | null },
    SyncRequestError
  >
> {
  const { organizationId } = target;
  const sync = await getProjectContentSync(target);
  if (target.syncId && !sync) {
    return err(SYNC_NOT_FOUND);
  }
  const runs = sync
    ? await listProjectContentSyncRuns({ organizationId, syncId: sync.id, limit: RECENT_RUN_LIMIT })
    : [];
  // The recent runs may all have failed.
  const lastSynced = await lastSyncedTimes({ organizationId, syncIds: sync ? [sync.id] : [] });
  return ok({
    sync: sync ? serializeSync(sync) : null,
    runs: runs.map((run) => serializeRun(run, syncProvider(sync))),
    lastSyncedAt: (sync && lastSynced.get(sync.id)?.toISOString()) ?? null,
  });
}

type SaveProjectSyncInput = SyncTarget & {
  body: z.infer<typeof saveProjectContentSyncBodySchema>;
  user: { localUserId: string; workosUserId: string };
  /** Where a repository's push webhook delivers to (`publicOrigin`). */
  origin: string;
};

async function saveAndRecord(
  input: SaveProjectSyncInput,
  existing: ProjectContentSyncRow | null,
): Promise<Result<SerializedSync, SyncRequestError>> {
  const saved = await saveSync({
    project: { id: input.projectId, organizationId: input.organizationId },
    body: input.body,
    existing,
    user: input.user,
    origin: input.origin,
  });
  if (isErr(saved)) {
    return err(saveRequestError(saved.error));
  }
  await recordSyncSettingsChange(input, input.user.localUserId);
  return ok(serializeSync(saved.value));
}

/** Adds a sync to a project, next to the ones it has. */
export async function addProjectSync(input: Omit<SaveProjectSyncInput, "syncId">) {
  return saveAndRecord(input, null);
}

/** Changes a sync's settings. */
export async function changeProjectSync(input: SaveProjectSyncInput) {
  const existing = await getProjectContentSync(input);
  if (input.syncId && !existing) {
    return err(SYNC_NOT_FOUND);
  }
  return saveAndRecord(input, existing);
}

/** Removes a sync that isn't running, and its webhook. The project keeps its files. */
export async function removeProjectSync(
  input: SyncTarget & { localUserId: string; origin: string },
): Promise<Result<void, SyncRequestError>> {
  const { organizationId, projectId, syncId } = input;
  const existing = await getProjectContentSync({ organizationId, projectId, syncId });
  const deleted = await deleteProjectContentSync({ organizationId, projectId, syncId });
  if (isErr(deleted)) {
    return deleted.error.code === "content_sync_in_progress"
      ? err({
          status: 409,
          code: deleted.error.code,
          message: "Wait for the running sync to finish",
        })
      : err({ status: 404, code: deleted.error.code });
  }
  // The repository's push webhook goes with the sync; one that can't be removed is ignored.
  await reconcilePushWebhook({
    organizationId,
    projectId,
    previous: existing ? normalizeContentSyncConfig(existing.syncConfig) : null,
    next: null,
    origin: input.origin,
  });
  await recordSyncSettingsChange(input, input.localUserId);
  return ok(undefined);
}

/** Starts a sync now. */
export async function startProjectSync(
  input: SyncTarget & { localUserId: string; queue: ProjectContentSyncQueue },
): Promise<Result<SerializedSyncRun, SyncRequestError>> {
  const sync = await getProjectContentSync(input);
  if (!sync) {
    return err({ ...SYNC_NOT_FOUND, message: "Save the sync settings first" });
  }
  const started = await startProjectContentSyncRun({
    sync,
    trigger: "manual",
    userId: input.localUserId,
    queue: input.queue,
  });
  if (isErr(started)) {
    const { code } = started.error;
    return err({
      status: 409,
      code,
      message:
        code === PROJECT_ARCHIVED_ERROR.code
          ? PROJECT_ARCHIVED_ERROR.message
          : "A sync is already running",
    });
  }
  return ok(serializeRun(started.value, syncProvider(sync)));
}
