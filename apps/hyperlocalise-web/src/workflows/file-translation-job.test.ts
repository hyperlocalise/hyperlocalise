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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("workflow", () => ({
  getWorkflowMetadata: vi.fn(() => ({ workflowRunId: "run_1" })),
  getStepMetadata: vi.fn(() => ({ attempt: 1 })),
}));

const mocks = vi.hoisted(() => ({
  claimTranslationJobStep: vi.fn(),
  failTranslationJobStep: vi.fn(),
  getProjectOrganizationStep: vi.fn(),
  recordJobEventsStep: vi.fn(),
  ensureAiFeaturesAllowedStep: vi.fn(),
  getStoredFileStep: vi.fn(),
  getStoredFileContentStep: vi.fn(),
}));

vi.mock("./steps/translation-job", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./steps/translation-job")>()),
  ...mocks,
}));

import {
  INVALID_TRANSLATION_MODEL,
  INVALID_TRANSLATION_MODEL_MESSAGE,
} from "@/lib/translation/translation-model-choice";

import { fileTranslationJobWorkflow } from "./file-translation-job";

const event = { kind: "translation", jobId: "job_1", projectId: "proj_1", type: "file" } as const;

function claimWithMetadata(metadata: Record<string, string>) {
  mocks.claimTranslationJobStep.mockResolvedValue({
    kind: "claimed",
    job: {
      id: "job_1",
      projectId: "proj_1",
      type: "file",
      workflowRunId: "run_1",
      inputPayload: {
        sourceFileId: "file_1",
        fileFormat: "json",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        metadata,
      },
    },
  });
}

describe("fileTranslationJobWorkflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getProjectOrganizationStep.mockResolvedValue("org_1");
    mocks.ensureAiFeaturesAllowedStep.mockResolvedValue({
      ok: false,
      error: { code: "ai_features_required", message: "No AI" },
    });
  });

  it("fails a job whose pinned model no longer validates before any translation work", async () => {
    claimWithMetadata({ modelSource: "managed", modelProvider: "openai", modelId: "retired" });

    await expect(fileTranslationJobWorkflow(event)).resolves.toEqual({
      status: "failed",
      reason: INVALID_TRANSLATION_MODEL,
    });

    expect(mocks.failTranslationJobStep).toHaveBeenCalledOnce();
    expect(mocks.failTranslationJobStep).toHaveBeenCalledWith({
      jobId: "job_1",
      projectId: "proj_1",
      workflowRunId: "run_1",
      code: INVALID_TRANSLATION_MODEL,
      message: INVALID_TRANSLATION_MODEL_MESSAGE,
    });
    expect(mocks.ensureAiFeaturesAllowedStep).not.toHaveBeenCalled();
    expect(mocks.getStoredFileStep).not.toHaveBeenCalled();
    expect(mocks.getStoredFileContentStep).not.toHaveBeenCalled();
  });

  it("checks the credit by a valid pinned model's source", async () => {
    claimWithMetadata({ modelSource: "byok", modelProvider: "openai", modelId: "gpt-6-luna" });

    await expect(fileTranslationJobWorkflow(event)).resolves.toEqual({
      status: "failed",
      reason: "ai_features_required",
    });

    expect(mocks.ensureAiFeaturesAllowedStep).toHaveBeenCalledWith({
      organizationId: "org_1",
      projectId: "proj_1",
      modelSource: "byok",
    });
    expect(mocks.failTranslationJobStep).toHaveBeenCalledWith(
      expect.objectContaining({ code: "ai_features_required" }),
    );
  });
});
