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

import { isMarkableTask, isWaitingTask, personTaskStep } from "./person-task";

describe("person-task", () => {
  it("marks open translate, post-edit and proofread tasks, not AI, agent or finished ones", () => {
    const open = { kind: "proofread", status: "waiting_for_review" };
    expect(isMarkableTask({ ...open, assigneeType: "user" })).toBe(true);
    expect(isMarkableTask(open)).toBe(true);
    expect(isMarkableTask({ ...open, assigneeType: "agent" })).toBe(false);
    expect(isMarkableTask({ ...open, status: "queued" })).toBe(false);
    const translate = {
      kind: "translation",
      status: "waiting_for_review",
      assigneeType: "user",
      inputPayload: { metadata: { workflowTaskStep: "translate" } },
    };
    expect(isMarkableTask(translate)).toBe(true);
    expect(isMarkableTask({ ...translate, status: "running" })).toBe(false);
    expect(isMarkableTask({ ...translate, assigneeType: "agent" })).toBe(false);
    // An AI translation job stores no step.
    expect(isMarkableTask({ ...translate, inputPayload: { metadata: {} } })).toBe(false);
  });

  it("names the step of a task for people", () => {
    const proofread = { kind: "proofread", assigneeType: "user" };
    expect(personTaskStep({ ...proofread, workflowTaskStep: "edit" })).toBe("edit");
    expect(personTaskStep({ ...proofread, workflowTaskStep: "proofread" })).toBe("proofread");
    // A proofread task made in the app, or one made of chosen strings, stores no step.
    expect(personTaskStep({ kind: "proofread", workflowTaskStep: null })).toBe("proofread");
    expect(
      personTaskStep({ kind: "translation", assigneeType: "user", workflowTaskStep: "translate" }),
    ).toBe("translate");
    expect(personTaskStep({ kind: "translation", workflowTaskStep: null })).toBeNull();
    expect(
      personTaskStep({ kind: "proofread", assigneeType: "agent", workflowTaskStep: "edit" }),
    ).toBeNull();
  });

  it("calls a queued task that comes after another job waiting", () => {
    expect(isWaitingTask({ status: "queued", afterJobId: "job_1" })).toBe(true);
    expect(isWaitingTask({ status: "waiting_for_review", afterJobId: "job_1" })).toBe(false);
    expect(isWaitingTask({ status: "queued", afterJobId: null })).toBe(false);
    expect(isWaitingTask({ status: "queued" })).toBe(false);
  });
});
