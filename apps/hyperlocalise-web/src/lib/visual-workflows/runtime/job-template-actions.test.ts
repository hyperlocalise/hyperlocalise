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
import { describe, expect, it, vi } from "vite-plus/test";

import { err, ok } from "@/lib/primitives/result/results";
import type { ApplyJobTemplateResult } from "@/lib/projects/job-templates/apply-job-template";

import { NODE_CONTRACTS } from "../catalog/node-contracts";
import {
  isRepeatableVisualWorkflowAction,
  isExternalVisualWorkflowNode,
} from "../validation/retry-idempotency";
import { isMockable } from "../editor/visual-workflow-test-data";
import {
  runApplyJobTemplateAction,
  type ApplyJobTemplateActionDeps,
  type ApplyJobTemplateActionInput,
} from "./job-template-actions";

const TEAM_ID = "6f0c1d9e-1c2b-4a43-9d8f-2b1f9c0e7a11";

const application: Omit<ApplyJobTemplateResult, "replayed"> = {
  template: { id: "tpl_1", revision: 2 },
  jobCount: 4,
  chains: ["fr-FR", "de-DE"].map((targetLocale) => ({
    chainId: `chain_${targetLocale}`,
    sourceFileId: "file_1",
    targetLocale,
    jobs: [
      { id: `pe_${targetLocale}`, stepId: "pe", kind: "proofread", status: "queued", after: null },
      {
        id: `pr_${targetLocale}`,
        stepId: "pr",
        kind: "proofread",
        status: "queued",
        after: `pe_${targetLocale}`,
      },
    ],
  })),
};

function deps(overrides: Partial<ApplyJobTemplateActionDeps> = {}) {
  const applyJobTemplate = vi.fn<ApplyJobTemplateActionDeps["applyJobTemplate"]>(async () =>
    ok({ ...application, replayed: false }),
  );
  const findApplication = vi.fn<ApplyJobTemplateActionDeps["findApplication"]>(async () => null);
  return {
    applyJobTemplate,
    findApplication,
    createJobQueue: () => ({ send: vi.fn() }) as never,
    ...overrides,
  };
}

const base: ApplyJobTemplateActionInput = {
  organizationId: "org_1",
  idempotencyKey: "run_1/apply_job_template/-1",
  templateId: "tpl_1",
  templateRevision: 2,
  projectId: "proj_1",
  sourceFileIds: "file_1",
  targetLocales: "fr-FR, de-DE",
  trigger: {},
  nodes: {},
};

describe("runApplyJobTemplateAction", () => {
  it("applies the pinned revision under the step's key and reports every chain", async () => {
    const mocks = deps();
    const result = await runApplyJobTemplateAction(
      {
        ...base,
        visualWorkflowId: "workflow_1",
        afterJobId: ["job_ai"],
        dueAt: "2026-12-20T17:00:00Z",
        stepAssignments: {
          pe: {
            assignmentMode: "claim",
            assignTo: [{ id: "r", kind: "team", value: TEAM_ID, roles: ["translator"] }],
          },
          pr: { assignmentMode: "direct", assigneeWorkosUserId: "user_b" },
        },
      },
      mocks,
    );
    expect(mocks.findApplication).toHaveBeenCalledWith({
      organizationId: "org_1",
      idempotencyKey: "visual-workflow:run_1/apply_job_template/-1",
    });
    expect(mocks.applyJobTemplate).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: "org_1",
        templateId: "tpl_1",
        idempotencyKey: "visual-workflow:run_1/apply_job_template/-1",
        visualWorkflowId: "workflow_1",
        body: {
          projectId: "proj_1",
          sourceFileIds: ["file_1"],
          targetLocales: ["fr-FR", "de-DE"],
          after: "job_ai",
          dueAt: "2026-12-20T17:00:00.000Z",
          revision: 2,
          steps: {
            pe: {
              assignment: {
                mode: "claim",
                audience: [{ kind: "team", teamId: TEAM_ID, roles: ["translator"] }],
              },
            },
            pr: { assignment: { mode: "direct", workosUserId: "user_b" } },
          },
        },
      }),
    );
    expect(result).toEqual({
      ok: true,
      output: {
        chains: [
          {
            chainId: "chain_fr-FR",
            sourceFileId: "file_1",
            targetLocale: "fr-FR",
            jobIds: ["pe_fr-FR", "pr_fr-FR"],
            jobs: [
              { jobId: "pe_fr-FR", stepId: "pe", status: "queued" },
              { jobId: "pr_fr-FR", stepId: "pr", status: "queued" },
            ],
          },
          {
            chainId: "chain_de-DE",
            sourceFileId: "file_1",
            targetLocale: "de-DE",
            jobIds: ["pe_de-DE", "pr_de-DE"],
            jobs: [
              { jobId: "pe_de-DE", stepId: "pe", status: "queued" },
              { jobId: "pr_de-DE", stepId: "pr", status: "queued" },
            ],
          },
        ],
        firstJobIds: ["pe_fr-FR", "pe_de-DE"],
        lastJobIds: ["pr_fr-FR", "pr_de-DE"],
        jobCount: 4,
        templateRevision: 2,
      },
    });
  });

  it("returns an earlier try's chains without applying again", async () => {
    const mocks = deps({ findApplication: vi.fn(async () => application) });
    const result = await runApplyJobTemplateAction({ ...base, dueAt: "+3d" }, mocks);
    expect(mocks.applyJobTemplate).not.toHaveBeenCalled();
    expect(result.ok && result.output.lastJobIds).toEqual(["pr_fr-FR", "pr_de-DE"]);
  });

  it("passes on a revision conflict instead of applying a changed template", async () => {
    const mocks = deps({
      applyJobTemplate: vi.fn<ApplyJobTemplateActionDeps["applyJobTemplate"]>(async () =>
        err({
          code: "job_template_revision_conflict",
          message: "The job template changed since this was set up.",
          details: { revision: 3 },
        }),
      ),
    });
    const result = await runApplyJobTemplateAction(base, mocks);
    expect(result).toMatchObject({
      ok: false,
      error: { code: "job_template_revision_conflict", details: { revision: 3 } },
    });
  });

  it("stops before applying when settings are missing or unreadable", async () => {
    const mocks = deps();
    await expect(
      runApplyJobTemplateAction({ ...base, templateId: "" }, mocks),
    ).resolves.toMatchObject({ ok: false, error: { code: "missing_job_template" } });
    await expect(
      runApplyJobTemplateAction({ ...base, sourceFileIds: "" }, mocks),
    ).resolves.toMatchObject({ ok: false, error: { code: "missing_task_config" } });
    await expect(
      runApplyJobTemplateAction({ ...base, afterJobId: ["job_a", "job_b"] }, mocks),
    ).resolves.toMatchObject({ ok: false, error: { code: "after_job_ambiguous" } });
    await expect(
      runApplyJobTemplateAction({ ...base, dueAt: "next week" }, mocks),
    ).resolves.toMatchObject({ ok: false, error: { code: "invalid_due_date" } });
    await expect(
      runApplyJobTemplateAction(
        { ...base, stepAssignments: { pr: { assignmentMode: "claim", assignTo: [] } } },
        mocks,
      ),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: "missing_task_audience", details: { stepId: "pr" } },
    });
    expect(mocks.applyJobTemplate).not.toHaveBeenCalled();
  });

  it("applies without a key outside a run", async () => {
    const mocks = deps();
    await runApplyJobTemplateAction({ ...base, idempotencyKey: undefined }, mocks);
    expect(mocks.findApplication).not.toHaveBeenCalled();
    expect(mocks.applyJobTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: undefined }),
    );
  });
});

describe("Apply job template contract", () => {
  it("declares its outputs and a mock of two chained jobs", () => {
    const contract = NODE_CONTRACTS["action.apply_job_template"];
    expect(contract.outputs.map((output) => output.path)).toEqual(
      expect.arrayContaining(["chains", "firstJobIds", "lastJobIds", "jobCount"]),
    );
    for (const output of contract.outputs.filter((entry) => !entry.optional)) {
      expect(contract.mock).toHaveProperty(output.path);
    }
    expect(contract.mock.jobCount).toBe(2);
    expect(isMockable("action.apply_job_template")).toBe(true);
  });

  it("is an external action a retry may repeat", () => {
    expect(isExternalVisualWorkflowNode("action.apply_job_template")).toBe(true);
    expect(isRepeatableVisualWorkflowAction("action.apply_job_template")).toBe(true);
  });
});
