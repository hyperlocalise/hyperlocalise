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

import { emptyAssignmentDraft } from "@/lib/projects/job-templates/job-template-assignment-draft";

import {
  atApplySteps,
  buildApplyBody,
  defaultTemplateId,
  humanStepsAvailable,
  humanStepsMode,
  initialAtApplyDrafts,
  startsWithTranslateStep,
  stepOverrides,
  templateJobCount,
  totalPlannedJobCount,
  type CreateJobHumanStepsTemplate,
} from "./create-job-human-steps";

const mtpe: CreateJobHumanStepsTemplate = {
  id: "tmpl_mtpe",
  name: "MTPE",
  revision: 3,
  head: "ai_translate",
  steps: [
    { id: "pe", step: "post_edit", assignment: { mode: "at_apply" } },
    {
      id: "pr",
      step: "proofread",
      assignment: { mode: "direct", workosUserId: "user_omar" },
      differentReviewer: "all_earlier",
    },
  ],
};

const tep: CreateJobHumanStepsTemplate = { ...mtpe, id: "tmpl_tep", head: "none" };

describe("create job human steps", () => {
  it("applies only an AI-first template, and adds a plain one after the dialog's job", () => {
    expect(humanStepsMode(null)).toBe("none");
    expect(humanStepsMode(mtpe)).toBe("apply_only");
    expect(humanStepsMode(tep)).toBe("create_then_apply");
  });

  it("applies only a template that starts with a person translating", () => {
    const tp: CreateJobHumanStepsTemplate = {
      ...tep,
      steps: [{ id: "tr", step: "translate", assignment: { mode: "unassigned" } }, ...tep.steps],
    };
    expect(startsWithTranslateStep(tp)).toBe(true);
    expect(startsWithTranslateStep(tep)).toBe(false);
    expect(humanStepsMode(tp)).toBe("apply_only");
  });

  it("is offered for whole files of native projects only", () => {
    expect(humanStepsAvailable({ isProviderProject: false, scope: "all" })).toBe(true);
    expect(humanStepsAvailable({ isProviderProject: false, scope: "untranslated" })).toBe(false);
    expect(humanStepsAvailable({ isProviderProject: true, scope: "all" })).toBe(false);
  });

  it("asks only for the steps chosen when applying", () => {
    expect(atApplySteps(mtpe).map((step) => step.id)).toEqual(["pe"]);
    expect(initialAtApplyDrafts(mtpe)).toEqual({ pe: emptyAssignmentDraft("unassigned") });
    expect(initialAtApplyDrafts(null)).toEqual({});
  });

  it("builds the step overrides, or says which step is incomplete", () => {
    expect(stepOverrides(mtpe, initialAtApplyDrafts(mtpe))).toEqual({
      ok: true,
      steps: { pe: { assignment: { mode: "unassigned" } } },
    });
    expect(stepOverrides(mtpe, { pe: emptyAssignmentDraft("direct") })).toEqual({
      ok: false,
      errors: { pe: "person_required" },
    });
    expect(
      stepOverrides(mtpe, {
        pe: { ...emptyAssignmentDraft("direct"), workosUserId: "user_mina" },
      }),
    ).toEqual({
      ok: true,
      steps: { pe: { assignment: { mode: "direct", workosUserId: "user_mina" } } },
    });
  });

  it("pins the revision and leaves out empty fields in the apply body", () => {
    expect(
      buildApplyBody({
        template: tep,
        projectId: "project_1",
        sourceFileIds: ["file_a"],
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        steps: {},
      }),
    ).toEqual({
      projectId: "project_1",
      sourceFileIds: ["file_a"],
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      revision: 3,
    });
    expect(
      buildApplyBody({
        template: tep,
        projectId: "project_1",
        sourceFileIds: ["file_a"],
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        steps: { pe: { assignment: { mode: "unassigned" } } },
        dueAt: "2026-12-10T12:59:59.000Z",
        after: "job_1",
      }),
    ).toMatchObject({
      after: "job_1",
      dueAt: "2026-12-10T12:59:59.000Z",
      steps: { pe: { assignment: { mode: "unassigned" } } },
    });
  });

  it("counts the template's jobs and the dialog's together", () => {
    expect(templateJobCount(mtpe, 2, 3)).toBe(2 * 3 * 2 + 2);
    expect(templateJobCount(tep, 2, 3)).toBe(12);
    expect(templateJobCount(tep, 0, 3)).toBe(0);
    const counts = { dialogJobCount: 2, fileCount: 2, localeCount: 3 };
    expect(totalPlannedJobCount({ template: null, ...counts })).toBe(2);
    expect(totalPlannedJobCount({ template: mtpe, ...counts })).toBe(14);
    expect(totalPlannedJobCount({ template: tep, ...counts })).toBe(14);
  });

  it("preselects the project's default only while it is listed", () => {
    expect(defaultTemplateId([{ id: "tmpl_tep" }], "tmpl_tep")).toBe("tmpl_tep");
    expect(defaultTemplateId([{ id: "tmpl_tep" }], "tmpl_gone")).toBeNull();
    expect(defaultTemplateId([{ id: "tmpl_tep" }], null)).toBeNull();
  });
});
