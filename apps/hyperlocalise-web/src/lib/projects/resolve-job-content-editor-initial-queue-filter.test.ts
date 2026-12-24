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

import type { ApiAuthContext } from "@/api/auth/workos";
import { ok } from "@/lib/primitives/result/results";

import { resolveJobContentEditorInitialQueueFilter } from "./resolve-job-content-editor-initial-queue-filter";

const getOrganizationJobByIdMock = vi.fn();
const getTmsProviderLiveJobDetailMock = vi.fn();

vi.mock("@/lib/projects/jobs/organization-job-query-service", () => ({
  getOrganizationJobById: (...args: unknown[]) => getOrganizationJobByIdMock(...args),
}));

vi.mock("@/lib/providers/jobs/tms-provider-live-job-files", () => ({
  getTmsProviderLiveJobDetail: (...args: unknown[]) => getTmsProviderLiveJobDetailMock(...args),
}));

const auth = {
  user: { localUserId: "user_1" },
  organization: { localOrganizationId: "org_1" },
} as ApiAuthContext;

describe("resolveJobContentEditorInitialQueueFilter", () => {
  beforeEach(() => {
    getOrganizationJobByIdMock.mockReset();
    getTmsProviderLiveJobDetailMock.mockReset();
  });

  it("returns the URL queue filter when present", async () => {
    await expect(
      resolveJobContentEditorInitialQueueFilter({
        auth,
        jobId: "job_1",
        queueFilterParam: "needs_review",
      }),
    ).resolves.toBe("needs_review");
    expect(getOrganizationJobByIdMock).not.toHaveBeenCalled();
  });

  it("resolves the default from native job data when the URL param is missing", async () => {
    getOrganizationJobByIdMock.mockResolvedValue({
      kind: "translation",
      status: "waiting_for_review",
    });

    await expect(
      resolveJobContentEditorInitialQueueFilter({
        auth,
        jobId: "job_1",
      }),
    ).resolves.toBe("needs_review");
  });

  it("resolves the default from provider live job data", async () => {
    getTmsProviderLiveJobDetailMock.mockResolvedValue(
      ok({
        kind: "review",
        status: "running",
      }),
    );

    await expect(
      resolveJobContentEditorInitialQueueFilter({
        auth,
        jobId: "ext:crowdin:project-1:job-1",
      }),
    ).resolves.toBe("needs_review");
    expect(getOrganizationJobByIdMock).not.toHaveBeenCalled();
  });

  it("falls back to untranslated when job data is unavailable", async () => {
    getOrganizationJobByIdMock.mockResolvedValue(null);

    await expect(
      resolveJobContentEditorInitialQueueFilter({
        auth,
        jobId: "job_missing",
      }),
    ).resolves.toBe("untranslated");
  });

  it("falls back to untranslated when provider job lookup throws", async () => {
    getTmsProviderLiveJobDetailMock.mockRejectedValue(new Error("provider_fetcher_unavailable"));

    await expect(
      resolveJobContentEditorInitialQueueFilter({
        auth,
        jobId: "ext:crowdin:project-1:job-1",
      }),
    ).resolves.toBe("untranslated");
  });
});
