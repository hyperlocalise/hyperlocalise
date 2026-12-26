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

import { err, ok } from "@/lib/primitives/result/results";

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  getInstallationOctokit: vi.fn(),
  list: vi.fn(),
  create: vi.fn(),
  requestReviewers: vi.fn(),
  addLabels: vi.fn(),
}));

vi.mock("@/lib/agents/github/app", () => ({
  getInstallationOctokit: (...args: unknown[]) => mocks.getInstallationOctokit(...args),
}));

vi.mock("./create-pull-request-github-target", () => ({
  resolveGitHubPullRequestTarget: (...args: unknown[]) => mocks.resolve(...args),
}));

import { createPullRequestAdapter } from "./create-pull-request-provider-adapter";

const input = {
  organizationId: "org-1",
  connectionId: "999",
  repositoryId: "repo-1",
  repositoryFullName: "acme/web",
  headRef: "feature",
  baseRef: "main",
};

describe("GitHub pull request adapter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getInstallationOctokit.mockResolvedValue({
      rest: {
        pulls: {
          list: mocks.list,
          create: mocks.create,
          requestReviewers: mocks.requestReviewers,
        },
        issues: { addLabels: mocks.addLabels },
      },
    });
  });

  it("does not sign in as an installation the workspace does not own", async () => {
    mocks.resolve.mockResolvedValue(
      err({ kind: "permission", code: "github_connection_not_in_workspace" }),
    );
    const adapter = createPullRequestAdapter("github");

    const found = await adapter.findExisting(input);
    const created = await adapter.create({
      ...input,
      changeReference: "abc",
      title: "t",
      description: "d",
      draft: false,
    });
    const applied = await adapter.applyReviewersAndLabels({
      ...input,
      number: 1,
      reviewers: ["octocat"],
      labels: ["l10n"],
    });

    expect(found).toEqual({
      ok: false,
      error: { kind: "permission", code: "github_connection_not_in_workspace" },
    });
    expect(created).toEqual(found);
    expect(applied).toEqual(found);
    expect(mocks.getInstallationOctokit).not.toHaveBeenCalled();
  });

  it("uses the workspace's installation, not the step's connection ID", async () => {
    mocks.resolve.mockResolvedValue(ok({ installationId: "111", owner: "Acme", repo: "Web" }));
    mocks.list.mockResolvedValue({ data: [] });
    const adapter = createPullRequestAdapter("github");

    const found = await adapter.findExisting({ ...input, connectionId: "111" });

    expect(found).toEqual({ ok: true, value: null });
    expect(mocks.resolve).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: "org-1", connectionId: "111" }),
    );
    expect(mocks.getInstallationOctokit).toHaveBeenCalledWith("111");
    expect(mocks.list).toHaveBeenCalledWith(
      expect.objectContaining({ owner: "Acme", repo: "Web", head: "Acme:feature" }),
    );
  });

  it("looks only for an open pull request, so a merged one does not stop a new one", async () => {
    mocks.resolve.mockResolvedValue(ok({ installationId: "111", owner: "Acme", repo: "Web" }));
    mocks.list.mockResolvedValue({ data: [] });
    const adapter = createPullRequestAdapter("github");

    const found = await adapter.findExisting(input);

    expect(found).toEqual({ ok: true, value: null });
    expect(mocks.list).toHaveBeenCalledWith(
      expect.objectContaining({ head: "Acme:feature", base: "main", state: "open" }),
    );
  });

  it("reports a failed lookup as unavailable, not as a possibly created pull request", async () => {
    mocks.resolve.mockRejectedValue(new Error("database down"));
    const adapter = createPullRequestAdapter("github");

    const found = await adapter.findExisting(input);

    expect(found).toEqual({
      ok: false,
      error: { kind: "unavailable", code: "github_installation_lookup_failed" },
    });
  });

  it("adds reviewers and labels to the given pull request", async () => {
    mocks.resolve.mockResolvedValue(ok({ installationId: "111", owner: "Acme", repo: "Web" }));
    const adapter = createPullRequestAdapter("github");

    const applied = await adapter.applyReviewersAndLabels({
      ...input,
      number: 7,
      reviewers: ["octocat"],
      labels: ["l10n"],
    });

    expect(applied).toEqual({ ok: true, value: undefined });
    expect(mocks.requestReviewers).toHaveBeenCalledWith({
      owner: "Acme",
      repo: "Web",
      pull_number: 7,
      reviewers: ["octocat"],
    });
    expect(mocks.addLabels).toHaveBeenCalledWith({
      owner: "Acme",
      repo: "Web",
      issue_number: 7,
      labels: ["l10n"],
    });
  });

  it("treats an unclear reviewer or label failure as retryable", async () => {
    mocks.resolve.mockResolvedValue(ok({ installationId: "111", owner: "Acme", repo: "Web" }));
    mocks.requestReviewers.mockRejectedValue(new Error("socket hang up"));
    const adapter = createPullRequestAdapter("github");

    const applied = await adapter.applyReviewersAndLabels({
      ...input,
      number: 7,
      reviewers: ["octocat"],
      labels: [],
    });

    expect(applied).toEqual({
      ok: false,
      error: { kind: "unavailable", code: "github_unknown" },
    });
  });
});
