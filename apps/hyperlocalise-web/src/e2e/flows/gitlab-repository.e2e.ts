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
/**
 * The GitLab stand-in, docker/gitlab-mock-e2e: go-svc clones a repository from it, and a merge
 * request can be opened and read. Each call goes through go-svc and the mock gateway, as in
 * production, with go-svc's own check of the address on.
 */
import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vite-plus/test";

import {
  extractTarGzFiles,
  fetchGitLabArchiveViaGoSvc,
  forwardGitLabRequestViaGoSvc,
} from "@/lib/gitlab/gitlab-egress";

import {
  createGitLabProject,
  GITLAB_HOST,
  GITLAB_URL,
  readGitLabFiles,
  readGitLabProject,
  type GitLabAccount,
} from "../helpers/gitlab-fixture";
import { gatewayRequests } from "../helpers/mock-gateway";

const FILES = {
  "README.md": "# Storefront\n",
  "locales/en.json": '{\n  "greeting": "Good morning"\n}\n',
};
const FRENCH_FILE = '{\n  "greeting": "Bonjour à tous"\n}\n';

/** Calls GitLab's API through go-svc, which makes every GitLab call for the app. */
async function callGitLab(
  { token, projectPath }: GitLabAccount,
  method: "GET" | "POST",
  path: string,
  body?: Record<string, unknown>,
) {
  const answer = await forwardGitLabRequestViaGoSvc({
    baseUrl: GITLAB_URL,
    path: `/api/v4/projects/${encodeURIComponent(projectPath)}${path}`,
    method,
    bodyJson: body ? JSON.stringify(body) : undefined,
    accessToken: token,
  });
  return { status: answer.status, body: JSON.parse(answer.body.toString("utf8")) as unknown };
}

function cloneRepository({ token, projectPath }: GitLabAccount) {
  return fetchGitLabArchiveViaGoSvc({
    baseUrl: GITLAB_URL,
    repositoryFullName: projectPath,
    revision: "main",
    depth: 1,
    accessToken: token,
  });
}

describe("GitLab repositories", () => {
  // @journey connect.gitlab
  it("lets go-svc clone a repository", async () => {
    const gitlab = await createGitLabProject(FILES);

    const { archive } = await cloneRepository(gitlab);

    const files = extractTarGzFiles(archive).filter(({ path }) => !path.startsWith(".git/"));
    expect(
      Object.fromEntries(files.map(({ path, content }) => [path, content.toString()])),
    ).toEqual(FILES);
  });

  // @journey connect.gitlab.failed
  it("refuses to clone with a token that GitLab does not know", async () => {
    const gitlab = await createGitLabProject(FILES);

    await expect(
      cloneRepository({ ...gitlab, token: `glpat-${randomUUID()}` }),
    ).rejects.toMatchObject({ code: expect.stringMatching(/^gitlab_/) });
  });

  // @journey connect.gitlab
  it("opens a merge request that can be read", async () => {
    const gitlab = await createGitLabProject(FILES);

    const commit = await callGitLab(gitlab, "POST", "/repository/commits", {
      branch: "add-french",
      start_branch: "main",
      commit_message: "Add French",
      actions: [{ action: "create", file_path: "locales/fr.json", content: FRENCH_FILE }],
    });
    expect(commit.status, JSON.stringify(commit.body)).toBe(201);
    const opened = await callGitLab(gitlab, "POST", "/merge_requests", {
      source_branch: "add-french",
      target_branch: "main",
      title: "Add French",
    });
    expect(opened.status, JSON.stringify(opened.body)).toBe(201);

    const read = await callGitLab(gitlab, "GET", "/merge_requests/1");
    expect(read).toMatchObject({
      status: 200,
      body: {
        iid: 1,
        title: "Add French",
        state: "opened",
        sha: (commit.body as { id: string }).id,
      },
    });
    // What a test reads is what the app read, and `main` has not moved.
    expect((await readGitLabProject(gitlab)).mergeRequests).toEqual([read.body]);
    expect(await readGitLabFiles(gitlab, "add-french")).toEqual({
      ...FILES,
      "locales/fr.json": FRENCH_FILE,
    });
    expect(await readGitLabFiles(gitlab)).toEqual(FILES);
    expect(await gatewayRequests(GITLAB_HOST, gitlab.token)).toContainEqual(
      expect.objectContaining({
        method: "POST",
        path: expect.stringMatching(/\/merge_requests$/),
        userAgent: "hyperlocalise-go-svc/gitlab-egress",
        status: 201,
      }),
    );
  });
});
