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
import type { TmsJobTranslation } from "@/lib/go-svc/go-svc-tms-api";
import {
  runTmsJobAction,
  type ActorOptions,
  type TmsJobResult,
} from "@/lib/providers/jobs/tms-provider-live-job-action";
import type {
  ExternalTmsContentSyncFailure,
  ExternalTmsTaskContent,
} from "@/lib/providers/jobs/tms-provider-types";

/** What agent runs read of a job, and what they save. go-svc talks to the TMS. */

/** Null when the connected TMS has no such job. */
export async function readTmsProviderLiveJobContent(
  organizationId: string,
  encodedJobId: string,
  options?: ActorOptions,
): TmsJobResult<ExternalTmsTaskContent | null> {
  const result = await runTmsJobAction<{ content: ExternalTmsTaskContent }>(
    organizationId,
    "content",
    encodedJobId,
    { actorUserId: options?.actorUserId },
  );
  return result.map((body) => body?.content ?? null);
}

/** The translations the TMS did not take. Null when it has no such job. */
export async function saveTmsProviderLiveJobTranslations(
  organizationId: string,
  encodedJobId: string,
  translations: TmsJobTranslation[],
  options?: ActorOptions,
): TmsJobResult<ExternalTmsContentSyncFailure[] | null> {
  const result = await runTmsJobAction<{ failures: ExternalTmsContentSyncFailure[] }>(
    organizationId,
    "save",
    encodedJobId,
    { actorUserId: options?.actorUserId, translations },
  );
  return result.map((body) => body?.failures ?? null);
}
