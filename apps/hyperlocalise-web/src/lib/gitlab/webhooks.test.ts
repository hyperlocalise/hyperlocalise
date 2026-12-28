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

import {
  gitlabWebhookSecret,
  gitlabWebhookUrl,
  parseGitLabPush,
  verifyGitLabWebhookToken,
} from "./webhooks";

const push = {
  ref: "refs/heads/feature/checkout",
  after: "da1560886d4f094c3e6c9ef40349f7d38b5d27d7",
  project_id: 15,
  project: { default_branch: "main" },
};

describe("GitLab webhooks", () => {
  it("derives a different secret for each project and each webhook", () => {
    const secret = gitlabWebhookSecret({ projectId: "project_a", key: "one" });
    expect(gitlabWebhookSecret({ projectId: "project_a", key: "one" })).toBe(secret);
    expect(gitlabWebhookSecret({ projectId: "project_a", key: "two" })).not.toBe(secret);
    expect(gitlabWebhookSecret({ projectId: "project_b", key: "one" })).not.toBe(secret);
  });

  it("accepts the secret itself only", () => {
    expect(verifyGitLabWebhookToken("secret", "secret")).toBe(true);
    expect(verifyGitLabWebhookToken("secret ", "secret")).toBe(false);
    expect(verifyGitLabWebhookToken("", "secret")).toBe(false);
    expect(verifyGitLabWebhookToken(undefined, "secret")).toBe(false);
  });

  it("reads the pushed branch, with the slashes in its name", () => {
    expect(parseGitLabPush(push)).toEqual({
      repositoryId: "15",
      branch: "feature/checkout",
      defaultBranch: "main",
    });
  });

  it("leaves out tags, deleted branches and anything else", () => {
    expect(parseGitLabPush({ ...push, ref: "refs/tags/v1.0" })).toBeNull();
    expect(parseGitLabPush({ ...push, after: "0".repeat(40) })).toBeNull();
    expect(parseGitLabPush({ ...push, project_id: undefined })).toBeNull();
    expect(parseGitLabPush(null)).toBeNull();
  });

  it("builds the delivery address from the app origin, the project and the key", () => {
    expect(gitlabWebhookUrl("https://app.test", { projectId: "project/1", key: "k1" })).toBe(
      "https://app.test/api/webhooks/gitlab/content-sync/project%2F1/k1",
    );
  });
});
