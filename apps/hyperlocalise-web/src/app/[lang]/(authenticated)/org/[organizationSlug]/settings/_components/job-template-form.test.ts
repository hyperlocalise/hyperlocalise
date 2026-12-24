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

import type { JobTemplateRecord } from "@/lib/projects/job-templates/job-template-types";

import {
  createJobTemplatePreset,
  jobTemplateFormFromRecord,
  moveStep,
  newStepDraft,
  nextStepId,
  toJobTemplateBody,
} from "./job-template-form";

describe("job template form", () => {
  it("starts MTPE with AI translation, post-edit and an independent proofread", () => {
    const result = toJobTemplateBody(createJobTemplatePreset("mtpe", "MTPE"));
    expect(result).toEqual({
      ok: true,
      body: {
        name: "MTPE",
        description: "",
        head: "ai_translate",
        steps: [
          {
            id: "pe",
            step: "post_edit",
            assignment: { mode: "at_apply" },
            differentReviewer: "none",
          },
          {
            id: "pr",
            step: "proofread",
            assignment: { mode: "at_apply" },
            differentReviewer: "all_earlier",
          },
        ],
      },
    });
  });

  it("starts TEP the same way without AI translation", () => {
    const result = toJobTemplateBody(createJobTemplatePreset("tep", "TEP"));
    expect(result.ok && result.body.head).toBe("none");
    expect(result.ok && result.body.steps.map((step) => step.step)).toEqual([
      "post_edit",
      "proofread",
    ]);
  });

  it("starts a two-step review with AI translation and two proofreads by different people", () => {
    const titles = { first: "First review", second: "Second review" };
    const values = createJobTemplatePreset("two_step_review", "Two-step review", titles);
    expect(toJobTemplateBody(values)).toEqual({
      ok: true,
      body: {
        name: "Two-step review",
        description: "",
        head: "ai_translate",
        steps: [
          {
            id: "pr",
            step: "proofread",
            title: "First review",
            assignment: { mode: "at_apply" },
            differentReviewer: "none",
          },
          {
            id: "pr_2",
            step: "proofread",
            title: "Second review",
            assignment: { mode: "at_apply" },
            differentReviewer: "all_earlier",
          },
        ],
      },
    });
    // For a translation by a person, the same two reviews come after a translate step.
    const byPerson = {
      ...values,
      startWithAi: false,
      steps: [newStepDraft("translate", []), ...values.steps],
    };
    const saved = toJobTemplateBody(byPerson);
    expect(saved.ok && saved.body.steps.map((step) => step.differentReviewer)).toEqual([
      "none",
      "all_earlier",
      "all_earlier",
    ]);
  });

  it("gives each new step its own id", () => {
    expect(nextStepId("post_edit", [])).toBe("pe");
    expect(nextStepId("post_edit", [{ id: "pe" }, { id: "pe_2" }])).toBe("pe_3");
    expect(nextStepId("proofread", [{ id: "pe" }])).toBe("pr");
  });

  it("moves steps up and down within the list", () => {
    const first = newStepDraft("post_edit", []);
    const second = newStepDraft("proofread", [first]);
    expect(moveStep([first, second], second.key, -1).map((step) => step.id)).toEqual(["pr", "pe"]);
    expect(moveStep([first, second], first.key, -1).map((step) => step.id)).toEqual(["pe", "pr"]);
    expect(moveStep([first, second], second.key, 1).map((step) => step.id)).toEqual(["pe", "pr"]);
  });

  it("clears different reviewer on whichever step ends up first", () => {
    const values = createJobTemplatePreset("tep", "TEP");
    values.steps = moveStep(values.steps, values.steps[1].key, -1);
    const result = toJobTemplateBody(values);
    expect(result.ok && result.body.steps[0]).toMatchObject({
      id: "pr",
      differentReviewer: "none",
    });
  });

  it("reports missing names, people and bad hours per step", () => {
    const values = createJobTemplatePreset("tep", "  ");
    values.steps[0] = {
      ...values.steps[0],
      assignment: { ...values.steps[0].assignment, mode: "direct" },
      dueInHours: "1.5",
    };
    values.steps[1] = {
      ...values.steps[1],
      assignment: { ...values.steps[1].assignment, mode: "claim" },
      claimWithinHours: "0",
    };
    const result = toJobTemplateBody(values);
    expect(result).toEqual({
      ok: false,
      errors: {
        name: "required",
        stepErrors: {
          [values.steps[0].key]: { assignment: "person_required", dueInHours: "invalid" },
          [values.steps[1].key]: { assignment: "audience_required", claimWithinHours: "invalid" },
        },
      },
    });
  });

  it("takes a translate step only first, in a template that does not start with AI", () => {
    const values = createJobTemplatePreset("blank", "TP");
    const translate = newStepDraft("translate", []);
    expect(translate.id).toBe("tr");
    values.steps = [translate, newStepDraft("proofread", [translate])];
    const saved = toJobTemplateBody(values);
    expect(saved.ok && saved.body.steps.map((step) => step.step)).toEqual([
      "translate",
      "proofread",
    ]);

    expect(toJobTemplateBody({ ...values, startWithAi: true })).toEqual({
      ok: false,
      errors: { steps: "translate_order" },
    });
    expect(toJobTemplateBody({ ...values, steps: [...values.steps].reverse() })).toEqual({
      ok: false,
      errors: { steps: "translate_order" },
    });
  });

  it("asks for at least one step", () => {
    const values = createJobTemplatePreset("blank", "Empty");
    values.steps = [];
    expect(toJobTemplateBody(values)).toEqual({ ok: false, errors: { steps: "required" } });
  });

  it("loads a saved template and saves it back unchanged", () => {
    const record: JobTemplateRecord = {
      id: "tmpl_1",
      name: "Agency",
      description: "Vendor review",
      revision: 4,
      head: "none",
      steps: [
        {
          id: "edit",
          step: "post_edit",
          title: "Edit",
          assignment: { mode: "direct", workosUserId: "user_mina" },
          dueInHours: 24,
          differentReviewer: "none",
        },
        {
          id: "review",
          step: "proofread",
          assignment: {
            mode: "claim",
            audience: [{ kind: "team", teamId: "7d9f3c2e-0b8a-4a35-9d7e-1f2a3b4c5d6e" }],
          },
          differentReviewer: "previous",
          claimWithinHours: 8,
        },
      ],
      archivedAt: null,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
    expect(toJobTemplateBody(jobTemplateFormFromRecord(record))).toEqual({
      ok: true,
      body: {
        name: record.name,
        description: record.description,
        head: record.head,
        steps: record.steps,
      },
    });
  });
});
