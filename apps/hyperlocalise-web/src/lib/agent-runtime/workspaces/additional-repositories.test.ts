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

const { runCommandMock, resolveGitLabAccessMock, resolveGitLabPipesWorkosUserIdMock } = vi.hoisted(
  () => ({
    runCommandMock: vi.fn(async () => ({ exitCode: 0 })),
    resolveGitLabAccessMock: vi.fn(),
    resolveGitLabPipesWorkosUserIdMock: vi.fn(),
  }),
);

vi.mock("@vercel/sandbox", () => ({
  Sandbox: { get: vi.fn(async () => ({ runCommand: runCommandMock })) },
}));
vi.mock("@/lib/agents/repository-context", () => ({
  resolveWebProjectRepositoryGitHubContext: vi.fn(),
}));
vi.mock("@/lib/bitbucket/pipes", () => ({ loadBitbucketAccess: vi.fn() }));
vi.mock("@/lib/gitlab/access", () => ({ resolveGitLabAccess: resolveGitLabAccessMock }));
vi.mock("@/lib/gitlab/pipes", () => ({
  resolveGitLabPipesWorkosUserId: resolveGitLabPipesWorkosUserIdMock,
}));

import {
  additionalRepositoryPath,
  buildAdditionalRepositoriesInstructions,
  cloneAdditionalRepositories,
} from "./additional-repositories";

describe("additionalRepositoryPath", () => {
  it("places each repository under its provider folder", () => {
    expect(additionalRepositoryPath({ provider: "gitlab", fullName: "acme/platform/web" })).toBe(
      ".hyperlocalise-repos/gitlab/acme/platform/web",
    );
  });

  it("refuses names that would leave the folder", () => {
    expect(additionalRepositoryPath({ provider: "github", fullName: "acme/../../etc" })).toBeNull();
    expect(additionalRepositoryPath({ provider: "github", fullName: "acme web/x" })).toBeNull();
    expect(additionalRepositoryPath({ provider: "github", fullName: "single" })).toBeNull();
  });
});

describe("buildAdditionalRepositoriesInstructions", () => {
  it("names each cloned repository's path and the ones that failed", () => {
    const text = buildAdditionalRepositoriesInstructions(
      [
        {
          repository: { provider: "github", fullName: "acme/ios" },
          path: ".hyperlocalise-repos/github/acme/ios",
        },
      ],
      [{ provider: "bitbucket", fullName: "acme/android" }],
    );
    expect(text).toContain("github:acme/ios at ./.hyperlocalise-repos/github/acme/ios");
    expect(text).toContain("could not be opened");
    expect(text).toContain("bitbucket:acme/android");
    expect(buildAdditionalRepositoriesInstructions([], [])).toBeNull();
  });
});

describe("cloneAdditionalRepositories", () => {
  beforeEach(() => {
    runCommandMock.mockClear();
    resolveGitLabAccessMock.mockReset();
    resolveGitLabPipesWorkosUserIdMock.mockReset();
  });

  it("maps the local user to a WorkOS user for per-user GitLab connections", async () => {
    resolveGitLabPipesWorkosUserIdMock.mockResolvedValue("user_workos");
    resolveGitLabAccessMock.mockImplementation(async (input: { workosUserId: string | null }) =>
      input.workosUserId === "user_workos"
        ? { ok: true, value: { baseUrl: "https://gitlab.com", accessToken: "token" } }
        : { ok: false, error: { code: "not_connected" } },
    );

    const results = await cloneAdditionalRepositories({
      sandboxId: "sbx_1",
      organizationId: "org_1",
      workosUserId: null,
      localUserId: "local_1",
      repositories: [{ provider: "gitlab", fullName: "group/app" }],
    });

    expect(resolveGitLabPipesWorkosUserIdMock).toHaveBeenCalledWith({
      workosUserId: null,
      localUserId: "local_1",
    });
    expect(resolveGitLabAccessMock).toHaveBeenCalledWith({
      localOrganizationId: "org_1",
      workosUserId: "user_workos",
    });
    expect(results).toEqual([
      {
        repository: { provider: "gitlab", fullName: "group/app" },
        path: ".hyperlocalise-repos/gitlab/group/app",
        status: "cloned",
      },
    ]);
  });
});
