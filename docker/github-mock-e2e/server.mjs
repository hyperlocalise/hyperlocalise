// Stands in for GitHub: a GitHub App and its installations, repositories, pull requests and checks
// from Vercel's emulator (https://github.com/vercel-labs/emulate), and Git itself from
// docker/git-server-e2e.
//
// - The app calls https://api.github.com, and the `git` in its sandbox https://github.com.
//   docker/mock-gateway-e2e answers there and passes each call on to port 4140, so the code under
//   test is unchanged. Tests and their browser use the port itself.
// - The emulator has no Git: its branches and files are records of its own. So the Git repositories
//   are the source, and what they hold is copied to the emulator before it answers a call about one.
// - One emulator serves every test. Each test makes an account with its own name.
//
// What this adds to the emulator:
//
// - Clone, fetch and push, with the token of an installation. It must cover the repository, with
//   `contents` read, or write to push.
// - The page that installs the app, without a button: it installs and goes back to the app at once.
// - GET /installation/repositories, and DELETE /app/installations/{id}.
// - A pull request from a branch that does not exist, or a second one from the same branch, is
//   refused, as on GitHub. The emulator would make the branch.
// - The app's webhooks, each with an id of its own, and the push event after a `git push`.
// - The files of a pull request, a person's permission on a repository, and reactions to comments.
// - The commits of a pull request's branch are also in the repository it goes to, as
//   refs/pull/{number}/head, for one from a fork too.
// - A branch with the parents of its last commit. Files, trees, commits and branches made through the
//   Git database API are written to the Git repository. The API's other ways to change files and
//   branches are refused with 501, as they would change the emulator's records only.
//
// Test controls, on the same port:
//
//   POST /_e2e/accounts    { login, repositories: [{ name, private, defaultBranch, files, date }] }
//                          makes an organization. `files` is text by path, committed at `date` or
//                          else now. Answers each repository's { id, fullName }
//   GET  /_e2e/repositories/{owner}/{name}          { branches, pullRequests }
//   GET  /_e2e/repositories/{owner}/{name}/files?ref=<branch or commit>   every file, as text by path
//   POST /_e2e/repositories/{owner}/{name}/commits  { branch, message, files } from a colleague. A
//                          null text deletes the file, and a new branch starts from the default one.
//                          Sends the push event, and answers { commit, deliveries }
//   POST /_e2e/repositories/{owner}/{name}/pulls/{number}/merge   by a reviewer. Sends the events, and
//                          answers { commit, deliveries }
//   POST /_e2e/repositories/{owner}/{name}/people   { login, permission, bot }. Permission is `admin`,
//                          `maintain`, `write`, `triage`, `read`, or null for someone outside
//   POST /_e2e/repositories/{owner}/{name}/pulls    { author, branch, title, files, draft, fork } opens
//                          a pull request to the default branch, with one commit. With `fork`, the
//                          branch is in the author's copy. Answers { number, commit, deliveries }
//   POST /_e2e/repositories/{owner}/{name}/pulls/{number}/commits   { files } adds a commit
//   PATCH /_e2e/repositories/{owner}/{name}/pulls/{number}          { state, draft } closes or reopens
//                          it, or marks it ready. Both answer { commit, deliveries }
//   GET  /_e2e/repositories/{owner}/{name}/pulls/{number}/comments  every comment, with its author,
//                          reactions, and file when it is on a line
//   POST /_e2e/repositories/{owner}/{name}/pulls/{number}/comments  { author, body, path, line }. With
//                          a path, on a line of the change. Answers { id, deliveries }
//   POST /_e2e/deliveries/{id}/redeliver   sends an event again, as the button on GitHub does
//
// A delivery is { id, event, body, signature, status, response }, with what the app answered.
import { AsyncLocalStorage } from "node:async_hooks";
import { execFile } from "node:child_process";
import { createHmac, randomInt, randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import path from "node:path";
import { promisify } from "node:util";

import { createServer as createEmulator } from "@emulators/core";
import {
  createAppKeyResolver,
  getGitHubStore,
  githubPlugin,
  seedFromConfig,
} from "@emulators/github";

import {
  basicCredentials,
  GitServer,
  parseGitHttpRequest,
  temporaryGitRoot,
} from "./git-server.mjs";

const PORT = 4140;
/** Web addresses in the emulator's answers start with it. */
const GITHUB_URL = "https://github.com";
const NO_COMMIT = "0".repeat(40);
/** What Hyperlocalise's GitHub App may do, and what it hears about. */
const APP_PERMISSIONS = {
  checks: "write",
  contents: "write",
  issues: "write",
  metadata: "read",
  pull_requests: "write",
};
const APP_EVENTS = [
  "installation",
  "issue_comment",
  "pull_request",
  "pull_request_review_comment",
  "push",
];
/** The part of the API that makes files, trees, commits and branches one by one. */
const GIT_DATABASE_PATH = /^\/repos\/[^/]+\/[^/]+\/git\/(blobs|trees|commits|refs)(?:\/(.+))?$/;
/** The API's ways to change files and branches. */
const GIT_WRITE_PATH = /^\/repos\/[^/]+\/[^/]+\/(contents|git|merges|branches|pulls\/\d+\/merge)(\/|$)/;

function setting(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const APP_ID = Number(setting("GITHUB_APP_ID"));
const APP_SLUG = setting("GITHUB_APP_SLUG");
/** The account that the app writes comments with. */
const BOT_LOGIN = `${APP_SLUG}[bot]`;
const WEBHOOK_SECRET = setting("GITHUB_APP_WEBHOOK_SECRET");
const WEBHOOK_URL = setting("GITHUB_WEBHOOK_URL");
/** Where GitHub sends a person who has installed the app. */
const SETUP_URL = setting("GITHUB_SETUP_URL");

const gitRoot = await temporaryGitRoot();
const git = new GitServer(gitRoot);
/** id -> an event sent to the app */
const deliveries = new Map();
/** While a control runs, the events it sends. */
const sentEvents = new AsyncLocalStorage();
/** comment's id -> the reactions to it, as { content, login } */
const reactions = new Map();
/** repository's full name -> the last copy to the emulator. They run one after the other. */
const copies = new Map();

/** An answer other than a success, thrown from anywhere in a handler. */
class HttpError extends Error {
  constructor(status, message, errors) {
    super(message);
    this.status = status;
    this.body = { message, ...(errors ? { errors } : {}) };
  }
}

const notFound = () => new HttpError(404, "Not Found");

// ---- The emulator -------------------------------------------------------------------------------

/** The emulator's GitHub, with the calls it lacks. */
const pluginWithInstallationCalls = {
  ...githubPlugin,
  register(app, store, webhooks, baseUrl, tokenMap, ...rest) {
    const gh = getGitHubStore(store);
    app.get("/installation/repositories", async (c) => {
      const access = c.get("authUser")?.installation;
      if (!access) return c.json({ message: "Bad credentials" }, 401);
      const size = Math.min(Number(c.req.query("per_page") ?? 30), 100);
      const page = Number(c.req.query("page") ?? 1);
      const covered = gh.repos.all().filter((repository) => covers(access, repository));
      if (covered.length > page * size) {
        const next = new URL(c.req.url);
        next.searchParams.set("page", String(page + 1));
        c.header("Link", `<${next}>; rel="next"`);
      }
      // The emulator's own answer for a repository has everything GitHub sends.
      const headers = { authorization: c.req.header("Authorization") };
      const repositories = await Promise.all(
        covered.slice((page - 1) * size, page * size).map(async ({ id }) => {
          const response = await app.fetch(new Request(`${baseUrl}/repositories/${id}`, { headers }));
          return response.json();
        }),
      );
      return c.json({
        total_count: covered.length,
        repository_selection: access.repositorySelection,
        repositories,
      });
    });
    app.delete("/app/installations/:id", (c) => {
      const authApp = c.get("authApp");
      if (!authApp) return c.json({ message: "A JSON web token could not be decoded" }, 401);
      const installation = findInstallation(Number(c.req.param("id")));
      if (!installation) return c.json({ message: "Not Found" }, 404);
      gh.appInstallations.delete(installation.id);
      for (const [token, user] of tokenMap) {
        if (user.installation?.installationId === installation.installation_id) {
          tokenMap.delete(token);
        }
      }
      // GitHub tells the app too, after it has answered.
      void deliver("installation", {
        action: "deleted",
        installation: { id: installation.installation_id, account: { login: installation.account_login } },
        sender: { login: installation.account_login, type: "Organization" },
      });
      return c.body(null, 204);
    });
    registerPullRequestCalls(app);
    githubPlugin.register(app, store, webhooks, baseUrl, tokenMap, ...rest);
  },
};

/** The calls that the emulator answers in another way than GitHub, or not at all. */
function registerPullRequestCalls(app) {
  const repositoryOf = (c) => findRepository(`${c.req.param("owner")}/${c.req.param("repo")}`);
  const missing = (c) => c.json({ message: "Not Found" }, 404);
  app.get("/repos/:owner/:repo/branches/:branch{.+}", async (c, next) => {
    const repository = repositoryOf(c);
    const access = c.get("authUser")?.installation;
    const name = c.req.param("branch");
    const heads = repository && access && covers(access, repository)
      ? await git.branches(repository.full_name)
      : {};
    if (!heads[name]) return next();
    const { parents, message } = await git.describeCommit(repository.full_name, heads[name]);
    return c.json({
      name,
      commit: { sha: heads[name], commit: { message }, parents: parents.map((sha) => ({ sha })) },
      protected: false,
    });
  });
  app.get("/repos/:owner/:repo/collaborators/:username/permission", (c) => {
    const repository = repositoryOf(c);
    const access = c.get("authUser")?.installation;
    const user = gh.users.findOneBy("login", c.req.param("username"));
    if (!repository || !access || !covers(access, repository) || !user) return missing(c);
    const role = roleOf(repository, user);
    // `permission` knows only four words. The exact role is in `role_name`.
    const permission = { maintain: "write", triage: "read" }[role] ?? role;
    return c.json({ permission, role_name: role, user: { login: user.login, id: user.id } });
  });
  app.get("/repos/:owner/:repo/pulls/:number/files", async (c) => {
    const repository = repositoryOf(c);
    const access = c.get("authUser")?.installation;
    const pull = repository && findPull(repository, Number(c.req.param("number")));
    if (!pull || !access || !covers(access, repository)) return missing(c);
    const size = Math.min(Number(c.req.query("per_page") ?? 30), 100);
    const page = Number(c.req.query("page") ?? 1);
    const statuses = { A: "added", D: "removed", M: "modified" };
    const files = await pullChanges(repository, pull);
    return c.json(
      files
        .slice((page - 1) * size, page * size)
        .map(({ status, path: filename }) => ({ filename, status: statuses[status] })),
    );
  });
  app.post("/repos/:owner/:repo/pulls/:number/comments/:id/replies", async (c) => {
    const { body } = await c.req.json();
    const comments = c.req.url.replace(/\/[^/]+\/replies$/, "");
    return app.fetch(
      new Request(comments, {
        method: "POST",
        headers: { authorization: c.req.header("Authorization") ?? "" },
        body: JSON.stringify({ body, in_reply_to_id: Number(c.req.param("id")) }),
      }),
    );
  });
  for (const kind of ["issues", "pulls"]) {
    app.post(`/repos/:owner/:repo/${kind}/comments/:id/reactions`, async (c) => {
      const id = Number(c.req.param("id"));
      const comment = gh.comments.get(id);
      const access = c.get("authUser")?.installation;
      if (!access || comment?.repo_id !== repositoryOf(c)?.id) return missing(c);
      const { content } = await c.req.json();
      reactions.set(id, [...(reactions.get(id) ?? []), { content, login: BOT_LOGIN }]);
      return c.json({ id, content }, 201);
    });
  }
}

let appKeyResolver;
const { app, store, webhooks, tokenMap } = createEmulator(pluginWithInstallationCalls, {
  port: PORT,
  baseUrl: GITHUB_URL,
  appKeyResolver: (appId) => appKeyResolver(appId),
});
appKeyResolver = createAppKeyResolver(store);
const gh = getGitHubStore(store);

seedFromConfig(store, GITHUB_URL, {
  // As on GitHub, a token nobody issued gets 401.
  strict_scopes: true,
  users: [{ login: BOT_LOGIN, name: "Hyperlocalise" }],
  apps: [
    {
      app_id: APP_ID,
      slug: APP_SLUG,
      name: "Hyperlocalise",
      private_key: Buffer.from(setting("GITHUB_APP_PRIVATE_KEY"), "base64").toString("utf8"),
      permissions: APP_PERMISSIONS,
      events: APP_EVENTS,
    },
  ],
});

gh.users.update(gh.users.findOneBy("login", BOT_LOGIN).id, { type: "Bot" });

// The emulator's own deliveries can share an id, and nobody sees what the app answered.
webhooks.dispatch = async (event, _action, payload, owner, name) => {
  const repository = name && findRepository(`${owner}/${name}`);
  if (repository) await deliverForRepository(event, repository, payload);
};

function findInstallation(id) {
  return gh.appInstallations.all().find((installation) => installation.installation_id === id);
}

function findRepository(fullName) {
  return gh.repos
    .all()
    .find((repository) => repository.full_name.toLowerCase() === fullName.toLowerCase());
}

function findPull(repository, number) {
  return gh.pullRequests.findBy("repo_id", repository.id).find((pull) => pull.number === number);
}

/** A person's role on a repository. Each person is given one by a control, or has none. */
function roleOf(repository, user) {
  const collaborator = gh.collaborators
    .findBy("repo_id", repository.id)
    .find((candidate) => candidate.user_id === user.id);
  return collaborator?.permission ?? "none";
}

/** Whether an installation, or its token, reaches a repository. */
function covers(access, repository) {
  return (
    repository.owner_type === access.accountType &&
    repository.owner_id === access.accountId &&
    (access.repositorySelection === "all" || access.repositoryIds.includes(repository.id))
  );
}

// ---- Webhooks -----------------------------------------------------------------------------------

async function send(delivery) {
  try {
    const response = await fetch(WEBHOOK_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "GitHub-Hookshot/e2e",
        "x-github-delivery": delivery.id,
        "x-github-event": delivery.event,
        "x-hub-signature-256": delivery.signature,
      },
      body: delivery.body,
    });
    delivery.status = response.status;
    delivery.response = await response.text();
  } catch (error) {
    // GitHub does not send it again by itself.
    console.error(`github-mock: ${delivery.event} did not reach the app: ${error.message}`);
    delivery.status = null;
    delivery.response = null;
  }
  return delivery;
}

function deliver(event, payload) {
  const body = JSON.stringify(payload);
  const digest = createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex");
  const delivery = { id: randomUUID(), event, body, signature: `sha256=${digest}` };
  deliveries.set(delivery.id, delivery);
  const sent = send(delivery);
  sentEvents.getStore()?.push(sent);
  return sent;
}

/** Sends an event of a repository to the app, once for each installation that covers it. */
function deliverForRepository(event, repository, payload) {
  if (!APP_EVENTS.includes(event)) return [];
  const installations = gh.appInstallations.all().filter((installation) =>
    covers(
      {
        accountType: installation.account_type,
        accountId: installation.account_id,
        repositorySelection: installation.repository_selection,
        repositoryIds: installation.repository_ids,
      },
      repository,
    ),
  );
  return Promise.all(
    installations.map(({ installation_id: id }) =>
      deliver(event, { ...payload, installation: { id } }),
    ),
  );
}

async function deliverPush(repository, { branch, before, after, sender }) {
  const [changes, commit] = after
    ? await Promise.all([
        git.commitChanges(repository.full_name, after),
        git.describeCommit(repository.full_name, after),
      ])
    : [[], null];
  const paths = (status) =>
    changes.filter((change) => change.status === status).map((change) => change.path);
  const headCommit = commit && {
    id: commit.id,
    message: commit.message,
    timestamp: commit.date,
    author: { name: commit.authorName, email: commit.authorEmail },
    added: paths("A"),
    removed: paths("D"),
    modified: paths("M"),
  };
  return deliverForRepository("push", repository, {
    ref: `refs/heads/${branch}`,
    before: before ?? NO_COMMIT,
    after: after ?? NO_COMMIT,
    created: !before,
    deleted: !after,
    forced: Boolean(
      before && after && !(await git.isAncestor(repository.full_name, before, after)),
    ),
    commits: headCommit ? [headCommit] : [],
    head_commit: headCommit,
    repository: repositoryJson(repository),
    pusher: { name: sender },
    sender: { login: sender },
  });
}

function repositoryJson(repository) {
  const [login] = repository.full_name.split("/");
  return {
    id: repository.id,
    name: repository.name,
    full_name: repository.full_name,
    private: repository.private,
    archived: repository.archived,
    default_branch: repository.default_branch,
    html_url: `${GITHUB_URL}/${repository.full_name}`,
    owner: { login, id: repository.owner_id, type: repository.owner_type },
  };
}

// ---- Copying the Git repositories to the emulator -----------------------------------------------

/** A repository's emulator records of one kind, by their commit, tree or file id. */
function knownIds(collection, repository) {
  return new Set(collection.findBy("repo_id", repository.id).map(({ sha }) => sha));
}

const gitDirectory = (repository) => path.join(gitRoot, `${repository.full_name}.git`);

async function runGit(...args) {
  const { stdout } = await promisify(execFile)("git", args);
  return stdout.trim();
}

/** Runs git in a repository, with `input` to read and `env` added to its settings. */
async function runGitIn(repository, args, { input = "", env = {} } = {}) {
  const run = promisify(execFile)("git", [`--git-dir=${gitDirectory(repository)}`, ...args], {
    env: { ...process.env, ...env },
  });
  // Git can finish before it reads its input. Its exit code says whether it worked.
  run.child.stdin.on("error", () => {});
  run.child.stdin.end(input);
  const { stdout } = await run;
  return stdout.trim();
}

function rootTree(repository, commit) {
  return runGit(`--git-dir=${gitDirectory(repository)}`, "rev-parse", `${commit}^{tree}`);
}

/** What a pull request changes, as { status, path }, since it left the branch it goes to. */
async function pullChanges(repository, pull) {
  const output = await runGit(
    `--git-dir=${gitDirectory(repository)}`,
    "diff",
    "--no-renames",
    "--name-status",
    `${pull.base_ref}...${pull.head_sha}`,
  );
  return output
    .split("\n")
    .filter(Boolean)
    .map((line) => ({ status: line[0], path: line.split("\t")[1] }));
}

async function copyFiles(repository, commit, treeId) {
  const trees = knownIds(gh.trees, repository);
  const blobs = knownIds(gh.blobs, repository);
  const entries = await git.listTree(repository.full_name, commit, { recursive: true });
  for (const { type, id, path: file } of entries) {
    if (type !== "blob" || blobs.has(id)) continue;
    const { content } = await git.readFile(repository.full_name, commit, file);
    blobs.add(id);
    gh.blobs.insert({
      repo_id: repository.id,
      sha: id,
      node_id: `B_${id}`,
      content: content.toString("base64"),
      encoding: "base64",
      size: content.length,
    });
  }
  const sizes = new Map(
    gh.blobs.findBy("repo_id", repository.id).map(({ sha, size }) => [sha, size]),
  );
  const folders = [
    { id: treeId, path: "" },
    ...entries.filter(({ type }) => type === "tree"),
  ];
  for (const folder of folders) {
    if (trees.has(folder.id)) continue;
    trees.add(folder.id);
    gh.trees.insert({
      repo_id: repository.id,
      sha: folder.id,
      node_id: `T_${folder.id}`,
      tree: entries
        .filter(({ path: file }) => path.posix.dirname(file) === (folder.path || "."))
        .map(({ mode, type, id, path: file }) => ({
          path: path.posix.basename(file),
          mode,
          type,
          sha: id,
          ...(type === "blob" ? { size: sizes.get(id) } : {}),
        })),
      truncated: false,
    });
  }
}

async function copyCommits(repository, head) {
  const known = knownIds(gh.commits, repository);
  const missing = [head];
  while (missing.length > 0) {
    const id = missing.pop();
    if (known.has(id)) continue;
    known.add(id);
    const commit = await git.describeCommit(repository.full_name, id);
    const treeId = await rootTree(repository, id);
    await copyFiles(repository, id, treeId);
    gh.commits.insert({
      repo_id: repository.id,
      sha: id,
      node_id: `C_${id}`,
      message: commit.message,
      author_name: commit.authorName,
      author_email: commit.authorEmail,
      author_date: commit.date,
      committer_name: commit.authorName,
      committer_email: commit.authorEmail,
      committer_date: commit.date,
      tree_sha: treeId,
      parent_shas: commit.parents,
      user_id: null,
    });
    missing.push(...commit.parents);
  }
}

/** Gives the emulator the branches, commits and files that the Git repository has now. */
function copyToEmulator(repository) {
  const copy = async () => {
    const heads = await git.branches(repository.full_name);
    const pulls = gh.pullRequests.findBy("repo_id", repository.id);
    // The commits of a fork are not on a branch here.
    const forkHeads = pulls
      .filter((pull) => pull.head_repo_id !== repository.id)
      .map((pull) => pull.head_sha);
    for (const head of new Set([...Object.values(heads), ...forkHeads])) {
      await copyCommits(repository, head);
    }

    const branches = gh.branches.findBy("repo_id", repository.id);
    const refs = gh.refs.findBy("repo_id", repository.id);
    for (const branch of branches) if (!heads[branch.name]) gh.branches.delete(branch.id);
    for (const ref of refs) {
      if (ref.ref.startsWith("refs/heads/") && !heads[ref.ref.slice("refs/heads/".length)]) {
        gh.refs.delete(ref.id);
      }
    }
    for (const [name, sha] of Object.entries(heads)) {
      const branch = branches.find((candidate) => candidate.name === name);
      if (branch) gh.branches.update(branch.id, { sha });
      else gh.branches.insert({ repo_id: repository.id, name, sha, protected: false });
      const ref = refs.find((candidate) => candidate.ref === `refs/heads/${name}`);
      if (ref) gh.refs.update(ref.id, { sha });
      else {
        gh.refs.insert({
          repo_id: repository.id,
          ref: `refs/heads/${name}`,
          sha,
          node_id: `REF_${repository.id}_${name}`,
        });
      }
    }
    // An open pull request follows its branch. A merged or closed one keeps its last commit.
    for (const pull of pulls) {
      const isHere = pull.head_repo_id === repository.id;
      if (isHere && pull.state === "open" && heads[pull.head_ref]) {
        gh.pullRequests.update(pull.id, { head_sha: heads[pull.head_ref] });
      }
    }
  };
  const next = (copies.get(repository.id) ?? Promise.resolve()).then(copy, copy);
  copies.set(
    repository.id,
    next.catch(() => {}),
  );
  return next;
}

// ---- GitHub's API -------------------------------------------------------------------------------

function refuseImpossiblePull(repository, body) {
  const { head = "", base = "" } = JSON.parse(body.toString("utf8"));
  const branch = head.split(":").at(-1);
  const invalid = (error) => new HttpError(422, "Validation Failed", [error]);
  const exists = (name) =>
    gh.branches.findBy("repo_id", repository.id).some((candidate) => candidate.name === name);
  for (const [field, name] of [
    ["head", branch],
    ["base", base],
  ]) {
    if (!exists(name)) throw invalid({ resource: "PullRequest", field, code: "invalid" });
  }
  const isOpen = gh.pullRequests
    .findBy("repo_id", repository.id)
    .some((pull) => pull.state === "open" && pull.head_ref === branch && pull.base_ref === base);
  if (isOpen) {
    throw invalid({
      resource: "PullRequest",
      code: "custom",
      message: `A pull request already exists for ${head}.`,
    });
  }
}

/** Makes a file, tree, commit or branch in the Git repository, or moves or deletes a branch. */
async function writeGitDatabase(repository, request, kind, name, body) {
  const token = request.headers.get("authorization")?.split(" ").at(-1);
  const access = tokenMap.get(token)?.installation;
  if (!access || !covers(access, repository)) throw notFound();
  if (access.permissions.contents !== "write") {
    throw new HttpError(403, "Resource not accessible by integration");
  }
  const input = body.length > 0 ? JSON.parse(body.toString("utf8")) : {};
  const created = (sha, more) => Response.json({ sha, ...more }, { status: 201 });
  const known = (id) =>
    runGitIn(repository, ["cat-file", "-e", id]).catch(() => {
      throw new HttpError(422, "Object does not exist");
    });

  if (request.method === "POST" && kind === "blobs") {
    const content = Buffer.from(input.content, input.encoding === "base64" ? "base64" : "utf8");
    return created(await runGitIn(repository, ["hash-object", "-w", "--stdin"], { input: content }));
  }
  if (request.method === "POST" && kind === "trees") {
    const index = path.join(gitRoot, `index-${randomUUID()}`);
    const env = { GIT_INDEX_FILE: index };
    try {
      await runGitIn(repository, ["read-tree", input.base_tree ?? "--empty"], { env });
      const lines = input.tree.map(({ mode, sha, path: file }) =>
        // Mode 0 takes the file out.
        sha === null ? `0 ${NO_COMMIT}\t${file}` : `${mode} ${sha}\t${file}`,
      );
      await runGitIn(repository, ["update-index", "--index-info"], {
        env,
        input: `${lines.join("\n")}\n`,
      });
      return created(await runGitIn(repository, ["write-tree"], { env }));
    } finally {
      await rm(index, { force: true });
    }
  }
  if (request.method === "POST" && kind === "commits") {
    const parents = (input.parents ?? []).flatMap((parent) => ["-p", parent]);
    const email = `${BOT_LOGIN}@users.noreply.github.com`;
    const sha = await runGitIn(repository, ["commit-tree", input.tree, ...parents], {
      input: input.message,
      env: {
        GIT_AUTHOR_NAME: BOT_LOGIN,
        GIT_AUTHOR_EMAIL: email,
        GIT_COMMITTER_NAME: BOT_LOGIN,
        GIT_COMMITTER_EMAIL: email,
      },
    });
    return created(sha, { tree: { sha: input.tree }, message: input.message });
  }
  if (kind !== "refs") throw notFound();

  const isNew = request.method === "POST";
  const ref = isNew ? input.ref : `refs/${name}`;
  const branch = ref.replace("refs/heads/", "");
  const before = await git.branches(repository.full_name);
  if (isNew && before[branch]) throw new HttpError(422, "Reference already exists");
  if (!isNew && !before[branch]) throw new HttpError(422, "Reference does not exist");
  if (request.method === "DELETE") {
    await runGitIn(repository, ["update-ref", "-d", ref]);
  } else {
    await known(input.sha);
    const isForward =
      isNew ||
      input.force ||
      (await git.isAncestor(repository.full_name, before[branch], input.sha));
    if (!isForward) throw new HttpError(422, "Update is not a fast forward");
    await runGitIn(repository, ["update-ref", ref, input.sha]);
  }
  // GitHub tells the app too, after it has answered.
  sendPushedBranches(repository, before).catch((error) => console.error("github-mock:", error));
  if (request.method === "DELETE") return new Response(null, { status: 204 });
  return Response.json({ ref, object: { type: "commit", sha: input.sha } }, { status: isNew ? 201 : 200 });
}

async function handleApi(request, url, body) {
  const [, owner, name] = /^\/repos\/([^/]+)\/([^/]+)/.exec(url.pathname) ?? [];
  const repository = owner && findRepository(`${owner}/${name}`);
  if (repository) {
    const [, kind, rest] = GIT_DATABASE_PATH.exec(decodeURIComponent(url.pathname)) ?? [];
    if (request.method !== "GET" && kind) {
      return writeGitDatabase(repository, request, kind, rest, body);
    }
    if (request.method !== "GET" && GIT_WRITE_PATH.test(url.pathname)) {
      console.error(`github-mock: not supported: ${request.method} ${url.pathname}`);
      throw new HttpError(501, "The GitHub mock changes files and branches with git only.");
    }
    await copyToEmulator(repository);
    if (request.method === "POST" && url.pathname.endsWith("/pulls")) {
      refuseImpossiblePull(repository, body);
    }
  }
  const response = await app.fetch(
    new Request(url, {
      method: request.method,
      headers: request.headers,
      body: body.length > 0 ? body : undefined,
    }),
  );
  if (response.status >= 400) {
    console.error(`github-mock: ${response.status} for ${request.method} ${url.pathname}`);
  }
  return response;
}

/** The page where a person picks an account and its repositories, and installs the app. */
function installApp(url) {
  // GitHub asks for these two on the page. The app leaves them out, so tests add them.
  const account = gh.orgs.findOneBy("login", url.searchParams.get("account") ?? "");
  const names = url.searchParams.get("repositories")?.split(",");
  if (!account) throw notFound();
  const installed = gh.appInstallations.all().find(({ account_id: id }) => id === account.id);
  const selection = {
    repository_selection: names ? "selected" : "all",
    repository_ids: (names ?? []).map((name) => findRepository(`${account.login}/${name}`).id),
  };
  if (installed) gh.appInstallations.update(installed.id, selection);
  const { installation_id: id } =
    installed ??
    gh.appInstallations.insert({
      // Not counted up from 1: the app's database can outlive this container.
      installation_id: randomInt(1_000_000, 2 ** 31),
      app_id: APP_ID,
      account_type: "Organization",
      account_id: account.id,
      account_login: account.login,
      ...selection,
      permissions: APP_PERMISSIONS,
      events: APP_EVENTS,
      suspended_at: null,
    });
  const location = new URL(SETUP_URL);
  location.searchParams.set("installation_id", String(id));
  location.searchParams.set("setup_action", installed ? "update" : "install");
  const state = url.searchParams.get("state");
  if (state) location.searchParams.set("state", state);
  return new Response(null, { status: 302, headers: { location: location.toString() } });
}

// ---- Git ----------------------------------------------------------------------------------------

/** Answers a clone, fetch or push. The app signs in with the token of an installation. */
async function handleGit(req, res, gitRequest) {
  const credentials = basicCredentials(req);
  const refuse = (status, message, headers = {}) => {
    req.resume();
    res.writeHead(status, { "content-type": "text/plain", ...headers });
    res.end(message);
  };
  const repository = findRepository(gitRequest.repository);
  const access = credentials && tokenMap.get(credentials.password)?.installation;
  if (credentials && !access) return refuse(401, "Bad credentials");
  // git asks without a password first, and sends it when it is asked for one.
  if (!access && (gitRequest.push || !repository || repository.private)) {
    return refuse(401, "Authentication required", { "www-authenticate": 'Basic realm="GitHub"' });
  }
  // Also when it exists: GitHub does not say so to someone who may not see it.
  if (!repository || (access && !covers(access, repository) && repository.private)) {
    return refuse(404, "Repository not found.");
  }
  const permission = access?.permissions.contents;
  if (gitRequest.push && (permission !== "write" || !covers(access, repository))) {
    return refuse(403, "Write access to repository not granted.");
  }
  if (repository.private && !permission) return refuse(403, "Resource not accessible.");

  const named = { ...gitRequest, repository: repository.full_name };
  if (gitRequest.action !== "git-receive-pack") return git.handleHttp(req, res, named);

  const before = await git.branches(repository.full_name);
  res.on("close", () => {
    sendPushedBranches(repository, before).catch((error) => console.error("github-mock:", error));
  });
  return git.handleHttp(req, res, named);
}

async function sendPushedBranches(repository, before) {
  const after = await git.branches(repository.full_name);
  for (const branch of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (before[branch] === after[branch]) continue;
    await deliverPush(repository, {
      branch,
      before: before[branch],
      after: after[branch],
      sender: BOT_LOGIN,
    });
  }
}

// ---- Test controls ------------------------------------------------------------------------------

async function createAccount({ login, repositories = [] }) {
  if (gh.orgs.findOneBy("login", login)) throw new HttpError(409, `${login} exists`);
  seedFromConfig(store, GITHUB_URL, {
    orgs: [{ login, name: login }],
    repos: repositories.map((repository) => ({
      owner: login,
      name: repository.name,
      private: repository.private ?? true,
      default_branch: repository.defaultBranch ?? "main",
      // The Git repository has the first commit.
      auto_init: false,
    })),
  });
  const created = [];
  for (const { name, files, defaultBranch, date } of repositories) {
    const { id, full_name: fullName } = findRepository(`${login}/${name}`);
    await git.create(fullName, { files, defaultBranch, date });
    created.push({ id: String(id), fullName });
  }
  return { login, repositories: created };
}

async function commitFiles(repository, { branch, message, files }) {
  const name = repository.full_name;
  const before = await git.branchHead(name, branch);
  const commit = await git.commit(name, {
    branch,
    from: before ?? (await git.branchHead(name, repository.default_branch)),
    message,
    changes: Object.entries(files).map(([file, content]) => ({ path: file, content })),
  });
  const sent = await deliverPush(repository, { branch, before, after: commit, sender: "colleague" });
  return { commit, deliveries: sent };
}

async function mergePull(repository, number) {
  await copyToEmulator(repository);
  const pull = gh.pullRequests
    .findBy("repo_id", repository.id)
    .find((candidate) => candidate.number === number && candidate.state === "open");
  if (!pull) throw notFound();
  const before = await git.branchHead(repository.full_name, pull.base_ref);
  const commit = await git.merge(repository.full_name, {
    branch: pull.base_ref,
    commit: pull.head_sha,
    message: `Merge pull request #${number} from ${pull.head_ref}`,
  });
  const now = new Date().toISOString();
  gh.pullRequests.update(pull.id, {
    state: "closed",
    merged: true,
    merged_at: now,
    closed_at: now,
    merge_commit_sha: commit,
  });
  const push = await deliverPush(repository, {
    branch: pull.base_ref,
    before,
    after: commit,
    sender: "colleague",
  });
  const closed = await deliverForRepository("pull_request", repository, {
    action: "closed",
    number,
    pull_request: {
      number,
      state: "closed",
      merged: true,
      title: pull.title,
      html_url: `${GITHUB_URL}/${repository.full_name}/pull/${number}`,
      head: { ref: pull.head_ref, sha: pull.head_sha },
      base: { ref: pull.base_ref, sha: before },
    },
    repository: repositoryJson(repository),
    sender: { login: "colleague" },
  });
  return { commit, deliveries: [...push, ...closed] };
}

/** Runs a control, and answers with the events it sent and what the app said to each. */
async function withDeliveries(control) {
  const sent = [];
  const result = await sentEvents.run(sent, control);
  return { ...result, deliveries: await Promise.all(sent) };
}

/** Makes a person or bot, or gives them another role on the repository. */
function setPerson(repository, { login, permission = null, bot = false }) {
  if (!gh.users.findOneBy("login", login)) {
    seedFromConfig(store, GITHUB_URL, { users: [{ login }] });
    if (bot) gh.users.update(gh.users.findOneBy("login", login).id, { type: "Bot" });
  }
  const user = gh.users.findOneBy("login", login);
  const current = gh.collaborators
    .findBy("repo_id", repository.id)
    .find((collaborator) => collaborator.user_id === user.id);
  if (current) gh.collaborators.delete(current.id);
  if (permission) {
    gh.collaborators.insert({ repo_id: repository.id, user_id: user.id, permission });
  }
  return { id: user.id, login };
}

function findPerson(login) {
  const user = gh.users.findOneBy("login", login);
  if (!user) throw new HttpError(422, `${login} is not a person here`);
  return user;
}

const senderJson = ({ id, login, type }) => ({ id, login, type });

function deliverPull(repository, pull, action, sender) {
  const headRepository = gh.repos.get(pull.head_repo_id);
  return deliverForRepository("pull_request", repository, {
    action,
    number: pull.number,
    pull_request: {
      number: pull.number,
      state: pull.state,
      draft: pull.draft,
      merged: pull.merged,
      title: pull.title,
      html_url: `${GITHUB_URL}/${repository.full_name}/pull/${pull.number}`,
      user: senderJson(gh.users.get(pull.user_id)),
      head: { ref: pull.head_ref, sha: pull.head_sha, repo: repositoryJson(headRepository) },
      base: { ref: pull.base_ref, sha: pull.base_sha, repo: repositoryJson(repository) },
    },
    repository: repositoryJson(repository),
    sender: senderJson(sender),
  });
}

/** The author's own copy of a repository, which the app is not installed on. */
async function forkFor(repository, author) {
  const fullName = `${author.login}/${repository.name}`;
  const existing = findRepository(fullName);
  if (existing) return existing;
  seedFromConfig(store, GITHUB_URL, {
    repos: [
      {
        owner: author.login,
        name: repository.name,
        private: repository.private,
        default_branch: repository.default_branch,
        auto_init: false,
      },
    ],
  });
  const fork = findRepository(fullName);
  gh.repos.update(fork.id, { fork: true, forked_from_id: repository.id });
  await runGit("clone", "--quiet", "--bare", gitDirectory(repository), gitDirectory(fork));
  return findRepository(fullName);
}

/** Commits to the branch of a pull request, which may be in a fork. */
async function commitToPullBranch(repository, headRepository, { branch, message, files, author }) {
  if (headRepository.id === repository.id) {
    const { commit } = await commitFiles(repository, { branch, message, files });
    return commit;
  }
  const name = headRepository.full_name;
  return git.commit(name, {
    branch,
    from:
      (await git.branchHead(name, branch)) ??
      (await git.branchHead(name, headRepository.default_branch)),
    message,
    changes: Object.entries(files).map(([file, content]) => ({ path: file, content })),
    author: { name: author.login },
  });
}

/** Keeps the pull request's commits in the repository it goes to, as GitHub does. */
function keepPullCommits(repository, headRepository, branch, number) {
  return runGit(
    `--git-dir=${gitDirectory(repository)}`,
    "fetch",
    "--quiet",
    gitDirectory(headRepository),
    `+refs/heads/${branch}:refs/pull/${number}/head`,
  );
}

async function openPull(repository, input) {
  const { branch, title, files, draft = false, fork = false } = input;
  const author = findPerson(input.author);
  const headRepository = fork ? await forkFor(repository, author) : repository;
  const commit = await commitToPullBranch(repository, headRepository, {
    branch,
    message: title,
    files,
    author,
  });
  await copyToEmulator(headRepository);
  await copyToEmulator(repository);
  const now = new Date().toISOString();
  const number =
    1 + Math.max(0, ...gh.issues.findBy("repo_id", repository.id).map((issue) => issue.number));
  const shared = {
    node_id: `PR_${repository.id}_${number}`,
    number,
    repo_id: repository.id,
    title,
    body: null,
    state: "open",
    locked: false,
    user_id: author.id,
    assignee_ids: [],
    label_ids: [],
    milestone_id: null,
    comments: 0,
    closed_at: null,
    created_at: now,
    updated_at: now,
  };
  gh.issues.insert({
    ...shared,
    state_reason: null,
    active_lock_reason: null,
    closed_by_id: null,
    is_pull_request: true,
  });
  const pull = gh.pullRequests.insert({
    ...shared,
    head_ref: branch,
    head_sha: commit,
    head_repo_id: headRepository.id,
    base_ref: repository.default_branch,
    base_sha: await git.branchHead(repository.full_name, repository.default_branch),
    base_repo_id: repository.id,
    merged: false,
    merged_at: null,
    merged_by_id: null,
    merge_commit_sha: null,
    mergeable: true,
    mergeable_state: "clean",
    review_comments: 0,
    commits: 1,
    additions: 0,
    deletions: 0,
    changed_files: Object.keys(files).length,
    draft,
    requested_reviewer_ids: [],
    requested_team_ids: [],
    auto_merge: null,
  });
  await keepPullCommits(repository, headRepository, branch, number);
  await copyToEmulator(repository);
  await deliverPull(repository, pull, "opened", author);
  return { number, commit };
}

async function commitToPull(repository, number, { files }) {
  const pull = findPull(repository, number);
  if (!pull) throw notFound();
  const author = gh.users.get(pull.user_id);
  const headRepository = gh.repos.get(pull.head_repo_id);
  const commit = await commitToPullBranch(repository, headRepository, {
    branch: pull.head_ref,
    message: "Update",
    files,
    author,
  });
  if (pull.state === "open") {
    await keepPullCommits(repository, headRepository, pull.head_ref, number);
    const updated = gh.pullRequests.update(pull.id, { head_sha: commit });
    await copyToEmulator(headRepository);
    await copyToEmulator(repository);
    await deliverPull(repository, updated, "synchronize", author);
  }
  return { commit };
}

async function changePull(repository, number, { state, draft }) {
  const pull = findPull(repository, number);
  if (!pull || pull.merged) throw notFound();
  const author = gh.users.get(pull.user_id);
  if (state && state !== pull.state) {
    const change = { state, closed_at: state === "closed" ? new Date().toISOString() : null };
    const issue = gh.issues.findBy("repo_id", repository.id).find((row) => row.number === number);
    gh.issues.update(issue.id, change);
    const updated = gh.pullRequests.update(pull.id, change);
    await deliverPull(repository, updated, state === "closed" ? "closed" : "reopened", author);
  }
  if (draft !== undefined && draft !== pull.draft) {
    const updated = gh.pullRequests.update(pull.id, { draft });
    const action = draft ? "converted_to_draft" : "ready_for_review";
    await deliverPull(repository, updated, action, author);
  }
  return { commit: pull.head_sha };
}

/** Writes a comment on a pull request, or on a line of its change. */
async function commentOnPull(repository, number, { author: login, body, path: file, line }) {
  const pull = findPull(repository, number);
  if (!pull) throw notFound();
  const author = findPerson(login);
  const now = new Date().toISOString();
  const comment = gh.comments.insert({
    node_id: `C_${randomUUID()}`,
    repo_id: repository.id,
    issue_number: file ? null : number,
    pull_number: file ? number : null,
    commit_sha: file ? pull.head_sha : null,
    body,
    user_id: author.id,
    in_reply_to_id: null,
    path: file ?? null,
    position: null,
    line: line ?? null,
    side: file ? "RIGHT" : null,
    subject_type: file ? "line" : null,
    comment_type: file ? "review" : "issue",
    review_id: null,
  });
  const pullUrl = `${GITHUB_URL}/${repository.full_name}/pull/${number}`;
  const payload = {
    action: "created",
    comment: {
      id: comment.id,
      body,
      user: senderJson(author),
      created_at: now,
      updated_at: now,
      html_url: `${pullUrl}#${file ? "discussion_r" : "issuecomment-"}${comment.id}`,
      ...(file ? { path: file, line, side: "RIGHT", commit_id: pull.head_sha } : {}),
    },
    repository: repositoryJson(repository),
    sender: senderJson(author),
  };
  if (file) {
    await deliverForRepository("pull_request_review_comment", repository, {
      ...payload,
      pull_request: {
        number,
        title: pull.title,
        head: { ref: pull.head_ref, sha: pull.head_sha },
        base: { ref: pull.base_ref, sha: pull.base_sha },
      },
    });
  } else {
    await deliverForRepository("issue_comment", repository, {
      ...payload,
      issue: { number, title: pull.title, state: pull.state, pull_request: { html_url: pullUrl } },
    });
  }
  return { id: comment.id };
}

function pullComments(repository, number) {
  return gh.comments
    .findBy("repo_id", repository.id)
    .filter((comment) => (comment.issue_number ?? comment.pull_number) === number)
    .map((comment) => ({
      id: comment.id,
      author: gh.users.get(comment.user_id)?.login,
      body: comment.body,
      path: comment.path,
      line: comment.line,
      inReplyTo: comment.in_reply_to_id,
      reactions: reactions.get(comment.id) ?? [],
    }));
}

async function describeRepository(repository) {
  await copyToEmulator(repository);
  return {
    branches: await git.branches(repository.full_name),
    pullRequests: gh.pullRequests.findBy("repo_id", repository.id).map((pull) => ({
      number: pull.number,
      title: pull.title,
      body: pull.body,
      state: pull.state,
      merged: pull.merged,
      head: pull.head_ref,
      headCommit: pull.head_sha,
      base: pull.base_ref,
      author: gh.users.get(pull.user_id)?.login,
    })),
  };
}

async function handleControl(request, url, body) {
  const { method } = request;
  const input = () => JSON.parse(body.toString("utf8"));
  if (method === "POST" && url.pathname === "/_e2e/accounts") {
    return Response.json(await createAccount(input()), { status: 201 });
  }
  const deliveryId = /^\/_e2e\/deliveries\/([^/]+)\/redeliver$/.exec(url.pathname)?.[1];
  if (method === "POST" && deliveries.has(deliveryId)) {
    return Response.json(await send({ ...deliveries.get(deliveryId) }));
  }
  const [, fullName, rest = ""] =
    /^\/_e2e\/repositories\/([^/]+\/[^/]+)(?:\/(.+))?$/.exec(url.pathname) ?? [];
  const repository = fullName && findRepository(fullName);
  if (!repository) throw notFound();
  if (method === "GET" && !rest) return Response.json(await describeRepository(repository));
  if (method === "GET" && rest === "files") {
    const ref = url.searchParams.get("ref") ?? repository.default_branch;
    const commit = await git.resolve(repository.full_name, ref);
    if (!commit) throw notFound();
    return Response.json({ files: await git.readFiles(repository.full_name, commit) });
  }
  if (method === "POST" && rest === "commits") {
    return Response.json(await commitFiles(repository, input()), { status: 201 });
  }
  if (method === "POST" && rest === "people") {
    return Response.json(setPerson(repository, input()), { status: 201 });
  }
  if (method === "POST" && rest === "pulls") {
    return Response.json(await withDeliveries(() => openPull(repository, input())), {
      status: 201,
    });
  }
  const [, pullNumber, action = ""] = /^pulls\/(\d+)(?:\/(\w+))?$/.exec(rest) ?? [];
  const number = Number(pullNumber);
  if (method === "GET" && action === "comments") {
    return Response.json({ comments: pullComments(repository, number) });
  }
  const pullControl = {
    "POST merge": () => mergePull(repository, number),
    "POST commits": () => commitToPull(repository, number, input()),
    "POST comments": () => commentOnPull(repository, number, input()),
    "PATCH ": () => changePull(repository, number, input()),
  }[`${method} ${action}`];
  if (pullNumber && pullControl) {
    return Response.json(
      // A merge says itself which event came first.
      action === "merge" ? await pullControl() : await withDeliveries(pullControl),
    );
  }
  throw notFound();
}

// ---- Server -------------------------------------------------------------------------------------

async function handle(req, res) {
  const gitRequest = parseGitHttpRequest(req.url);
  if (gitRequest) return handleGit(req, res, gitRequest);

  // The address the app used, which the links to further pages start with.
  const url = new URL(req.url, `https://${req.headers.host}`);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  // Not `connection` and the like, which belong to this hop.
  const headers = new Headers();
  for (const name of ["accept", "authorization", "content-type", "user-agent"]) {
    if (req.headers[name]) headers.set(name, req.headers[name]);
  }
  const request = { method: req.method, headers };

  let response;
  try {
    if (url.pathname === "/health") response = Response.json({ ok: true });
    else if (url.pathname.startsWith("/_e2e/")) response = await handleControl(request, url, body);
    else if (url.pathname === `/apps/${APP_SLUG}/installations/new`) response = installApp(url);
    else response = await handleApi(request, url, body);
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    response = Response.json(error.body, { status: error.status });
  }
  res.writeHead(response.status, Object.fromEntries(response.headers));
  return res.end(Buffer.from(await response.arrayBuffer()));
}

createHttpServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error("github-mock:", error);
    if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ message: "github_mock_failed" }));
  });
}).listen(PORT, "0.0.0.0", () => console.log(`github-mock: GitHub on port ${PORT}`));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
