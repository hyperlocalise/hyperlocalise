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
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import type { TmsJobAction, TmsJobActionRequest } from "@/lib/go-svc/go-svc-tms-api";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { TmsProviderLiveError } from "@/lib/providers/jobs/tms-provider-live-error";

export type TmsJobResult<T> = Promise<Result<T, TmsProviderLiveError>>;
export type ActorOptions = { actorUserId?: string | null };

/** The job is gone, or belongs to a TMS that is no longer connected. */
const JOB_NOT_FOUND_CODES = new Set(["job_not_found", "provider_project_unavailable"]);

/** Null when the connected TMS has no such job. */
export async function runTmsJobAction<T>(
  organizationId: string,
  action: TmsJobAction,
  jobId: string,
  options?: ActorOptions & Pick<TmsJobActionRequest, "translations" | "findings">,
): TmsJobResult<T | null> {
  try {
    return ok(
      await createGoSvcServerClient().tms.runJobAction<T>(action, {
        organizationId,
        jobId,
        actorUserId: options?.actorUserId ?? undefined,
        translations: options?.translations,
        findings: options?.findings,
      }),
    );
  } catch (error) {
    if (!(error instanceof GoSvcClientError)) {
      throw error;
    }
    if (JOB_NOT_FOUND_CODES.has(error.code)) {
      return ok(null);
    }
    const code = error.code === "tms_not_connected" ? "no_active_tms_provider" : error.code;
    return err(new TmsProviderLiveError(code, error.message));
  }
}
