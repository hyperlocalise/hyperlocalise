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
// - The API's own ways to change files and branches are refused with 501, as they would change the
//   emulator's records and not the Git repository.
//
// Test controls, on the same port:
//
//   POST /_e2e/accounts    { login, repositories: [{ name, private, defaultBranch, files }] }
//                          makes an organization. `files` is text by path. Answers each repository's
//                          { id, fullName }
//   GET  /_e2e/repositories/{owner}/{name}          { branches, pullRequests }
//   GET  /_e2e/repositories/{owner}/{name}/files?ref=<branch or commit>   every file, as text by path
//   POST /_e2e/repositories/{owner}/{name}/commits  { branch, message, files } from a colleague. A
//                          null text deletes the file, and a new branch starts from the default one.
//                          Sends the push event, and answers { commit, deliveries }
//   POST /_e2e/repositories/{owner}/{name}/pulls/{number}/merge   by a reviewer. Sends the events, and
//                          answers { commit, deliveries }
//   POST /_e2e/deliveries/{id}/redeliver   sends an event again, as the button on GitHub does
//
// A delivery is { id, event, body, signature, status, response }, with what the app answered.
import { execFile } from "node:child_process";
import { createHmac, randomInt, randomUUID } from "node:crypto";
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
const APP_EVENTS = ["installation", "pull_request", "push"];
/** The API's ways to change files and branches. */
const GIT_WRITE_PATH = /^\/repos\/[^/]+\/[^/]+\/(contents|git|merges|branches|pulls\/\d+\/merge)(\/|$)/;

function setting(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const APP_ID = Number(setting("GITHUB_APP_ID"));
const APP_SLUG = setting("GITHUB_APP_SLUG");
const WEBHOOK_SECRET = setting("GITHUB_APP_WEBHOOK_SECRET");
const WEBHOOK_URL = setting("GITHUB_WEBHOOK_URL");
/** Where GitHub sends a person who has installed the app. */
const SETUP_URL = setting("GITHUB_SETUP_URL");

const gitRoot = await temporaryGitRoot();
const git = new GitServer(gitRoot);
/** id -> an event sent to the app */
const deliveries = new Map();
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
    githubPlugin.register(app, store, webhooks, baseUrl, tokenMap, ...rest);
  },
};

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
  return send(delivery);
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

async function rootTree(repository, commit) {
  const directory = path.join(gitRoot, `${repository.full_name}.git`);
  const { stdout } = await promisify(execFile)("git", [
    `--git-dir=${directory}`,
    "rev-parse",
    `${commit}^{tree}`,
  ]);
  return stdout.trim();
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
    for (const head of new Set(Object.values(heads))) await copyCommits(repository, head);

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
    for (const pull of gh.pullRequests.findBy("repo_id", repository.id)) {
      if (pull.state === "open" && heads[pull.head_ref]) {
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

async function handleApi(request, url, body) {
  const [, owner, name] = /^\/repos\/([^/]+)\/([^/]+)/.exec(url.pathname) ?? [];
  const repository = owner && findRepository(`${owner}/${name}`);
  if (repository) {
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
      sender: `${APP_SLUG}[bot]`,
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
  for (const { name, files, defaultBranch } of repositories) {
    const { id, full_name: fullName } = findRepository(`${login}/${name}`);
    await git.create(fullName, { files, defaultBranch });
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
  const pullNumber = /^pulls\/(\d+)\/merge$/.exec(rest)?.[1];
  if (method === "POST" && pullNumber) {
    return Response.json(await mergePull(repository, Number(pullNumber)));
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
