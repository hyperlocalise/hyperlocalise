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

import { groupRelatedJobs } from "@/packages/jobs/tracking-jobs/my-jobs-sections";

import type { JobRow } from "./job-row";
import { myJobFacts, stripDefaultTitleTimestamp } from "./my-job-facts";

const NOW = Date.parse("2026-12-02T12:00:00.000Z");

function iso(offsetMs: number) {
  return new Date(NOW + offsetMs).toISOString();
}

function job(overrides: Partial<JobRow> & { id: string }): JobRow {
  return {
    projectId: "project_1",
    projectName: "Website",
    createdByUserId: "user_1",
    kind: "translation",
    type: "file",
    status: "queued",
    createdAt: iso(-60_000),
    updatedAt: iso(-60_000),
    completedAt: null,
    workflowRunId: null,
    lastError: null,
    inputPayload: {},
    outcomeKind: null,
    outcomePayload: null,
    reviewCriteria: null,
    reviewTargetLocale: null,
    syncConnectorKind: null,
    syncDirection: null,
    assetType: null,
    assetOperation: null,
    externalProviderKind: null,
    externalTaskId: null,
    externalStatus: null,
    externalTitle: null,
    externalDueDate: null,
    externalTargetLocales: null,
    externalAssignedUsers: null,
    externalSyncState: null,
    ...overrides,
  };
}

describe("rows of jobs for one file", () => {
  const task = (id: string, locale: string, title: string, step: "edit" | "proofread") =>
    job({
      id,
      kind: "proofread",
      status: "succeeded",
      inputPayload: {
        sourceFileId: "file_1",
        targetLocales: [locale],
        metadata: { title, workflowTaskStep: step },
      },
    });
  const rows = (jobs: JobRow[]) =>
    groupRelatedJobs(jobs.map((item) => ({ ...item, ...myJobFacts(item) }))).map((item) =>
      item.jobs.map(({ id }) => id),
    );

  it("keeps a post-edit and a proofread of one file apart", () => {
    expect(
      rows([
        task("edit-it", "it-IT", "Post-edit: home.json · 2026-12-02 11:58", "edit"),
        task("proof-it", "it-IT", "Proofread: home.json · 2026-12-02 11:58", "proofread"),
        task("edit-es", "es-ES", "Post-edit: home.json · 2026-12-02 11:59", "edit"),
        task("proof-es", "es-ES", "Proofread: home.json · 2026-12-02 11:59", "proofread"),
      ]),
    ).toEqual([
      ["edit-it", "edit-es"],
      ["proof-it", "proof-es"],
    ]);
  });

  it("keeps steps of the same kind with other titles apart", () => {
    expect(
      rows([
        task("first", "it-IT", "Proofread: home.json", "proofread"),
        task("second", "es-ES", "Final check: home.json", "proofread"),
      ]),
    ).toEqual([["first"], ["second"]]);
  });

  it("keeps jobs owned by different people, or from a provider, apart", () => {
    const file = (id: string, locale: string, overrides: Partial<JobRow>) =>
      job({
        id,
        inputPayload: { sourceFileId: "file_1", targetLocales: [locale] },
        ...overrides,
      });
    expect(rows([file("a", "it-IT", {}), file("b", "es-ES", {})])).toEqual([["a", "b"]]);
    expect(
      rows([
        file("a", "it-IT", { ownerUserId: "user_a" }),
        file("b", "es-ES", { ownerUserId: "user_b" }),
      ]),
    ).toHaveLength(2);
    expect(
      rows([
        file("a", "it-IT", { externalProviderKind: "crowdin" }),
        file("b", "es-ES", { externalProviderKind: "crowdin" }),
      ]),
    ).toHaveLength(2);
  });
});

describe("myJobFacts", () => {
  it("says that a queued task waits for the step before it", () => {
    const waiting = { ...job({ id: "w" }), afterJobId: "job_before" };
    expect(myJobFacts(waiting).isWaiting).toBe(true);
    expect(myJobFacts(job({ id: "q" })).isWaiting).toBe(false);
  });

  it("reads the provider's due date and the languages", () => {
    expect(
      myJobFacts(
        job({
          id: "ext",
          dueAt: iso(1),
          externalDueDate: iso(2),
          externalTargetLocales: ["fr-FR"],
        }),
      ),
    ).toMatchObject({ dueDate: iso(2), locales: ["fr-FR"] });
  });
});

describe("stripDefaultTitleTimestamp", () => {
  it("drops the generated time and keeps other titles", () => {
    expect(stripDefaultTitleTimestamp("en-US.json · 2026-11-28 11:03")).toBe("en-US.json");
    expect(stripDefaultTitleTimestamp("Homepage launch")).toBe("Homepage launch");
  });
});
