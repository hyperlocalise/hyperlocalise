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
import type { Octokit } from "octokit";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/log", async () => {
  const { createTestLogger } = await import("@/test/create-test-logger");
  return { createLogger: () => createTestLogger() };
});

import { isErr, isOk } from "@/lib/primitives/result/results";

import {
  createGitHubContentSyncReader,
  createGitHubContentSyncWriter,
} from "./github-content-sync-repository";

function httpError(status: number) {
  return Object.assign(new Error(`status ${status}`), { status });
}

function fakeOctokit() {
  return {
    rest: {
      repos: {
        get: vi.fn(async () => ({ data: { default_branch: "main" } })),
        getBranch: vi.fn(async ({ branch }: { branch: string }) => {
          if (branch !== "main") {
            throw httpError(404);
          }
          return { data: { commit: { sha: "head-sha", parents: [{ sha: "parent-sha" }] } } };
        }),
        getContent: vi.fn(async () => ({ data: { type: "file", sha: "blob-other" } })),
        getCommit: vi.fn(async () => ({
          data: {
            files: [{ filename: "locales/fr.json" }, { filename: "b", previous_filename: "a" }],
          },
        })),
      },
      git: {
        getTree: vi.fn(async () => ({
          data: {
            truncated: false,
            tree: [
              { type: "blob", path: "locales/en.json", sha: "blob-en" },
              { type: "tree", path: "locales/nested", sha: "tree-1" },
              { type: "blob", path: "README.md", sha: "blob-readme" },
            ],
          },
        })),
        getBlob: vi.fn(async ({ file_sha }: { file_sha: string }) => ({
          data: {
            content: Buffer.from(`content of ${file_sha}`).toString("base64"),
            encoding: "base64",
          },
        })),
        getCommit: vi.fn(async () => ({ data: { tree: { sha: "base-tree" } } })),
        createBlob: vi.fn(async () => ({ data: { sha: "new-blob" } })),
        createTree: vi.fn(async () => ({ data: { sha: "new-tree" } })),
        createCommit: vi.fn(async () => ({ data: { sha: "new-commit" } })),
        updateRef: vi.fn(async () => ({ data: {} })),
        createRef: vi.fn(async () => ({ data: {} })),
        deleteRef: vi.fn(async () => ({ data: {} })),
      },
      pulls: {
        list: vi.fn(async () => ({ data: [] as unknown[] })),
        create: vi.fn(async () => ({
          data: { number: 5, html_url: "https://github.com/acme/web/pull/5" },
        })),
        update: vi.fn(async () => ({
          data: { number: 5, html_url: "https://github.com/acme/web/pull/5" },
        })),
        get: vi.fn(async () => ({
          data: { body: "notes\n\n<!-- hyperlocalise-sync:fingerprint=ab12 -->" },
        })),
      },
    },
  };
}

type FakeOctokit = ReturnType<typeof fakeOctokit>;

describe("GitHub content sync repository", () => {
  let octokit: FakeOctokit;
  const target = () => ({ octokit: octokit as unknown as Octokit, owner: "acme", repo: "web" });

  beforeEach(() => {
    octokit = fakeOctokit();
  });

  describe("reader", () => {
    it("reads the default branch when the sync names none, and says when a branch is missing", async () => {
      const reader = createGitHubContentSyncReader(target());

      const head = await reader.resolveBranchHead({ branch: null });
      expect(isOk(head) && head.value).toEqual({
        branch: "main",
        commitSha: "head-sha",
        parentCommitShas: ["parent-sha"],
      });

      const missing = await reader.resolveBranchHead({ branch: "release" });
      expect(isErr(missing) && missing.error.code).toBe("content_sync_branch_not_found");
    });

    it("lists the folder's files from one tree and reads them by blob id", async () => {
      const reader = createGitHubContentSyncReader(target());

      const files = await reader.listFiles({ commitSha: "head-sha", folder: "locales/" });
      expect(isOk(files) && files.value).toEqual([
        { path: "locales/en.json", contentId: "blob-en" },
      ]);

      const content = await reader.readFile({ commitSha: "head-sha", path: "locales/en.json" });
      expect(isOk(content) && content.value.toString("utf8")).toBe("content of blob-en");
      expect(octokit.rest.repos.getContent).not.toHaveBeenCalled();
    });

    it("refuses a listing GitHub cut short rather than syncing part of the folder", async () => {
      octokit.rest.git.getTree.mockResolvedValueOnce({ data: { truncated: true, tree: [] } });
      const reader = createGitHubContentSyncReader(target());

      const files = await reader.listFiles({ commitSha: "head-sha", folder: "" });

      expect(isErr(files) && files.error.code).toBe("content_sync_provider_failed");
    });

    it("lists a commit's paths, renames' old names included", async () => {
      const reader = createGitHubContentSyncReader(target());

      const paths = await reader.listCommitPaths({ commitSha: "head-sha" });

      expect(isOk(paths) && paths.value).toEqual(["locales/fr.json", "b", "a"]);
    });
  });

  describe("writer", () => {
    it("commits the changes as one commit on the target and moves the branch to it", async () => {
      const writer = createGitHubContentSyncWriter(target());

      const result = await writer.commitFiles({
        branch: "hyperlocalise/translations-sync-1",
        startFrom: { branch: "main", commitSha: "head-sha" },
        message: "chore(i18n): update translations",
        changes: [
          { path: "locales/fr.json", content: Buffer.from("{}") },
          { path: "locales/old.json", delete: true },
        ],
      });

      expect(isOk(result) && result.value).toEqual({ commitSha: "new-commit" });
      expect(octokit.rest.git.createTree).toHaveBeenCalledWith(
        expect.objectContaining({
          base_tree: "base-tree",
          tree: [
            { path: "locales/fr.json", mode: "100644", type: "blob", sha: "new-blob" },
            { path: "locales/old.json", mode: "100644", type: "blob", sha: null },
          ],
        }),
      );
      expect(octokit.rest.git.createCommit).toHaveBeenCalledWith(
        expect.objectContaining({ parents: ["head-sha"], tree: "new-tree" }),
      );
      expect(octokit.rest.git.updateRef).toHaveBeenCalledWith(
        expect.objectContaining({
          ref: "heads/hyperlocalise/translations-sync-1",
          sha: "new-commit",
          force: true,
        }),
      );
      expect(octokit.rest.git.createRef).not.toHaveBeenCalled();
    });

    it("creates the branch when it isn't there yet", async () => {
      octokit.rest.git.updateRef.mockRejectedValueOnce(httpError(422));
      const writer = createGitHubContentSyncWriter(target());

      const result = await writer.commitFiles({
        branch: "hyperlocalise/translations-sync-1",
        startFrom: { branch: "main", commitSha: "head-sha" },
        message: "m",
        changes: [{ path: "a.json", content: Buffer.from("{}") }],
      });

      expect(isOk(result)).toBe(true);
      expect(octokit.rest.git.createRef).toHaveBeenCalledWith(
        expect.objectContaining({ ref: "refs/heads/hyperlocalise/translations-sync-1" }),
      );
    });

    it("updates the open pull request in place, and opens one when there is none", async () => {
      const writer = createGitHubContentSyncWriter(target());
      const input = {
        sourceBranch: "hyperlocalise/translations-sync-1",
        targetBranch: "main",
        title: "chore(i18n): update translations",
        description: "body",
        fingerprint: "ab12",
      };

      await writer.upsertReview(input);
      expect(octokit.rest.pulls.create).toHaveBeenCalledWith(
        expect.objectContaining({
          head: "hyperlocalise/translations-sync-1",
          base: "main",
          body: "body\n\n<!-- hyperlocalise-sync:fingerprint=ab12 -->",
        }),
      );

      octokit.rest.pulls.list.mockResolvedValueOnce({
        data: [
          {
            number: 5,
            html_url: "u",
            state: "open",
            merged_at: null,
            body: "",
            base: { ref: "main" },
          },
        ],
      });
      await writer.upsertReview(input);
      expect(octokit.rest.pulls.update).toHaveBeenCalledWith(
        expect.objectContaining({ pull_number: 5, body: expect.stringContaining("body") }),
      );
      expect(octokit.rest.pulls.update).not.toHaveBeenCalledWith(
        expect.objectContaining({ title: expect.anything() }),
      );
    });

    it("finds the branch's pull request with its fingerprint and who closed it", async () => {
      octokit.rest.pulls.list.mockResolvedValueOnce({
        data: [
          {
            number: 9,
            html_url: "https://github.com/acme/web/pull/9",
            state: "closed",
            merged_at: null,
            body: "x\n\n<!-- hyperlocalise-sync:closed -->\n<!-- hyperlocalise-sync:fingerprint=cd34 -->",
            base: { ref: "main" },
          },
        ],
      });
      const writer = createGitHubContentSyncWriter(target());

      const found = await writer.findReview({
        sourceBranch: "hyperlocalise/translations-sync-1",
        targetBranch: "main",
      });

      expect(isOk(found) && found.value).toEqual({
        id: "9",
        url: "https://github.com/acme/web/pull/9",
        state: "closed",
        fingerprint: "cd34",
        closedBySync: true,
      });
      expect(octokit.rest.pulls.list).toHaveBeenCalledWith(
        expect.objectContaining({ head: "acme:hyperlocalise/translations-sync-1", state: "all" }),
      );
    });

    it("closes a pull request with the reason, keeping what it said", async () => {
      const writer = createGitHubContentSyncWriter(target());

      await writer.closeReview({ id: "5", reason: "Closed by Hyperlocalise." });

      expect(octokit.rest.pulls.update).toHaveBeenCalledWith(
        expect.objectContaining({
          pull_number: 5,
          state: "closed",
          body: "Closed by Hyperlocalise.\n\n<!-- hyperlocalise-sync:closed -->\n\n---\n\nnotes",
        }),
      );
    });

    it("reports a refused push as a connection problem", async () => {
      octokit.rest.git.createBlob.mockRejectedValueOnce(httpError(403));
      const writer = createGitHubContentSyncWriter(target());

      const result = await writer.commitFiles({
        branch: "b",
        startFrom: { branch: "main", commitSha: "head-sha" },
        message: "m",
        changes: [{ path: "a.json", content: Buffer.from("{}") }],
      });

      expect(isErr(result) && result.error.code).toBe("content_sync_connection_required");
    });
  });
});
