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

import type {
  ContentSyncBranchHead,
  ContentSyncFileChange,
  ContentSyncProviderError,
  ContentSyncRepositoryFile,
  ContentSyncRepositoryReader,
  ContentSyncRepositoryWriter,
  ContentSyncReview,
  ContentSyncReviewDetails,
} from "@/lib/agents/content-sync/content-sync-provider";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

const logger = createLogger("github-content-sync-repository");

/** Blobs uploaded at once for a commit. */
const BLOB_CONCURRENCY = 4;
/** GitHub lists at most this many files of one commit on a page. */
const COMMIT_FILES_PAGE = 300;
const COMMIT_FILES_PAGES = 10;

/** Hidden in the description: what content the pull request holds, and whether the sync closed it. */
const FINGERPRINT_MARK = /<!-- hyperlocalise-sync:fingerprint=([0-9a-f]+) -->/;
const CLOSED_MARK = "<!-- hyperlocalise-sync:closed -->";

export type GitHubContentSyncRepository = {
  octokit: Octokit;
  owner: string;
  repo: string;
};

function statusOf(error: unknown): number | null {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : null;
}

function readError(error: unknown): ContentSyncProviderError {
  const status = statusOf(error);
  if (status === 401 || status === 403) {
    return {
      code: "content_sync_connection_required",
      message:
        "GitHub refused the Hyperlocalise app. Check that it is still installed on this repository in Integrations.",
    };
  }
  if (status === 404) {
    return {
      code: "content_sync_repository_not_found",
      message: "The Hyperlocalise app can't see this repository any more.",
    };
  }
  logger.warn({ status }, "github refused a content sync read");
  return {
    code: "content_sync_provider_failed",
    message: "GitHub couldn't be reached. Try again shortly.",
  };
}

function writeError(error: unknown, what: "commit" | "review"): ContentSyncProviderError {
  const status = statusOf(error);
  logger.warn({ status, what }, "github refused a content sync write");
  if (status === 401 || status === 403) {
    return {
      code: "content_sync_connection_required",
      message:
        what === "commit"
          ? "GitHub refused the write: the Hyperlocalise app can't push here, or the sync branch (hyperlocalise/translations-…) is protected."
          : "GitHub refused the pull request: the Hyperlocalise app needs write access to pull requests.",
    };
  }
  if (status === 404) {
    return {
      code: "content_sync_repository_not_found",
      message: "The Hyperlocalise app can't see this repository any more.",
    };
  }
  if (status === 409 || status === 422) {
    return {
      code: "content_sync_provider_failed",
      message:
        what === "commit"
          ? "GitHub refused the commit. The sync branch may be protected, or the repository's rules may require another commit message, which you can set in the sync's settings."
          : "GitHub refused the pull request. The repository's rules may refuse the branch.",
    };
  }
  return {
    code: "content_sync_provider_failed",
    message: "GitHub didn't accept the translations. Try again later.",
  };
}

/**
 * The read half of the GitHub adapter, over the REST API with the app's installation token, so
 * a sync reads a branch's files without cloning it. Blob ids from the tree listing are kept, so
 * a file read at the same commit is fetched by id.
 */
export function createGitHubContentSyncReader(
  input: GitHubContentSyncRepository,
): ContentSyncRepositoryReader {
  const { octokit, owner, repo } = input;
  /** Blob ids by commit, then path, from the listings this reader made. */
  const blobs = new Map<string, Map<string, string>>();

  async function resolveBranchHead(options: {
    branch?: string | null;
  }): Promise<Result<ContentSyncBranchHead, ContentSyncProviderError>> {
    let branch = options.branch?.trim() || null;
    try {
      if (!branch) {
        const repository = await octokit.rest.repos.get({ owner, repo });
        branch = repository.data.default_branch;
      }
      const found = await octokit.rest.repos.getBranch({ owner, repo, branch });
      return ok({
        branch,
        commitSha: found.data.commit.sha,
        parentCommitShas: found.data.commit.parents.map((parent) => parent.sha),
        message: found.data.commit.commit.message,
      });
    } catch (error) {
      if (statusOf(error) === 404 && branch) {
        return err({
          code: "content_sync_branch_not_found",
          message: `The branch ${branch} was not found in this repository.`,
        });
      }
      return err(readError(error));
    }
  }

  /** The tree id of `folder` in the commit, walking one level at a time; null when absent. */
  async function folderTreeSha(commitSha: string, folder: string): Promise<string | null> {
    let treeSha = commitSha;
    for (const segment of folder.split("/").filter(Boolean)) {
      const level = await octokit.rest.git.getTree({ owner, repo, tree_sha: treeSha });
      const entry = level.data.tree.find((item) => item.path === segment && item.type === "tree");
      if (!entry?.sha) {
        return null;
      }
      treeSha = entry.sha;
    }
    return treeSha;
  }

  /**
   * Every file under a tree, with paths under `prefix`. GitHub truncates a recursive listing of a
   * very large tree, so a truncated one is listed again a level at a time.
   */
  async function listTree(
    treeSha: string,
    prefix: string,
    files: ContentSyncRepositoryFile[],
  ): Promise<void> {
    const joined = (path: string) => (prefix ? `${prefix}/${path}` : path);
    const recursive = await octokit.rest.git.getTree({
      owner,
      repo,
      tree_sha: treeSha,
      recursive: "true",
    });
    if (!recursive.data.truncated) {
      for (const entry of recursive.data.tree) {
        if (entry.type === "blob" && entry.path) {
          files.push({ path: joined(entry.path), contentId: entry.sha ?? null });
        }
      }
      return;
    }
    const level = await octokit.rest.git.getTree({ owner, repo, tree_sha: treeSha });
    for (const entry of level.data.tree) {
      if (!entry.path) {
        continue;
      }
      if (entry.type === "blob") {
        files.push({ path: joined(entry.path), contentId: entry.sha ?? null });
      } else if (entry.type === "tree" && entry.sha) {
        await listTree(entry.sha, joined(entry.path), files);
      }
    }
  }

  async function listFiles(options: {
    commitSha: string;
    folder: string;
  }): Promise<Result<ContentSyncRepositoryFile[], ContentSyncProviderError>> {
    const folder = options.folder.replace(/^\/+|\/+$/g, "");
    try {
      // List the provider folder only, so its size, not the repository's, is what counts.
      const treeSha = await folderTreeSha(options.commitSha, folder);
      const files: ContentSyncRepositoryFile[] = [];
      if (treeSha) {
        await listTree(treeSha, folder, files);
      }
      const known = new Map<string, string>();
      for (const file of files) {
        if (file.contentId) {
          known.set(file.path, file.contentId);
        }
      }
      blobs.set(options.commitSha, known);
      return ok(files);
    } catch (error) {
      return err(readError(error));
    }
  }

  async function blobIdOf(commitSha: string, path: string): Promise<string | null> {
    const known = blobs.get(commitSha)?.get(path);
    if (known) {
      return known;
    }
    const found = await octokit.rest.repos.getContent({ owner, repo, path, ref: commitSha });
    return !Array.isArray(found.data) && found.data.type === "file" ? found.data.sha : null;
  }

  async function readFile(options: {
    commitSha: string;
    path: string;
  }): Promise<Result<Buffer, ContentSyncProviderError>> {
    try {
      const sha = await blobIdOf(options.commitSha, options.path);
      if (!sha) {
        return err({
          code: "content_sync_file_not_found",
          message: `${options.path} is not a file in this commit.`,
        });
      }
      const blob = await octokit.rest.git.getBlob({ owner, repo, file_sha: sha });
      return ok(
        Buffer.from(blob.data.content, blob.data.encoding === "base64" ? "base64" : "utf8"),
      );
    } catch (error) {
      if (statusOf(error) === 404) {
        return err({
          code: "content_sync_file_not_found",
          message: `${options.path} is not in this commit.`,
        });
      }
      return err(readError(error));
    }
  }

  async function listCommitPaths(options: {
    commitSha: string;
  }): Promise<Result<string[] | null, ContentSyncProviderError>> {
    const paths = new Set<string>();
    try {
      for (let page = 1; page <= COMMIT_FILES_PAGES; page += 1) {
        const commit = await octokit.rest.repos.getCommit({
          owner,
          repo,
          ref: options.commitSha,
          per_page: COMMIT_FILES_PAGE,
          page,
        });
        const files = commit.data.files ?? [];
        for (const file of files) {
          paths.add(file.filename);
          if (file.previous_filename) {
            paths.add(file.previous_filename);
          }
        }
        if (files.length < COMMIT_FILES_PAGE) {
          return ok([...paths]);
        }
      }
      return ok(null);
    } catch (error) {
      return err(readError(error));
    }
  }

  return { resolveBranchHead, listFiles, readFile, listCommitPaths };
}

type PullRequest = ContentSyncReviewDetails & {
  number: number;
  body: string;
  baseBranch: string | null;
};

function parsePullRequest(value: {
  number: number;
  html_url: string;
  state: string;
  merged_at?: string | null;
  body?: string | null;
  base?: { ref?: string } | null;
}): PullRequest {
  const body = value.body ?? "";
  return {
    id: String(value.number),
    number: value.number,
    url: value.html_url,
    state: value.merged_at ? "merged" : value.state === "open" ? "open" : "closed",
    body,
    fingerprint: FINGERPRINT_MARK.exec(body)?.[1] ?? null,
    closedBySync: body.includes(CLOSED_MARK),
    baseBranch: value.base?.ref ?? null,
  };
}

/**
 * The write half of the GitHub adapter. A sync's branch is rebuilt as one commit on the current
 * target each run (a new commit on the target's commit, then the branch moved to it), so a
 * closed or merged pull request, a moved target or a hand commit on the branch never leaves it
 * stale.
 */
export function createGitHubContentSyncWriter(
  input: GitHubContentSyncRepository,
): ContentSyncRepositoryWriter {
  const { octokit, owner, repo } = input;

  async function commitFiles(options: {
    branch: string;
    startFrom: ContentSyncBranchHead;
    message: string;
    changes: ContentSyncFileChange[];
  }): Promise<Result<{ commitSha: string }, ContentSyncProviderError>> {
    try {
      const base = await octokit.rest.git.getCommit({
        owner,
        repo,
        commit_sha: options.startFrom.commitSha,
      });
      const entries = await mapWithConcurrency(
        options.changes,
        BLOB_CONCURRENCY,
        async (change) => {
          if ("delete" in change) {
            return { path: change.path, mode: "100644" as const, type: "blob" as const, sha: null };
          }
          const blob = await octokit.rest.git.createBlob({
            owner,
            repo,
            content: change.content.toString("base64"),
            encoding: "base64",
          });
          return {
            path: change.path,
            mode: "100644" as const,
            type: "blob" as const,
            sha: blob.data.sha,
          };
        },
      );
      const tree = await octokit.rest.git.createTree({
        owner,
        repo,
        base_tree: base.data.tree.sha,
        tree: entries,
      });
      const commit = await octokit.rest.git.createCommit({
        owner,
        repo,
        message: options.message,
        tree: tree.data.sha,
        parents: [options.startFrom.commitSha],
      });
      const ref = `heads/${options.branch}`;
      try {
        await octokit.rest.git.updateRef({ owner, repo, ref, sha: commit.data.sha, force: true });
      } catch (error) {
        // GitHub answers 422 for a branch that isn't there yet.
        if (statusOf(error) !== 422 && statusOf(error) !== 404) {
          throw error;
        }
        await octokit.rest.git.createRef({
          owner,
          repo,
          ref: `refs/${ref}`,
          sha: commit.data.sha,
        });
      }
      return ok({ commitSha: commit.data.sha });
    } catch (error) {
      return err(writeError(error, "commit"));
    }
  }

  /** The branch's own pull requests, newest first; forks' are left out by the `head` filter. */
  async function listPullRequests(
    sourceBranch: string,
  ): Promise<Result<PullRequest[], ContentSyncProviderError>> {
    try {
      const pulls = await octokit.rest.pulls.list({
        owner,
        repo,
        head: `${owner}:${sourceBranch}`,
        state: "all",
        sort: "created",
        direction: "desc",
        per_page: 20,
      });
      return ok(pulls.data.map(parsePullRequest));
    } catch (error) {
      return err(writeError(error, "review"));
    }
  }

  /** An open one into the target first, else the oldest open one, else the newest of any state. */
  function pick(pulls: PullRequest[], targetBranch: string): PullRequest | null {
    const open = pulls.filter((pull) => pull.state === "open");
    return open.find((pull) => pull.baseBranch === targetBranch) ?? open.at(-1) ?? pulls[0] ?? null;
  }

  async function findReview(options: {
    sourceBranch: string;
    targetBranch: string;
  }): Promise<Result<ContentSyncReviewDetails | null, ContentSyncProviderError>> {
    const pulls = await listPullRequests(options.sourceBranch);
    if (isErr(pulls)) {
      return err(pulls.error);
    }
    const pull = pick(pulls.value, options.targetBranch);
    return ok(
      pull
        ? {
            id: pull.id,
            url: pull.url,
            state: pull.state,
            fingerprint: pull.fingerprint,
            closedBySync: pull.closedBySync,
          }
        : null,
    );
  }

  async function upsertReview(options: {
    sourceBranch: string;
    targetBranch: string;
    title: string;
    description: string;
    fingerprint: string;
  }): Promise<Result<ContentSyncReview, ContentSyncProviderError>> {
    const body = `${options.description}\n\n<!-- hyperlocalise-sync:fingerprint=${options.fingerprint} -->`;
    const pulls = await listPullRequests(options.sourceBranch);
    if (isErr(pulls)) {
      return err(pulls.error);
    }
    const current = pick(
      pulls.value.filter((pull) => pull.state === "open"),
      options.targetBranch,
    );
    try {
      // The title is left alone once open, so a reviewer's edits to it survive the next run.
      const result = current
        ? await octokit.rest.pulls.update({
            owner,
            repo,
            pull_number: current.number,
            body,
            ...(current.baseBranch !== options.targetBranch ? { base: options.targetBranch } : {}),
          })
        : await octokit.rest.pulls.create({
            owner,
            repo,
            head: options.sourceBranch,
            base: options.targetBranch,
            title: options.title,
            body,
          });
      return ok({ id: String(result.data.number), url: result.data.html_url });
    } catch (error) {
      return err(writeError(error, "review"));
    }
  }

  async function closeReview(options: {
    id: string;
    reason: string;
  }): Promise<Result<void, ContentSyncProviderError>> {
    const pullNumber = Number.parseInt(options.id, 10);
    try {
      // The reason and the mark go in with the close, so a later run knows the sync closed it;
      // what the description said before stays underneath.
      const current = await octokit.rest.pulls.get({ owner, repo, pull_number: pullNumber });
      const previous = (current.data.body ?? "").replace(FINGERPRINT_MARK, "").trim();
      await octokit.rest.pulls.update({
        owner,
        repo,
        pull_number: pullNumber,
        state: "closed",
        body: [`${options.reason}\n\n${CLOSED_MARK}`, previous].filter(Boolean).join("\n\n---\n\n"),
      });
      return ok(undefined);
    } catch (error) {
      return err(writeError(error, "review"));
    }
  }

  async function deleteBranch(branch: string): Promise<Result<void, ContentSyncProviderError>> {
    try {
      await octokit.rest.git.deleteRef({ owner, repo, ref: `heads/${branch}` });
      return ok(undefined);
    } catch (error) {
      const status = statusOf(error);
      return status === 404 || status === 422 ? ok(undefined) : err(writeError(error, "commit"));
    }
  }

  return { commitFiles, upsertReview, findReview, closeReview, deleteBranch };
}
