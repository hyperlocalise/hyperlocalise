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
import { describe, expect, it, vi } from "vite-plus/test";

import {
  runCreatePullRequestAction,
  type CreatePullRequestProviderAdapter,
  type PullRequestRecord,
} from "./create-pull-request-action";

const record: PullRequestRecord = {
  provider: "github",
  pullRequestId: "PR_42",
  number: 42,
  url: "https://github.com/acme/web/pull/42",
  state: "open",
  draft: true,
  headRef: "feature/localisation",
  headRevision: "abc123",
  baseRef: "main",
  baseRevision: "def456",
  repositoryId: "repo_1",
  createdAt: "2026-12-17T00:00:00.000Z",
  updatedAt: "2026-12-17T00:00:00.000Z",
};

const baseInput = {
  provider: "github" as const,
  organizationId: "org_1",
  connectionId: "connection_1",
  repositoryId: "repo_1",
  repositoryFullName: "acme/web",
  headRef: "feature/localisation",
  baseRef: "main",
  changeReference: "abc123",
  title: "Update translations",
  description: "Customer content must not appear in output.",
  draft: true,
  reviewers: ["octocat"],
  labels: ["localisation"],
  idempotencyKey: "run/node/-1",
};

function adapter(existing: PullRequestRecord | null = null) {
  const findExisting = vi.fn(async () => ({ ok: true as const, value: existing }));
  const create = vi.fn(async () => ({ ok: true as const, value: record }));
  const applyReviewersAndLabels = vi.fn(async () => ({ ok: true as const, value: undefined }));
  const provider: CreatePullRequestProviderAdapter = {
    findExisting,
    create,
    applyReviewersAndLabels,
  };
  return {
    provider,
    findExisting,
    create,
    applyReviewersAndLabels,
  };
}

describe("create pull request action", () => {
  it("creates with provider-neutral inputs and emits only safe metadata", async () => {
    const { provider, create, applyReviewersAndLabels } = adapter();
    const result = await runCreatePullRequestAction({ ...baseInput, adapter: provider });

    expect(create).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: "run/node/-1" }));
    expect(applyReviewersAndLabels).toHaveBeenCalledWith(
      expect.objectContaining({ number: 42, reviewers: ["octocat"], labels: ["localisation"] }),
    );
    expect(result).toEqual({ ok: true, output: { ...record, existing: false } });
    expect(JSON.stringify(result)).not.toContain(baseInput.description);
  });

  it("returns an existing pull request on replay without creating another", async () => {
    const { provider, create, applyReviewersAndLabels } = adapter(record);
    expect(await runCreatePullRequestAction({ ...baseInput, adapter: provider })).toEqual({
      ok: true,
      output: { ...record, existing: true },
    });
    expect(create).not.toHaveBeenCalled();
    // A replay after a partial failure still adds the reviewers and labels.
    expect(applyReviewersAndLabels).toHaveBeenCalledWith(
      expect.objectContaining({ number: 42, reviewers: ["octocat"], labels: ["localisation"] }),
    );
  });

  it("leaves a closed pull request found on replay as it is", async () => {
    const { provider, applyReviewersAndLabels } = adapter({ ...record, state: "closed" });
    expect(await runCreatePullRequestAction({ ...baseInput, adapter: provider })).toMatchObject({
      ok: true,
      output: { state: "closed", existing: true },
    });
    expect(applyReviewersAndLabels).not.toHaveBeenCalled();
  });

  it("makes no extra request when there are no reviewers or labels", async () => {
    const { provider, applyReviewersAndLabels } = adapter();
    await runCreatePullRequestAction({
      ...baseInput,
      reviewers: [],
      labels: [],
      adapter: provider,
    });
    expect(applyReviewersAndLabels).not.toHaveBeenCalled();
  });

  it("fails retryably when reviewers or labels cannot be added to the new pull request", async () => {
    const { provider, applyReviewersAndLabels } = adapter();
    applyReviewersAndLabels.mockResolvedValueOnce({
      ok: false,
      error: { kind: "invalid", code: "github_http_422" },
    } as never);
    expect(await runCreatePullRequestAction({ ...baseInput, adapter: provider })).toEqual({
      ok: false,
      error: {
        code: "pull_request_invalid",
        providerCode: "github_http_422",
        terminal: false,
        message: "The pull request was created, but its reviewers or labels could not be added.",
      },
    });
  });

  it("maps permissions and unknown outcomes to stable redacted errors", async () => {
    const permission = adapter();
    permission.provider.findExisting = vi.fn(async () => ({
      ok: false as const,
      error: { kind: "permission" as const, code: "github_forbidden" },
    }));
    expect(
      await runCreatePullRequestAction({ ...baseInput, adapter: permission.provider }),
    ).toMatchObject({
      ok: false,
      error: { code: "pull_request_permission_denied", providerCode: "github_forbidden" },
    });

    const unknown = adapter();
    unknown.provider.create = vi.fn(async () => ({
      ok: false as const,
      error: { kind: "unknown_outcome" as const, code: "provider_timeout_after_write" },
    }));
    const result = await runCreatePullRequestAction({ ...baseInput, adapter: unknown.provider });
    expect(result).toMatchObject({
      ok: false,
      error: { code: "pull_request_needs_attention", terminal: true },
    });
    expect(JSON.stringify(result)).not.toContain(baseInput.description);
  });

  it("honours cancellation before provider access", async () => {
    const { provider, findExisting } = adapter();
    const controller = new AbortController();
    controller.abort();
    expect(
      await runCreatePullRequestAction({
        ...baseInput,
        adapter: provider,
        signal: controller.signal,
      }),
    ).toMatchObject({ ok: false, error: { code: "execution_cancelled" } });
    expect(findExisting).not.toHaveBeenCalled();
  });
});
