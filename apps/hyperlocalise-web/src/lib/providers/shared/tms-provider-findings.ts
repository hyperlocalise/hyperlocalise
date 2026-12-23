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
import type { TmsJobFinding, TmsJobFindingResult } from "@/lib/go-svc/go-svc-tms-api";
import { isErr } from "@/lib/primitives/result/results";
import { postTmsProviderLiveJobFindings } from "@/lib/providers/jobs/tms-provider-live-job-content";
import { buildFindingId } from "@/lib/providers/provider-job-qa/build-finding-id";
import type { ProviderQaFinding } from "@/lib/providers/provider-job-qa/types";
import type { ProviderCommentChangedItem } from "@/lib/providers/shared/provider-feedback-types";
import {
  JOB_NOT_FOUND_MESSAGE,
  loadEncodedJobId,
  unwrapJobResult,
  type ExternalTmsJobInput,
} from "@/lib/providers/shared/tms-provider-content";

/** Findings posted in one request, which must fit go-svc's time limit. */
const POST_CHUNK_SIZE = 100;

/**
 * Comments on the strings the findings are about, once per finding. Throws when nothing was
 * posted because the TMS could not be used.
 */
export async function postExternalTmsFindings(
  input: ExternalTmsJobInput & {
    findings: ProviderQaFinding[];
    /** Comments that earlier runs left, by finding. */
    knownCommentIds: Map<string, string>;
  },
): Promise<ProviderCommentChangedItem[]> {
  const jobId = await loadEncodedJobId(input);
  const locales = new Set(input.findings.map((finding) => finding.item.locale?.trim() || null));
  locales.delete(null);
  const onlyLocale = locales.size === 1 ? [...locales][0] : null;

  const findings = new Map<string, TmsJobFinding>();
  for (const finding of input.findings) {
    const findingId = buildFindingId(finding);
    findings.set(findingId, {
      findingId,
      externalStringId: finding.item.externalStringId,
      locale: finding.item.locale?.trim() || onlyLocale || undefined,
      severity: finding.severity,
      text: formatFindingText(finding),
    });
  }

  const results: TmsJobFindingResult[] = [];
  const unposted: TmsJobFinding[] = [];
  for (const [findingId, finding] of findings) {
    const externalCommentId = input.knownCommentIds.get(findingId);
    if (externalCommentId) {
      results.push({ findingId, status: "skipped", externalCommentId, message: null });
    } else {
      unposted.push(finding);
    }
  }

  for (let index = 0; index < unposted.length; index += POST_CHUNK_SIZE) {
    const chunk = unposted.slice(index, index + POST_CHUNK_SIZE);
    const result = await postTmsProviderLiveJobFindings(input.organizationId, jobId, chunk, input);
    if (index === 0) {
      results.push(...unwrapJobResult(result));
    } else if (isErr(result) || !result.value) {
      const message = isErr(result) ? result.error.message : JOB_NOT_FOUND_MESSAGE;
      results.push(
        ...chunk.map(({ findingId }) => ({
          findingId,
          status: "failed" as const,
          externalCommentId: null,
          message,
        })),
      );
    } else {
      results.push(...result.value);
    }
  }

  return results.map(({ findingId, status, externalCommentId, message }) => ({
    type: "provider_comment",
    findingId,
    status,
    externalIssueUid: externalCommentId,
    hashcode: findings.get(findingId)?.externalStringId ?? null,
    locale: findings.get(findingId)?.locale ?? null,
    message: status === "skipped" ? "provider_comment_already_exists" : message,
  }));
}

function formatFindingText(finding: ProviderQaFinding) {
  const lines = [`[${finding.checkType}] ${finding.message}`];
  if (finding.suggestedFix) {
    lines.push(`Suggested fix: ${finding.suggestedFix}`);
  }
  if (typeof finding.confidence === "number") {
    lines.push(`Confidence: ${finding.confidence}`);
  }
  return lines.join("\n");
}
