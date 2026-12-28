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

import { qualityCheckHref, readSampledJobId } from "./quality-sample-job";

describe("readSampledJobId", () => {
  it("knows a quality check from other jobs", () => {
    const reviewConfig = { sampleOfJobId: "job_1" };
    expect(readSampledJobId({ kind: "review", reviewConfig })).toBe("job_1");
    expect(readSampledJobId({ kind: "proofread", reviewConfig })).toBeNull();
    expect(readSampledJobId({ kind: "review", reviewConfig: { sampleOfJobId: "" } })).toBeNull();
    expect(readSampledJobId({ kind: "review", reviewConfig: null })).toBeNull();
  });
});

describe("qualityCheckHref", () => {
  it("is the check's own page in its project", () => {
    expect(qualityCheckHref("acme", "project_1", "job_2")).toBe(
      "/org/acme/projects/project_1/jobs/job_2/quality-check",
    );
    expect(qualityCheckHref("acme", null, "job_2")).toBeNull();
  });
});
