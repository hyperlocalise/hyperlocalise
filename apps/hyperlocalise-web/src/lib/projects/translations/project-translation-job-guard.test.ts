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

import { changedSinceJobStarted, findTranslationSnapshot } from "./project-translation-job-guard";

const startedAt = new Date("2026-12-21T10:00:00Z");
const before = new Date("2026-12-21T09:00:00Z");
const after = new Date("2026-12-21T11:00:00Z");
const job = { jobId: "job-1", startedAt };

describe("changedSinceJobStarted", () => {
  it("protects a person's save made after the job started", () => {
    expect(
      changedSinceJobStarted(
        { updatedAt: after, provenance: "manual", sourceJobId: null, status: "draft" },
        job,
      ),
    ).toBe(true);
  });

  it("protects a person's edit on top of this job's own text", () => {
    expect(
      changedSinceJobStarted(
        { updatedAt: after, provenance: "manual", sourceJobId: "job-1", status: "draft" },
        job,
      ),
    ).toBe(true);
  });

  it("protects another job's newer text", () => {
    expect(
      changedSinceJobStarted(
        {
          updatedAt: after,
          provenance: "translation_job",
          sourceJobId: "job-2",
          status: "needs_review",
        },
        job,
      ),
    ).toBe(true);
  });

  it("lets the job rewrite its own earlier text, as a retried batch does", () => {
    expect(
      changedSinceJobStarted(
        {
          updatedAt: after,
          provenance: "translation_job",
          sourceJobId: "job-1",
          status: "needs_review",
        },
        job,
      ),
    ).toBe(false);
  });

  it("protects a person's review of this job's text, such as a rejection", () => {
    for (const status of ["rejected", "draft"]) {
      expect(
        changedSinceJobStarted(
          { updatedAt: after, provenance: "translation_job", sourceJobId: "job-1", status },
          job,
        ),
      ).toBe(true);
    }
  });

  it("lets the job write over text from before it started, a missing row, or an unknown start", () => {
    const old = { updatedAt: before, provenance: "manual", sourceJobId: null, status: "draft" };
    expect(changedSinceJobStarted(old, job)).toBe(false);
    expect(changedSinceJobStarted(undefined, job)).toBe(false);
    expect(
      changedSinceJobStarted({ ...old, updatedAt: after }, { jobId: "job-1", startedAt: null }),
    ).toBe(false);
  });
});

describe("findTranslationSnapshot", () => {
  it("finds a key's row in a locale, ignoring the key id's case", () => {
    const rows = new Map([
      ["t1", { translationKeyId: "ABC", targetLocale: "fr" }],
      ["t2", { translationKeyId: "abc", targetLocale: "de" }],
    ]);
    expect(findTranslationSnapshot(rows, "abc", "fr")).toBe(rows.get("t1"));
    expect(findTranslationSnapshot(rows, "abc", "es")).toBeUndefined();
  });
});
