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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { isErr, isOk, ok } from "@/lib/primitives/result/results";

import {
  getGitLabCurrentUsername,
  getGitLabMergeRequest,
  canReadGitLabRepository,
  checkGitLabProjectAccess,
  getGitLabProject,
  getGitLabTokenAbilities,
  listGitLabMembershipProjects,
} from "./client";

const { forwardMock } = vi.hoisted(() => ({
  forwardMock: vi.fn(),
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ gitlab: { forward: forwardMock } }),
}));

function forwardOk(body: unknown, status = 200) {
  forwardMock.mockResolvedValueOnce({
    status,
    body: Buffer.from(typeof body === "string" ? body : JSON.stringify(body)),
    contentType: "application/json",
  });
}

describe("gitlab client", () => {
  beforeEach(() => {
    forwardMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("lists membership projects and skips archived rows", async () => {
    forwardOk([
      {
        id: 11,
        name: "web",
        path_with_namespace: "acme/web",
        http_url_to_repo: "https://gitlab.com/acme/web.git",
        default_branch: "main",
        archived: false,
        permissions: { project_access: null, group_access: { access_level: 30 } },
      },
      {
        id: 12,
        name: "old",
        path_with_namespace: "acme/old",
        http_url_to_repo: "https://gitlab.com/acme/old.git",
        default_branch: "main",
        archived: true,
      },
    ]);

    const result = await listGitLabMembershipProjects({ accessToken: "token", baseUrl: null });

    expect(isOk(result)).toBe(true);
    if (!isOk(result)) {
      throw new Error("expected ok");
    }
    expect(result.value).toEqual([
      {
        id: 11,
        name: "web",
        pathWithNamespace: "acme/web",
        httpUrlToRepo: "https://gitlab.com/acme/web.git",
        defaultBranch: "main",
        archived: false,
        accessLevel: 30,
      },
    ]);
    expect(forwardMock).toHaveBeenCalledWith(
      expect.objectContaining({
        baseUrl: "https://gitlab.com",
        path: "/api/v4/projects",
        method: "GET",
        accessToken: "token",
      }),
    );
    // The full shape, so each project's role is known; only readable projects are asked for.
    const query = String(forwardMock.mock.calls[0]?.[0]?.query ?? "");
    expect(query).toContain("min_access_level=20");
    expect(query).not.toContain("simple=true");
  });

  it("describes the token: its scopes and expiry, or nothing for a kind GitLab can't describe", async () => {
    forwardMock
      .mockResolvedValueOnce({
        status: 200,
        body: Buffer.from(
          JSON.stringify({ scopes: ["read_api", "read_repository"], expires_at: "2027-01-31" }),
        ),
        contentType: "application/json",
      })
      .mockResolvedValueOnce({
        status: 200,
        body: Buffer.from(JSON.stringify({ scopes: ["api"], expires_at: null })),
        contentType: "application/json",
      })
      .mockResolvedValueOnce({
        status: 200,
        body: Buffer.from(JSON.stringify({ scopes: ["granular"], expires_at: "2027-03-01" })),
        contentType: "application/json",
      })
      .mockResolvedValueOnce({ status: 404, body: Buffer.from("{}"), contentType: null })
      .mockResolvedValueOnce({ status: 400, body: Buffer.from("{}"), contentType: null })
      .mockResolvedValueOnce({ status: 500, body: Buffer.from("{}"), contentType: null });
    const access = { accessToken: "token", baseUrl: null };

    const readOnly = await getGitLabTokenAbilities(access);
    expect(isOk(readOnly) && readOnly.value).toEqual({
      scopes: ["read_api", "read_repository"],
      canSend: false,
      expiresAt: "2027-01-31",
    });
    const full = await getGitLabTokenAbilities(access);
    expect(isOk(full) && full.value).toEqual({ scopes: ["api"], canSend: true, expiresAt: null });
    // A fine-grained token reports the single granular scope, which says nothing about what it
    // may do: its send ability stays unknown rather than reading as read-only.
    const granular = await getGitLabTokenAbilities(access);
    expect(isOk(granular) && granular.value).toEqual({
      scopes: ["granular"],
      canSend: null,
      expiresAt: "2027-03-01",
    });
    // Extra information only: an old server, a refused token kind or a failing server say nothing.
    for (const _status of [404, 400, 500]) {
      const unknown = await getGitLabTokenAbilities(access);
      expect(isOk(unknown) && unknown.value).toBeNull();
    }
  });

  it("settles whether the token can read a project's files by reading its tree", async () => {
    forwardMock
      .mockResolvedValueOnce({
        status: 200,
        body: Buffer.from(JSON.stringify([{ name: "README.md" }])),
        contentType: "application/json",
      })
      .mockResolvedValueOnce({ status: 403, body: Buffer.from("{}"), contentType: null })
      .mockResolvedValueOnce({ status: 404, body: Buffer.from("{}"), contentType: null })
      .mockResolvedValueOnce({ status: 502, body: Buffer.from(""), contentType: null });
    const access = { accessToken: "token", baseUrl: null, projectId: 42 };

    expect(await canReadGitLabRepository(access)).toEqual(ok(true));
    expect(await canReadGitLabRepository(access)).toEqual(ok(false));
    expect(await canReadGitLabRepository(access)).toEqual(ok(false));
    const down = await canReadGitLabRepository(access);
    expect(isErr(down) && down.error.code).toBe("gitlab_request_failed");
    const forwarded = forwardMock.mock.calls[0]?.[0] as { path?: string } | undefined;
    expect(forwarded?.path).toContain("/api/v4/projects/42/repository/tree");
  });

  it("says whether the token reads at least one project with the Reporter role or above", async () => {
    forwardMock
      .mockResolvedValueOnce({
        status: 200,
        body: Buffer.from(JSON.stringify([{ id: 1 }])),
        contentType: "application/json",
      })
      .mockResolvedValueOnce({
        status: 200,
        body: Buffer.from(JSON.stringify([])),
        contentType: "application/json",
      });
    const access = { accessToken: "token", baseUrl: null };

    const some = await checkGitLabProjectAccess(access);
    expect(isOk(some) && some.value).toEqual({ readsProjects: true });
    const none = await checkGitLabProjectAccess(access);
    expect(isOk(none) && none.value).toEqual({ readsProjects: false });
    const query = String(forwardMock.mock.calls[0]?.[0]?.query ?? "");
    expect(query).toContain("min_access_level=20");
  });

  it("loads a project by path_with_namespace", async () => {
    forwardOk({
      id: 99,
      name: "web",
      path_with_namespace: "acme/platform/web",
      http_url_to_repo: "https://gitlab.com/acme/platform/web.git",
      default_branch: "develop",
      archived: false,
    });

    const result = await getGitLabProject({
      accessToken: "token",
      baseUrl: null,
      pathWithNamespace: "acme/platform/web",
    });

    expect(isOk(result)).toBe(true);
    if (!isOk(result)) {
      throw new Error("expected ok");
    }
    expect(result.value.pathWithNamespace).toBe("acme/platform/web");
    expect(forwardMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/api/v4/projects/acme%2Fplatform%2Fweb" }),
    );
  });

  it("maps 401 responses to gitlab_unauthorized", async () => {
    forwardMock.mockResolvedValueOnce({
      status: 401,
      body: Buffer.from(""),
      contentType: null,
    });

    const result = await getGitLabMergeRequest({
      accessToken: "token",
      baseUrl: null,
      pathWithNamespace: "acme/web",
      mergeRequestIid: 7,
    });

    expect(isErr(result)).toBe(true);
    if (!isErr(result)) {
      throw new Error("expected err");
    }
    expect(result.error.code).toBe("gitlab_unauthorized");
  });

  it("maps merge request source branch and commit sha", async () => {
    forwardOk({
      iid: 42,
      source_branch: "fix-copy",
      sha: "abc123",
      diff_refs: { head_sha: "def456" },
    });

    const result = await getGitLabMergeRequest({
      accessToken: "token",
      baseUrl: null,
      pathWithNamespace: "acme/web",
      mergeRequestIid: 42,
    });

    expect(isOk(result)).toBe(true);
    if (!isOk(result)) {
      throw new Error("expected ok");
    }
    expect(result.value).toEqual({
      iid: 42,
      sourceBranch: "fix-copy",
      commitSha: "abc123",
    });
  });

  describe("on a workspace's own server", () => {
    const baseUrl = "https://git.acme.example/gitlab";

    it("forwards the request with the token, path and query, never fetching directly", async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      forwardOk({ username: "translations-bot" });

      const result = await getGitLabCurrentUsername({ accessToken: "token", baseUrl });

      expect(isOk(result) && result.value).toBe("translations-bot");
      expect(fetchMock).not.toHaveBeenCalled();
      expect(forwardMock).toHaveBeenCalledWith({
        baseUrl,
        path: "/api/v4/user",
        method: "GET",
        query: "",
        bodyJson: "",
        accept: "application/json",
        accessToken: "token",
        signal: undefined,
      });
    });

    it("builds the clone address from the server, ignoring what the server reports", async () => {
      forwardOk({
        id: 11,
        name: "web",
        path_with_namespace: "acme/web",
        http_url_to_repo: "https://elsewhere.example/acme/web.git",
        default_branch: "main",
      });

      const result = await getGitLabProject({
        accessToken: "token",
        baseUrl,
        pathWithNamespace: "acme/web",
      });

      expect(isOk(result) && result.value.httpUrlToRepo).toBe(
        "https://git.acme.example/gitlab/acme/web.git",
      );
    });

    it("reports a forwarder failure as a request failure", async () => {
      forwardMock.mockRejectedValue(new Error("go-svc down"));

      const result = await getGitLabCurrentUsername({ accessToken: "token", baseUrl });

      expect(isErr(result) && result.error).toMatchObject({
        code: "gitlab_request_failed",
        status: 0,
      });
    });

    it("doesn't blame the token when something other than GitLab refuses", async () => {
      forwardMock.mockResolvedValueOnce({
        status: 403,
        body: Buffer.from("<html>Blocked</html>"),
        contentType: "text/html",
      });

      const result = await getGitLabCurrentUsername({ accessToken: "token", baseUrl });

      expect(isErr(result) && result.error).toMatchObject({
        code: "gitlab_request_failed",
        status: 403,
      });
    });

    it("blames the token when GitLab itself refuses", async () => {
      forwardMock.mockResolvedValueOnce({
        status: 401,
        body: Buffer.from(JSON.stringify({ message: "401 Unauthorized" })),
        contentType: "application/json",
      });

      const result = await getGitLabCurrentUsername({ accessToken: "token", baseUrl });

      expect(isErr(result) && result.error.code).toBe("gitlab_unauthorized");
    });

    it("marks a timed-out forwarder failure", async () => {
      forwardMock.mockRejectedValue(
        Object.assign(new Error("timed out"), { name: "TimeoutError" }),
      );

      const result = await getGitLabCurrentUsername({ accessToken: "token", baseUrl });

      expect(isErr(result) && result.error).toMatchObject({ status: 0, timedOut: true });
    });

    it("marks go-svc's own GitLab deadline as a timeout", async () => {
      forwardMock.mockRejectedValue(
        new GoSvcClientError({
          code: "gitlab_timeout",
          message: "GitLab did not answer in time",
          status: 504,
        }),
      );

      const result = await getGitLabCurrentUsername({ accessToken: "token", baseUrl });

      expect(isErr(result) && result.error).toMatchObject({ status: 0, timedOut: true });
    });

    it("does not mark other go-svc failures as a timeout", async () => {
      forwardMock.mockRejectedValue(
        new GoSvcClientError({
          code: "gitlab_forward_failed",
          message: "GitLab request failed",
          status: 502,
        }),
      );

      const result = await getGitLabCurrentUsername({ accessToken: "token", baseUrl });

      expect(isErr(result) && result.error).not.toMatchObject({ timedOut: true });
    });

    it("passes the abort signal through to the forwarder", async () => {
      const controller = new AbortController();
      forwardOk({ username: "translations-bot" });

      await getGitLabCurrentUsername({
        accessToken: "token",
        baseUrl,
        signal: controller.signal,
      });

      expect(forwardMock).toHaveBeenCalledWith(
        expect.objectContaining({ signal: controller.signal }),
      );
    });

    it("forwards local development servers through go-svc as well", async () => {
      forwardOk({ username: "local-bot" });

      const result = await getGitLabCurrentUsername({
        accessToken: "token",
        baseUrl: "http://localhost:8929",
      });

      expect(isOk(result) && result.value).toBe("local-bot");
      expect(forwardMock).toHaveBeenCalledWith(
        expect.objectContaining({ baseUrl: "http://localhost:8929" }),
      );
    });
  });
});
