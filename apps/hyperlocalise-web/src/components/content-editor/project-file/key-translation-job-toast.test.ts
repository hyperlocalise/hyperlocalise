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
import { createIntl } from "react-intl";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { jobFailureCodeMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-failure-code.messages";

import {
  toastKeyTranslationJobProblem,
  type FollowedKeyTranslationJob,
} from "./key-translation-job-toast";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), warning: vi.fn() } }));

const intl = createIntl({ locale: "en-US", onError: () => undefined });
const onOpenJob = vi.fn();
const show = (job: FollowedKeyTranslationJob) =>
  toastKeyTranslationJobProblem(intl, "job-1", job, onOpenJob);

describe("toastKeyTranslationJobProblem", () => {
  beforeEach(() => vi.clearAllMocks());

  it("says that the job failed and why, and stays with a link to the job", () => {
    show({
      status: "failed",
      lastError: "the AI provider rejected the request.",
      outcomePayload: { code: "key_translation_failed", cause: "model_rate_limited" },
    });

    expect(toast.error).toHaveBeenCalledExactlyOnceWith("AI translation failed", {
      id: "key-translation-job-job-1",
      description: jobFailureCodeMessages.modelRateLimited.defaultMessage,
      duration: Infinity,
      action: { label: "Open job", onClick: onOpenJob },
    });
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: "the recorded reason when no cause is known",
      job: { lastError: "the source is gone", outcomePayload: { code: "ai_credit_exhausted" } },
      description: "The source is gone",
    },
    {
      name: "the code's reason when nothing else was recorded",
      job: { lastError: null, outcomePayload: { code: "ai_credit_exhausted" } },
      description: jobFailureCodeMessages.creditsExhausted.defaultMessage,
    },
    {
      name: "no reason when none was recorded",
      job: { lastError: null, outcomePayload: null },
      description: undefined,
    },
  ])("gives $name", ({ job, description }) => {
    show({ status: "failed", ...job });
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      "AI translation failed",
      expect.objectContaining({ description }),
    );
  });

  it("counts what a partly finished job left in all languages, with the most common cause", () => {
    show({
      status: "succeeded",
      outcomePayload: {
        kind: "key_translation_result",
        stringCount: 3,
        translated: { "fr-FR": 2 },
        failed: { "fr-FR": 1, "de-DE": 3 },
        failureCounts: {
          "fr-FR": { model_timeout: 1 },
          "de-DE": { model_request_rejected: 3 },
        },
      },
    });

    expect(toast.warning).toHaveBeenCalledExactlyOnceWith(
      "AI could not finish 4 translations",
      expect.objectContaining({
        description: jobFailureCodeMessages.modelRequestRejected.defaultMessage,
        action: { label: "Open job", onClick: onOpenJob },
      }),
    );
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each<FollowedKeyTranslationJob>([
    { status: "succeeded", outcomePayload: { translated: { "fr-FR": 2 }, failed: {} } },
    { status: "succeeded", outcomePayload: { failed: { "fr-FR": 0 } } },
    { status: "succeeded", outcomePayload: null },
    { status: "cancelled", outcomePayload: null },
  ])("says nothing for $status with $outcomePayload", (job) => {
    show(job);
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();
  });
});
