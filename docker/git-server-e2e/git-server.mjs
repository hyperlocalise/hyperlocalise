// Real Git repositories for the mocks of code hosts, such as docker/gitlab-mock-e2e. A mock copies
// this file into its image and imports it. It keeps bare repositories in a folder, changes and reads
// them for the mock's API, and answers `git clone`, `fetch` and `push` over HTTP.
//
// - It needs the `git` command and git-http-backend (Alpine: `git` and `git-daemon`), and no
//   packages.
// - It checks no permissions. The mock decides who may read or push before it calls `handleHttp`.
// - Repositories are named by the caller, such as "acme/web", and are created only by `create`.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const REPOSITORY_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]*(\/[A-Za-z0-9_][A-Za-z0-9._-]*)+$/;
const FILE_MODE = "100644";
/** The object id that takes a file out of the index. */
const DELETED = "0".repeat(40);
/** `git-upload-pack` serves clone and fetch, `git-receive-pack` serves push. */
const HTTP_PATH = /^\/(.+?)(?:\.git)?\/(info\/refs|git-upload-pack|git-receive-pack)$/;

export class GitError extends Error {}

/** Runs git and returns its output as bytes. */
function git(args, { env = {}, input } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn("git", args, {
      env: { ...process.env, ...env, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" },
    });
    const output = [];
    const errors = [];
    child.stdout.on("data", (chunk) => output.push(chunk));
    child.stderr.on("data", (chunk) => errors.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) return resolve(Buffer.concat(output));
      const reason = Buffer.concat(errors).toString("utf8").trim();
      return reject(new GitError(`git ${args.find((arg) => !arg.startsWith("-"))}: ${reason}`));
    });
    // git may end without reading everything. Its exit code says what went wrong.
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

async function gitText(args, options) {
  return (await git(args, options)).toString("utf8").trim();
}

/**
 * What a smart HTTP request asks for: the repository, and whether it pushes. Null for any other
 * request.
 */
export function parseGitHttpRequest(requestUrl) {
  const url = new URL(requestUrl, "http://git");
  const match = HTTP_PATH.exec(decodeURIComponent(url.pathname));
  if (!match) return null;
  const service = match[2] === "info/refs" ? url.searchParams.get("service") : match[2];
  if (service !== "git-upload-pack" && service !== "git-receive-pack") return null;
  return { repository: match[1], action: match[2], push: service === "git-receive-pack" };
}

/** The user and password of a request's Basic authorization, or null. */
export function basicCredentials(req) {
  const encoded = /^Basic (.+)$/i.exec(req.headers.authorization ?? "")?.[1];
  if (!encoded) return null;
  const decoded = Buffer.from(encoded, "base64").toString("utf8");
  const separator = decoded.indexOf(":");
  return separator < 0
    ? null
    : { username: decoded.slice(0, separator), password: decoded.slice(separator + 1) };
}

export class GitServer {
  #root;
  /** repository -> the last change to it. Changes to one repository run one after the other. */
  #changes = new Map();

  constructor(root) {
    this.#root = root;
  }

  #dir(repository) {
    if (!REPOSITORY_NAME.test(repository) || repository.includes("..")) {
      throw new GitError(`invalid repository name: ${repository}`);
    }
    return path.join(this.#root, `${repository}.git`);
  }

  #git(repository, args, options) {
    return git([`--git-dir=${this.#dir(repository)}`, ...args], options);
  }

  async #text(repository, args, options) {
    return (await this.#git(repository, args, options)).toString("utf8").trim();
  }

  #serially(repository, change) {
    const previous = this.#changes.get(repository) ?? Promise.resolve();
    const next = previous.then(change, change);
    this.#changes.set(repository, next.catch(() => {}));
    return next;
  }

  /** Makes a repository, in place of one with the same name, with one commit that holds `files`. */
  async create(repository, { defaultBranch = "main", files = {}, date } = {}) {
    const dir = this.#dir(repository);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    await gitText(["init", "--quiet", "--bare", `--initial-branch=${defaultBranch}`, dir]);
    // As code hosts do: a client may fetch one commit by its id, and push.
    await this.#text(repository, ["config", "uploadpack.allowAnySHA1InWant", "true"]);
    await this.#text(repository, ["config", "http.receivepack", "true"]);
    return this.commit(repository, {
      branch: defaultBranch,
      message: "Initial commit",
      changes: Object.entries(files).map(([file, content]) => ({ path: file, content })),
      date,
    });
  }

  /**
   * Commits `changes` and points `branch` at the commit. The commit starts from `from`, or else from
   * the branch. Each change is { path, content }, with the text, the bytes, { base64 } as tests send
   * a file that is not text, or null to delete the file.
   * `date` is when it was made, such as "2026-05-01T09:00:00Z". Without it, that is now.
   * Returns the commit's id.
   */
  commit(repository, { branch, from, message, changes, author = {}, date }) {
    return this.#serially(repository, async () => {
      const parent = from ?? (await this.branchHead(repository, branch));
      const temporary = await mkdtemp(path.join(tmpdir(), "git-index-"));
      const env = {
        GIT_INDEX_FILE: path.join(temporary, "index"),
        GIT_AUTHOR_NAME: author.name ?? "E2E",
        GIT_AUTHOR_EMAIL: author.email ?? "e2e@example.test",
        GIT_COMMITTER_NAME: author.name ?? "E2E",
        GIT_COMMITTER_EMAIL: author.email ?? "e2e@example.test",
        ...(date && { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }),
      };
      try {
        await this.#git(repository, ["read-tree", ...(parent ? [parent] : ["--empty"])], { env });
        const entries = [];
        for (const { path: file, content } of changes) {
          if (content === null) {
            entries.push(`0 ${DELETED}\t${file}\0`);
            continue;
          }
          const blob = await this.#text(repository, ["hash-object", "-w", "--stdin"], {
            input: content.base64 === undefined ? content : Buffer.from(content.base64, "base64"),
          });
          entries.push(`${FILE_MODE} ${blob}\t${file}\0`);
        }
        await this.#git(repository, ["update-index", "-z", "--index-info"], {
          env,
          input: entries.join(""),
        });
        const tree = await this.#text(repository, ["write-tree"], { env });
        const commit = await this.#text(
          repository,
          ["commit-tree", tree, ...(parent ? ["-p", parent] : []), "-F", "-"],
          { env, input: message },
        );
        await this.#git(repository, ["update-ref", `refs/heads/${branch}`, commit]);
        return commit;
      } finally {
        await rm(temporary, { recursive: true, force: true });
      }
    });
  }

  /** The commit a branch name, tag or commit id names, or null. */
  async resolve(repository, revision) {
    if (!revision || revision.startsWith("-")) return null;
    return this.#text(repository, [
      "rev-parse",
      "--verify",
      "--quiet",
      "--end-of-options",
      `${revision}^{commit}`,
    ]).catch(() => null);
  }

  /** The commit at the head of a branch, or null when there is no such branch. */
  branchHead(repository, branch) {
    return this.resolve(repository, `refs/heads/${branch}`);
  }

  /** The branches, by name, with the commit at the head of each. */
  async branches(repository) {
    const output = await this.#text(repository, [
      "for-each-ref",
      "--format=%(refname:lstrip=2) %(objectname)",
      "refs/heads",
    ]);
    return Object.fromEntries(
      output
        .split("\n")
        .filter(Boolean)
        .map((line) => line.split(" ")),
    );
  }

  /** Points a branch at a commit, and makes the branch when it is new. */
  setBranch(repository, branch, commit) {
    return this.#serially(repository, () =>
      this.#text(repository, ["update-ref", `refs/heads/${branch}`, commit]),
    );
  }

  deleteBranch(repository, branch) {
    return this.#serially(repository, () =>
      this.#text(repository, ["update-ref", "-d", `refs/heads/${branch}`]),
    );
  }

  /** A commit's id, title, message, author, date and parents. */
  async describeCommit(repository, commit) {
    const output = await this.#git(repository, [
      "show",
      "--no-patch",
      "--format=%H%x00%P%x00%an%x00%ae%x00%cI%x00%B",
      commit,
    ]);
    const [id, parents, authorName, authorEmail, date, ...message] = output
      .toString("utf8")
      .split("\0");
    const text = message.join("\0").trim();
    return {
      id,
      parents: parents.split(" ").filter(Boolean),
      authorName,
      authorEmail,
      date,
      message: text,
      title: text.split("\n")[0],
    };
  }

  /**
   * Everything under a folder of a commit, or in the whole commit, as { mode, type, id, path }.
   * `type` is "blob" or "tree". Without `recursive`, only what is directly in the folder.
   */
  async listTree(repository, commit, { folder = "", recursive = false } = {}) {
    const output = await this.#git(repository, [
      "ls-tree",
      "-z",
      ...(recursive ? ["-r", "-t"] : []),
      commit,
      ...(folder ? ["--", `${folder}/`] : []),
    ]);
    return (
      output
        .toString("utf8")
        .split("\0")
        .filter(Boolean)
        .map((line) => {
          const [details, file] = line.split("\t");
          const [mode, type, id] = details.split(" ");
          return { mode, type, id, path: file };
        })
        // With -t, git also lists the folder itself and the ones above it.
        .filter((entry) => !folder || entry.path.startsWith(`${folder}/`))
    );
  }

  /** A file's { id, content } at a commit, or null when it is not there. */
  async readFile(repository, commit, file) {
    const id = await this.#text(repository, [
      "rev-parse",
      "--verify",
      "--quiet",
      "--end-of-options",
      `${commit}:${file}`,
    ]).catch(() => null);
    if (!id) return null;
    const content = await this.#git(repository, ["cat-file", "blob", id]).catch(() => null);
    return content && { id, content };
  }

  /** Every file at a commit, as text by path. */
  async readFiles(repository, commit) {
    const files = {};
    for (const entry of await this.listTree(repository, commit, { recursive: true })) {
      if (entry.type !== "blob") continue;
      files[entry.path] = (await this.readFile(repository, commit, entry.path)).content.toString(
        "utf8",
      );
    }
    return files;
  }

  /** What a commit changed against its first parent, as { status, path }: A, M or D. */
  async commitChanges(repository, commit) {
    const output = await this.#git(repository, [
      "diff-tree",
      "--root",
      "--no-commit-id",
      "--no-renames",
      "--name-status",
      "-r",
      "-z",
      "-m",
      "--first-parent",
      commit,
    ]);
    const parts = output.toString("utf8").split("\0").filter(Boolean);
    const changes = [];
    for (let index = 0; index < parts.length; index += 2) {
      changes.push({ status: parts[index], path: parts[index + 1] });
    }
    return changes;
  }

  /** Whether `ancestor` is `commit` or one of the commits before it. */
  async isAncestor(repository, ancestor, commit) {
    return this.#git(repository, ["merge-base", "--is-ancestor", ancestor, commit]).then(
      () => true,
      () => false,
    );
  }

  /** Merges `commit` into a branch with a merge commit. Throws when the two do not merge cleanly. */
  merge(repository, { branch, commit, message, author = {} }) {
    return this.#serially(repository, async () => {
      const head = await this.branchHead(repository, branch);
      const tree = await this.#text(repository, ["merge-tree", "--write-tree", head, commit]);
      const env = {
        GIT_AUTHOR_NAME: author.name ?? "E2E",
        GIT_AUTHOR_EMAIL: author.email ?? "e2e@example.test",
        GIT_COMMITTER_NAME: author.name ?? "E2E",
        GIT_COMMITTER_EMAIL: author.email ?? "e2e@example.test",
      };
      const merged = await this.#text(
        repository,
        ["commit-tree", tree, "-p", head, "-p", commit, "-F", "-"],
        { env, input: message },
      );
      await this.#git(repository, ["update-ref", `refs/heads/${branch}`, merged]);
      return merged;
    });
  }

  /**
   * Answers a request that `parseGitHttpRequest` recognised, with git's own HTTP server. The caller
   * has checked that the repository exists and that the person may use it.
   */
  handleHttp(req, res, { repository, action }) {
    const url = new URL(req.url, "http://git");
    this.#dir(repository);
    const backend = spawn("git", ["http-backend"], {
      env: {
        ...process.env,
        GIT_PROJECT_ROOT: this.#root,
        GIT_HTTP_EXPORT_ALL: "1",
        PATH_INFO: `/${repository}.git/${action}`,
        REQUEST_METHOD: req.method,
        QUERY_STRING: url.search.slice(1),
        CONTENT_TYPE: req.headers["content-type"] ?? "",
        ...(req.headers["content-length"] ? { CONTENT_LENGTH: req.headers["content-length"] } : {}),
        ...(req.headers["content-encoding"]
          ? { HTTP_CONTENT_ENCODING: req.headers["content-encoding"] }
          : {}),
        // Protocol version 2, when the client asks for it.
        ...(req.headers["git-protocol"] ? { GIT_PROTOCOL: req.headers["git-protocol"] } : {}),
      },
    });
    req.pipe(backend.stdin);
    backend.stdin.on("error", () => {});
    backend.stderr.on("data", (chunk) => console.error(`git-server: ${chunk}`));
    backend.on("error", (error) => {
      console.error("git-server:", error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    // The answer starts with CGI headers and an empty line. The rest is the body.
    let head = Buffer.alloc(0);
    backend.stdout.on("data", (chunk) => {
      if (res.headersSent) {
        res.write(chunk);
        return;
      }
      head = Buffer.concat([head, chunk]);
      const end = head.indexOf("\r\n\r\n");
      if (end < 0) return;
      let status = 200;
      const headers = {};
      for (const line of head.subarray(0, end).toString("latin1").split("\r\n")) {
        const separator = line.indexOf(":");
        const name = line.slice(0, separator).toLowerCase();
        const value = line.slice(separator + 1).trim();
        if (name === "status") status = Number.parseInt(value, 10);
        else headers[name] = value;
      }
      res.writeHead(status, headers);
      res.write(head.subarray(end + 4));
    });
    backend.on("close", () => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  }
}

/** An empty folder for a mock's repositories. It goes with the container. */
export async function temporaryGitRoot() {
  const root = path.join(tmpdir(), `git-server-${randomUUID()}`);
  await mkdir(root, { recursive: true });
  return root;
}
