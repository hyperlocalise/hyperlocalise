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
import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const runJobActionMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ tms: { runJobAction: runJobActionMock } }),
}));

import { db, schema } from "@/lib/database/client";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { createAgentRun, getAgentRun } from "@/lib/providers/agent-runs/agent-runs";
import { executeProviderAgentComment } from "@/lib/providers/agent-runs/provider-agent-comment";
import { pullProviderReviewForJob } from "@/lib/providers/jobs/provider-review-for-job";
import { buildFindingId } from "@/lib/providers/provider-job-qa/build-finding-id";
import type { ProviderQaFinding } from "@/lib/providers/provider-job-qa/types";

function finding(message: string, item: Partial<ProviderQaFinding["item"]> = {}) {
  return {
    checkType: "placeholder_mismatch",
    severity: "error",
    message,
    item: { externalStringId: "5", key: "title", locale: "fr", ...item },
  } satisfies ProviderQaFinding;
}

async function createProject(providerKind: "crowdin" | "phrase" = "crowdin") {
  const id = randomUUID();
  const [organization] = await db
    .insert(schema.organizations)
    .values({
      workosOrganizationId: `org_${id}`,
      name: "Review Org",
      slug: `review-${id.slice(0, 8)}`,
    })
    .returning();
  await db.insert(schema.projects).values({
    id,
    organizationId: organization!.id,
    name: "TMS project",
    source: "external_tms",
    externalProviderKind: providerKind,
    externalProjectId: "7",
  });
  return { organizationId: organization!.id, projectId: id, providerKind };
}

async function runComments(
  project: Awaited<ReturnType<typeof createProject>>,
  selectedFindings: ProviderQaFinding[],
) {
  const run = await createAgentRun({
    organizationId: project.organizationId,
    providerKind: project.providerKind,
    externalJobId: "10",
    kind: "comment_only",
    inputSnapshot: { projectId: project.projectId, selectedFindings },
  });
  const input = { agentRunId: run.id, organizationId: project.organizationId };
  const result = await executeProviderAgentComment(input);
  return {
    result,
    run: await getAgentRun({ runId: run.id, organizationId: project.organizationId }),
  };
}

beforeEach(() => {
  runJobActionMock.mockReset();
});

describe("posting an agent's findings", () => {
  it("posts each finding once and records what the TMS answered", async () => {
    const project = await createProject();
    const wrong = {
      ...finding("Missing {name}", { locale: undefined }),
      suggestedFix: "Add it",
      confidence: 0.9,
    };
    const tone = finding("Too long");
    const [wrongId, toneId] = [buildFindingId(wrong), buildFindingId(tone)];
    runJobActionMock.mockResolvedValue({
      results: [
        { findingId: wrongId, status: "posted", externalCommentId: "c1", message: null },
        { findingId: toneId, status: "failed", externalCommentId: null, message: "Locked" },
      ],
    });

    const { result, run } = await runComments(project, [wrong, tone, tone]);

    expect(runJobActionMock).toHaveBeenCalledOnce();
    const [action, body] = runJobActionMock.mock.calls[0]!;
    expect(action).toBe("comment");
    expect(body).toMatchObject({
      organizationId: project.organizationId,
      jobId: "ext:crowdin:7:10",
    });
    expect(body.findings).toEqual([
      {
        findingId: wrongId,
        externalStringId: "5",
        // The other finding names the only language.
        locale: "fr",
        severity: "error",
        text: "[placeholder_mismatch] Missing {name}\nSuggested fix: Add it\nConfidence: 0.9",
      },
      {
        findingId: toneId,
        externalStringId: "5",
        locale: "fr",
        severity: "error",
        text: "[placeholder_mismatch] Too long",
      },
    ]);
    expect(result).toMatchObject({ ok: true, posted: 1, skipped: 0, failed: 1 });
    expect(run).toMatchObject({ status: "succeeded", warnings: [`${toneId}: Locked`] });
    expect(run?.changedItems).toEqual([
      {
        type: "provider_comment",
        findingId: wrongId,
        status: "posted",
        externalIssueUid: "c1",
        hashcode: "5",
        locale: "fr",
        message: null,
      },
      expect.objectContaining({ findingId: toneId, status: "failed", message: "Locked" }),
    ]);
  });

  it("keeps what an earlier request posted when a later one fails", async () => {
    const project = await createProject();
    const findings = Array.from({ length: 101 }, (_, index) => finding(`Problem ${index}`));
    runJobActionMock
      .mockImplementationOnce(async (_action, body) => ({
        results: body.findings.map(({ findingId }: { findingId: string }) => ({
          findingId,
          status: "posted",
          externalCommentId: `c-${findingId}`,
          message: null,
        })),
      }))
      .mockRejectedValueOnce(
        new GoSvcClientError({ status: 503, code: "tms_provider_unavailable", message: "Later" }),
      );

    const { result } = await runComments(project, findings);
    expect(result).toMatchObject({ ok: true, posted: 100, failed: 1 });
  });

  it("fails the run when the TMS can't be used", async () => {
    const project = await createProject();
    runJobActionMock.mockRejectedValue(
      new GoSvcClientError({ status: 401, code: "crowdin_auth_invalid", message: "Reconnect" }),
    );
    const { result, run } = await runComments(project, [finding("Wrong")]);
    expect(result).toMatchObject({
      ok: false,
      code: "provider_comment_push_failed",
      message: "Reconnect",
    });
    expect(run?.status).toBe("failed");
  });

  it("does not comment on Phrase", async () => {
    const project = await createProject("phrase");
    const { result } = await runComments(project, [finding("Wrong")]);
    expect(result).toMatchObject({ ok: false, code: "unsupported_provider_comment_push" });
    expect(runJobActionMock).not.toHaveBeenCalled();
  });
});

describe("pulling a job's review", () => {
  it("names the string's key and keeps threads of the previous run", async () => {
    const project = await createProject();
    const thread = {
      threadId: "crowdin:7:10:issue:1",
      kind: "issue" as const,
      state: "resolved" as const,
      item: { externalStringId: "5", locale: "fr" },
      comments: [],
      updatedAt: "2026-12-02T10:00:00Z",
      providerContext: { externalProjectId: "7", externalJobId: "10", externalThreadId: "1" },
    };
    runJobActionMock.mockResolvedValue({
      threads: [thread, { ...thread, threadId: "crowdin:7:10:task_comment:2", item: null }],
    });
    const summary = { total: 0, open: 0, resolved: 0, byKind: {} };

    const report = await pullProviderReviewForJob({
      ...project,
      externalJobId: "10",
      content: {
        externalJobId: "10",
        targetLocales: ["fr"],
        units: [{ externalStringId: "5", key: "title", sourceText: "Hello", translations: [] }],
      },
      previousReport: {
        threads: [
          { ...thread, item: null, state: "open" },
          { ...thread, item: null, threadId: "old", updatedAt: null },
        ],
        summary,
      },
    });

    expect(report.threads.map(({ threadId, state, item }) => ({ threadId, state, item }))).toEqual([
      {
        threadId: "crowdin:7:10:issue:1",
        state: "resolved",
        item: { externalStringId: "5", key: "title", locale: "fr", field: "target" },
      },
      { threadId: "crowdin:7:10:task_comment:2", state: "resolved", item: null },
      { threadId: "old", state: "resolved", item: null },
    ]);
  });
});
