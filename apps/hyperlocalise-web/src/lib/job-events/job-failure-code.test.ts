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

import { FAILURE_CAUSES } from "./failure-cause";

import { jobFailureCodeMessage } from "@/packages/jobs/following-jobs/job-failure-code";
import { jobFailureCodeMessages } from "@/packages/jobs/following-jobs/job-failure-code.messages";

describe("jobFailureCodeMessage", () => {
  it("maps workflow failure codes to plain-language reasons", () => {
    expect(jobFailureCodeMessage("sandbox_timeout")).toBe(jobFailureCodeMessages.timedOut);
    expect(jobFailureCodeMessage("ai_credit_exhausted")).toBe(
      jobFailureCodeMessages.creditsExhausted,
    );
    expect(jobFailureCodeMessage("parse_failed")).toBe(jobFailureCodeMessages.sourceFileInvalid);
    expect(jobFailureCodeMessage("project_write_back_failed")).toBe(
      jobFailureCodeMessages.projectWriteBackFailed,
    );
  });

  it("does not suggest a retry when the provider refused the workspace's key", () => {
    expect(jobFailureCodeMessage("provider_key_rejected")).toBe(
      jobFailureCodeMessages.providerKeyRejected,
    );
  });

  it("says that the credit does not cover a Lara Think job", () => {
    expect(jobFailureCodeMessage("ai_credit_too_low")).toBe(jobFailureCodeMessages.creditTooLow);
  });

  it("names why the Go workers' strings failed", () => {
    expect(jobFailureCodeMessage("model_unavailable")).toBe(
      jobFailureCodeMessages.modelUnavailable,
    );
    expect(jobFailureCodeMessage("validation_failed")).toBe(
      jobFailureCodeMessages.validationFailed,
    );
    expect(jobFailureCodeMessage("output_assembly_failed")).toBe(
      jobFailureCodeMessages.outputAssemblyFailed,
    );
  });

  it.each([
    "video_localization_failed",
    "video_duration_unreadable",
    "video_duration_unsupported",
    "video_edit_region_blocked",
    "video_model_unavailable",
  ])("has a reason for a video that failed with %s", (code) => {
    expect(jobFailureCodeMessage(code)).not.toBeNull();
  });

  it.each(FAILURE_CAUSES)("has a reason for %s", (cause) => {
    expect(jobFailureCodeMessage(cause)).not.toBeNull();
  });

  it("returns null for unknown or missing codes so the recorded message is used", () => {
    expect(jobFailureCodeMessage("something_new")).toBeNull();
    expect(jobFailureCodeMessage(null)).toBeNull();
  });
});
