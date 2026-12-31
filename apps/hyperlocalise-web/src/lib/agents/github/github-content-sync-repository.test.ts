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

type FakeTreeEntry = { type: "blob" | "tree"; path: string; sha: string };

/** A small repository: trees by id, one level each. */
const FAKE_TREES: Record<string, FakeTreeEntry[]> = {
  "head-sha": [
    { type: "tree", path: "locales", sha: "tree-locales" },
    { type: "blob", path: "README.md", sha: "blob-readme" },
  ],
  "tree-locales": [
    { type: "blob", path: "en.json", sha: "blob-en" },
    { type: "tree", path: "nested", sha: "tree-nested" },
  ],
  "tree-nested": [{ type: "blob", path: "fr.json", sha: "blob-fr" }],
};

function flattenTree(sha: string, prefix = ""): FakeTreeEntry[] {
  return (FAKE_TREES[sha] ?? []).flatMap((entry) => {
    const path = prefix ? `${prefix}/${entry.path}` : entry.path;
    return [{ ...entry, path }, ...(entry.type === "tree" ? flattenTree(entry.sha, path) : [])];
  });
}

function fakeOctokit(options: { truncatedTrees?: ReadonlySet<string> } = {}) {
  return {
    rest: {
      repos: {
        get: vi.fn(async () => ({ data: { default_branch: "main" } })),
        getBranch: vi.fn(async ({ branch }: { branch: string }) => {
          if (branch !== "main") {
            throw httpError(404);
          }
          return {
            data: {
              commit: {
                sha: "head-sha",
                commit: { message: "Texts" },
                parents: [{ sha: "parent-sha" }],
              },
            },
          };
        }),
        getContent: vi.fn(async () => ({ data: { type: "file", sha: "blob-other" } })),
        getCommit: vi.fn(async () => ({
          data: {
            files: [{ filename: "locales/fr.json" }, { filename: "b", previous_filename: "a" }],
          },
        })),
      },
      git: {
        getTree: vi.fn(
          async ({ tree_sha, recursive }: { tree_sha: string; recursive?: string }) => {
            if (!recursive) {
              return { data: { truncated: false, tree: FAKE_TREES[tree_sha] ?? [] } };
            }
            if (options.truncatedTrees?.has(tree_sha)) {
              return { data: { truncated: true, tree: flattenTree(tree_sha).slice(0, 1) } };
            }
            return { data: { truncated: false, tree: flattenTree(tree_sha) } };
          },
        ),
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
        message: "Texts",
      });

      const missing = await reader.resolveBranchHead({ branch: "release" });
      expect(isErr(missing) && missing.error.code).toBe("content_sync_branch_not_found");
    });

    it("lists the folder's own tree and reads its files by blob id", async () => {
      const reader = createGitHubContentSyncReader(target());

      const files = await reader.listFiles({ commitSha: "head-sha", folder: "locales/" });
      expect(isOk(files) && files.value).toEqual([
        { path: "locales/en.json", contentId: "blob-en" },
        { path: "locales/nested/fr.json", contentId: "blob-fr" },
      ]);
      // The repository root is never listed recursively, only the folder.
      expect(octokit.rest.git.getTree).not.toHaveBeenCalledWith(
        expect.objectContaining({ tree_sha: "head-sha", recursive: "true" }),
      );

      const content = await reader.readFile({ commitSha: "head-sha", path: "locales/en.json" });
      expect(isOk(content) && content.value.toString("utf8")).toBe("content of blob-en");
      expect(octokit.rest.repos.getContent).not.toHaveBeenCalled();
    });

    it("lists a tree GitHub cuts short a level at a time, so no file is missed", async () => {
      octokit = fakeOctokit({ truncatedTrees: new Set(["head-sha", "tree-locales"]) });
      const reader = createGitHubContentSyncReader(target());

      const files = await reader.listFiles({ commitSha: "head-sha", folder: "" });

      expect(isOk(files) && files.value).toEqual([
        { path: "locales/en.json", contentId: "blob-en" },
        { path: "locales/nested/fr.json", contentId: "blob-fr" },
        { path: "README.md", contentId: "blob-readme" },
      ]);
    });

    it("lists nothing for a folder the commit does not have", async () => {
      const reader = createGitHubContentSyncReader(target());

      const files = await reader.listFiles({ commitSha: "head-sha", folder: "missing/dir" });

      expect(isOk(files) && files.value).toEqual([]);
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
