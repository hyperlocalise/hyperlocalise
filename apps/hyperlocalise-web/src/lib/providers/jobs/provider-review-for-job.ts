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
import {
  buildProviderReviewReport,
  mergeProviderReviewReports,
} from "@/lib/providers/provider-job-review/normalize-provider-review";
import type { ProviderReviewReport } from "@/lib/providers/provider-job-review/types";
import { readTmsProviderLiveJobReview } from "@/lib/providers/jobs/tms-provider-live-job-content";
import type { ExternalTmsTaskContent } from "@/lib/providers/jobs/tms-provider-types";
import {
  loadEncodedJobId,
  unwrapJobResult,
  type ExternalTmsJobInput,
} from "@/lib/providers/shared/tms-provider-content";

/** Reads what people said about a job in its TMS. Throws when the TMS can't be read. */
export async function pullProviderReviewForJob(
  input: ExternalTmsJobInput & {
    content: ExternalTmsTaskContent;
    previousReport?: ProviderReviewReport | null;
  },
): Promise<ProviderReviewReport> {
  const jobId = await loadEncodedJobId(input);
  const threads = unwrapJobResult(
    await readTmsProviderLiveJobReview(input.organizationId, jobId, input),
  );
  const keys = new Map(input.content.units.map((unit) => [unit.externalStringId, unit.key]));
  const incoming = threads.map((thread) => ({
    ...thread,
    item: thread.item && {
      ...thread.item,
      key: keys.get(thread.item.externalStringId) ?? thread.item.externalStringId,
      field: "target" as const,
    },
  }));

  return mergeProviderReviewReports(input.previousReport, buildProviderReviewReport(incoming));
}
