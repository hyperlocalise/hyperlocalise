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
import { describe, expect, it } from "vite-plus/test";

import { isErr, isOk } from "@/lib/primitives/result/results";

import { expandJobTemplate, type ExpandJobTemplateInput } from "./expand-job-template";
import type { JobTemplateStep } from "./job-template-types";

const editor = { mode: "direct", workosUserId: "user_editor" } as const;
const proofreader = { mode: "direct", workosUserId: "user_proofreader" } as const;

function input(overrides: Partial<ExpandJobTemplateInput> = {}): ExpandJobTemplateInput {
  let next = 0;
  return {
    template: {
      id: "tpl_1",
      revision: 3,
      head: "none",
      steps: [
        { id: "pe", step: "post_edit", assignment: editor, dueInHours: 24 },
        { id: "pr", step: "proofread", assignment: proofreader, differentReviewer: "all_earlier" },
      ],
    },
    sourceFileIds: ["file_a", "file_b"],
    targetLocales: ["fr-FR", "de-DE"],
    now: new Date("2026-12-07T00:00:00.000Z"),
    newChainId: () => `chain_${(next += 1)}`,
    ...overrides,
  };
}

describe("expandJobTemplate", () => {
  it("makes one chain per file and language, with each step's due date and metadata", () => {
    const result = expandJobTemplate(input({ dueAt: new Date("2026-12-10T00:00:00.000Z") }));
    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    expect(result.value.aiHead).toBe(false);
    expect(result.value.jobCount).toBe(8);
    expect(
      result.value.chains.map((chain) => [chain.sourceFileId, chain.targetLocale, chain.chainId]),
    ).toEqual([
      ["file_a", "fr-FR", "chain_1"],
      ["file_a", "de-DE", "chain_2"],
      ["file_b", "fr-FR", "chain_3"],
      ["file_b", "de-DE", "chain_4"],
    ]);
    const [edit, proofread] = result.value.chains[0].steps;
    expect(edit).toMatchObject({
      stepId: "pe",
      step: "edit",
      dueAt: new Date("2026-12-08T00:00:00.000Z"),
      // Nothing comes before the first step, so there is nobody to rule out.
      differentReviewer: "none",
      metadata: {
        jobTemplateId: "tpl_1",
        jobTemplateRevision: "3",
        jobTemplateStepId: "pe",
        jobChainId: "chain_1",
      },
    });
    // The apply's due date goes on the last step.
    expect(proofread).toMatchObject({
      stepId: "pr",
      step: "proofread",
      dueAt: new Date("2026-12-10T00:00:00.000Z"),
      differentReviewer: "all_earlier",
    });
  });

  it("counts one AI job per file for a template that starts with AI translation", () => {
    const template = { ...input().template, head: "ai_translate" as const };
    const result = expandJobTemplate(input({ template }));
    expect(isOk(result) && result.value.jobCount).toBe(10);
    expect(isOk(result) && result.value.aiHead).toBe(true);

    const after = expandJobTemplate(input({ template, after: "job_1" }));
    expect(isErr(after) && after.error.code).toBe("job_template_after_with_ai_head");
  });

  it("asks who does an at_apply step, and takes who the apply names", () => {
    const steps: JobTemplateStep[] = [
      { id: "pe", step: "post_edit", assignment: { mode: "at_apply" } },
    ];
    const template = { ...input().template, steps };
    const missing = expandJobTemplate(input({ template }));
    expect(isErr(missing) && missing.error).toMatchObject({
      code: "job_template_assignment_required",
      details: { stepId: "pe" },
    });

    const given = expandJobTemplate(
      input({ template, overrides: { pe: { assignment: { mode: "unassigned" } } } }),
    );
    expect(isOk(given) && given.value.chains[0].steps[0].assignment).toEqual({
      mode: "unassigned",
    });

    const unknown = expandJobTemplate(
      input({ template, overrides: { qa: { assignment: { mode: "unassigned" } } } }),
    );
    expect(isErr(unknown) && unknown.error.code).toBe("job_template_unknown_step");
  });

  it("refuses the same person for a later step that rules them out", () => {
    const steps: JobTemplateStep[] = [
      { id: "pe", step: "post_edit", assignment: editor },
      { id: "pr1", step: "proofread", assignment: proofreader, differentReviewer: "previous" },
      { id: "pr2", step: "proofread", assignment: editor, differentReviewer: "previous" },
    ];
    // pr2 only rules out pr1's proofreader, so the editor may do it.
    expect(isOk(expandJobTemplate(input({ template: { ...input().template, steps } })))).toBe(true);

    steps[2] = { ...steps[2], differentReviewer: "all_earlier" };
    const result = expandJobTemplate(input({ template: { ...input().template, steps } }));
    expect(isErr(result) && result.error).toMatchObject({
      code: "job_template_same_assignee",
      details: { stepId: "pr2" },
    });
  });

  it("starts each chain with a person's translate task", () => {
    const steps: JobTemplateStep[] = [
      { id: "tr", step: "translate", assignment: editor },
      { id: "pr", step: "proofread", assignment: proofreader, differentReviewer: "previous" },
    ];
    const template = { ...input().template, steps };
    const result = expandJobTemplate(input({ template }));
    expect(isOk(result) && result.value.chains[0].steps.map((step) => step.step)).toEqual([
      "translate",
      "proofread",
    ]);

    // A translate task never comes after another job.
    const after = expandJobTemplate(input({ template, after: "job_1" }));
    expect(isErr(after) && after.error.code).toBe("job_template_after_with_translate_step");
  });

  it("refuses a saved template with a translate step out of place", () => {
    const later: JobTemplateStep[] = [
      { id: "pe", step: "post_edit", assignment: editor },
      { id: "tr", step: "translate", assignment: proofreader },
    ];
    const notFirst = expandJobTemplate(input({ template: { ...input().template, steps: later } }));
    expect(isErr(notFirst) && notFirst.error.code).toBe("invalid_job_template_step_order");

    const withAi = expandJobTemplate(
      input({
        template: {
          ...input().template,
          head: "ai_translate",
          steps: [{ id: "tr", step: "translate", assignment: editor }],
        },
      }),
    );
    expect(isErr(withAi) && withAi.error.code).toBe("invalid_job_template_step_order");
  });

  it("refuses an apply that would make more jobs than the hourly rate", () => {
    const result = expandJobTemplate(
      input({
        sourceFileIds: Array.from({ length: 100 }, (_, index) => `file_${index}`),
        targetLocales: ["fr-FR", "de-DE", "ja-JP"],
      }),
    );
    expect(isErr(result) && result.error).toMatchObject({
      code: "job_template_too_many_jobs",
      details: { jobCount: 600, limit: 120 },
    });
  });
});
