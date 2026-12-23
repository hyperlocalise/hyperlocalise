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
  completeAgentRun,
  failAgentRun,
  getAgentRun,
  listAgentRuns,
  startAgentRun,
} from "../agent-runs/agent-runs";
import { providerSupportsCommentPush } from "@/lib/providers/adapters/tms-provider-registry";
import type { ProviderCommentChangedItem } from "@/lib/providers/shared/provider-feedback-types";
import { postExternalTmsFindings } from "@/lib/providers/shared/tms-provider-findings";
import type { ProviderQaFinding } from "../provider-job-qa/types";

export type ProviderAgentCommentResult =
  | {
      ok: true;
      agentRunId: string;
      posted: number;
      skipped: number;
      failed: number;
      alreadyCompleted?: boolean;
    }
  | {
      ok: false;
      agentRunId: string;
      code: string;
      message: string;
    };

function readProjectIdFromInputSnapshot(inputSnapshot: Record<string, unknown>): string | null {
  const projectId = inputSnapshot.projectId;
  return typeof projectId === "string" && projectId.length > 0 ? projectId : null;
}

function readSelectedFindings(inputSnapshot: Record<string, unknown>): ProviderQaFinding[] {
  const selectedFindings = inputSnapshot.selectedFindings;
  if (!Array.isArray(selectedFindings)) {
    return [];
  }

  return selectedFindings.filter((finding): finding is ProviderQaFinding => {
    if (!finding || typeof finding !== "object") {
      return false;
    }

    const candidate = finding as ProviderQaFinding;
    return (
      typeof candidate.checkType === "string" &&
      typeof candidate.severity === "string" &&
      typeof candidate.message === "string" &&
      typeof candidate.item?.externalStringId === "string" &&
      typeof candidate.item?.key === "string"
    );
  });
}

function readOutputSummaryNumber(outputSummary: Record<string, unknown>, key: string): number {
  const value = outputSummary[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function isProviderCommentChangedItem(
  item: Record<string, unknown>,
): item is ProviderCommentChangedItem {
  return item.type === "provider_comment" && typeof item.findingId === "string";
}

function indexCommentIdsByFinding(changedItems: Record<string, unknown>[]): Map<string, string> {
  const commentIds = new Map<string, string>();
  for (const item of changedItems) {
    if (isProviderCommentChangedItem(item) && item.externalIssueUid) {
      commentIds.set(item.findingId, item.externalIssueUid);
    }
  }
  return commentIds;
}

async function loadKnownProviderCommentIds(input: {
  organizationId: string;
  hyperlocaliseJobId: string | null;
  currentRunId: string;
  currentChangedItems: Record<string, unknown>[];
}) {
  const known = indexCommentIdsByFinding(input.currentChangedItems);

  if (!input.hyperlocaliseJobId) {
    return known;
  }

  const priorRuns = await listAgentRuns({
    organizationId: input.organizationId,
    hyperlocaliseJobId: input.hyperlocaliseJobId,
    kind: "comment_only",
    status: "succeeded",
    limit: 100,
  });

  for (const run of priorRuns) {
    if (run.id === input.currentRunId) {
      continue;
    }

    const items = Array.isArray(run.changedItems)
      ? (run.changedItems as Record<string, unknown>[])
      : [];

    for (const [findingId, commentId] of indexCommentIdsByFinding(items)) {
      if (!known.has(findingId)) {
        known.set(findingId, commentId);
      }
    }
  }

  return known;
}

export async function executeProviderAgentComment(input: {
  agentRunId: string;
  organizationId: string;
}): Promise<ProviderAgentCommentResult> {
  const run = await getAgentRun({
    runId: input.agentRunId,
    organizationId: input.organizationId,
  });

  if (!run) {
    return {
      ok: false,
      agentRunId: input.agentRunId,
      code: "agent_run_not_found",
      message: "Agent run not found",
    };
  }

  if (run.kind !== "comment_only") {
    return {
      ok: false,
      agentRunId: input.agentRunId,
      code: "unsupported_agent_run_kind",
      message: `Agent run kind ${run.kind} is not supported for provider comments`,
    };
  }

  if (run.status === "succeeded") {
    await completeAgentRun({
      runId: run.id,
      organizationId: input.organizationId,
      outputSummary: (run.outputSummary ?? {}) as Record<string, unknown>,
    });
    const outputSummary = run.outputSummary ?? {};
    return {
      ok: true,
      agentRunId: input.agentRunId,
      posted: readOutputSummaryNumber(outputSummary, "posted"),
      skipped: readOutputSummaryNumber(outputSummary, "skipped"),
      failed: readOutputSummaryNumber(outputSummary, "failed"),
      alreadyCompleted: true,
    };
  }

  if (run.status === "failed" || run.status === "cancelled") {
    return {
      ok: false,
      agentRunId: input.agentRunId,
      code: run.status === "failed" ? "agent_run_already_failed" : "agent_run_already_cancelled",
      message: `Agent run is ${run.status}, expected queued or running`,
    };
  }

  const projectId = readProjectIdFromInputSnapshot(run.inputSnapshot);
  if (!projectId) {
    await failAgentRun({
      runId: run.id,
      organizationId: input.organizationId,
      outputSummary: { code: "missing_project_id" },
      warnings: ["Agent run input snapshot is missing projectId"],
    });

    return {
      ok: false,
      agentRunId: input.agentRunId,
      code: "missing_project_id",
      message: "Agent run input snapshot is missing projectId",
    };
  }

  const selectedFindings = readSelectedFindings(run.inputSnapshot);
  if (selectedFindings.length === 0) {
    await failAgentRun({
      runId: run.id,
      organizationId: input.organizationId,
      outputSummary: { code: "missing_selected_findings" },
      warnings: ["No QA findings were selected for provider comment write-back"],
    });

    return {
      ok: false,
      agentRunId: input.agentRunId,
      code: "missing_selected_findings",
      message: "No QA findings were selected for provider comment write-back",
    };
  }

  if (!providerSupportsCommentPush(run.providerKind)) {
    await failAgentRun({
      runId: run.id,
      organizationId: input.organizationId,
      outputSummary: {
        code: "unsupported_provider_comment_push",
        providerKind: run.providerKind,
      },
      warnings: [`Provider ${run.providerKind} does not support comment write-back yet`],
    });

    return {
      ok: false,
      agentRunId: input.agentRunId,
      code: "unsupported_provider_comment_push",
      message: `Provider ${run.providerKind} does not support comment write-back yet`,
    };
  }

  if (run.status === "queued") {
    try {
      await startAgentRun({
        runId: run.id,
        organizationId: input.organizationId,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to start agent run";
      await failAgentRun({
        runId: run.id,
        organizationId: input.organizationId,
        outputSummary: { code: "agent_run_start_failed" },
        warnings: [message],
      });
      return {
        ok: false,
        agentRunId: input.agentRunId,
        code: "agent_run_start_failed",
        message,
      };
    }
  }

  const currentChangedItems = Array.isArray(run.changedItems)
    ? (run.changedItems as Record<string, unknown>[])
    : [];

  const knownCommentIds = await loadKnownProviderCommentIds({
    organizationId: input.organizationId,
    hyperlocaliseJobId: run.hyperlocaliseJobId,
    currentRunId: run.id,
    currentChangedItems,
  });

  try {
    const changedItems = await postExternalTmsFindings({
      organizationId: input.organizationId,
      projectId,
      providerKind: run.providerKind,
      externalJobId: run.externalJobId,
      actorUserId: run.actorUserId,
      findings: selectedFindings,
      knownCommentIds,
    });
    const countOf = (status: ProviderCommentChangedItem["status"]) =>
      changedItems.filter((item) => item.status === status).length;
    const counts = {
      posted: countOf("posted"),
      skipped: countOf("skipped"),
      failed: countOf("failed"),
    };

    await completeAgentRun({
      runId: run.id,
      organizationId: input.organizationId,
      outputSummary: { ...counts, findingsRequested: selectedFindings.length },
      changedItems,
      warnings: changedItems
        .filter((item) => item.status === "failed")
        .map((item) => `${item.findingId}: ${item.message}`),
    });

    return { ok: true, agentRunId: input.agentRunId, ...counts };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Provider comment write-back failed";
    await failAgentRun({
      runId: run.id,
      organizationId: input.organizationId,
      outputSummary: { code: "provider_comment_push_failed" },
      warnings: [message],
    });

    return {
      ok: false,
      agentRunId: input.agentRunId,
      code: "provider_comment_push_failed",
      message,
    };
  }
}
