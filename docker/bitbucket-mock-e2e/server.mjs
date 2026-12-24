// Stands in for Bitbucket Cloud with the REST API calls in apps/hyperlocalise-web/src/lib/bitbucket
// and apps/go-svc/integrations-bitbucket.go, and with real Git repositories
// (docker/git-server-e2e). It follows https://api.bitbucket.org/swagger.json.
//
// - The app calls https://api.bitbucket.org. docker/mock-gateway-e2e answers there and passes each
//   call on to port 4251, so the code under test is unchanged.
// - Repositories are kept by path, `workspace/repo-slug`. An access token reaches only the ones it
//   was loaded with, so tests never see each other's. An unknown token gets 401.
// - As on Bitbucket, reading takes the read permission, commits and pull requests take write, and
//   webhooks take admin.
// - As on Bitbucket since April 2026, there is no list of repositories across workspaces:
//   GET /2.0/repositories gets 404. GET /2.0/user/workspaces says which workspaces to ask.
// - A push starts the repository's webhooks, signed with their secret. The push that the app makes
//   itself does too.
// - Tests use the control API on plain HTTP port 4250:
//     PUT  /tokens/{token}         load { username, repositories: [{ path, permission, mainBranch,
//                                  files }] }. `permission` is read, write (the default) or admin.
//                                  `files` is text by path, and makes the repository. Without it,
//                                  the repository must exist.
//     PUT  /tokens/{token}/mode    { "mode": "normal" | "expired" | "down" | "held" }
//     GET  /repositories/{path}    { uuid, branches, pullRequests, hooks, deliveries }
//     GET  /repositories/{path}/files?ref=<branch or commit>    every file, as text by path
//     POST /repositories/{path}/commits    { branch, message, files } from a colleague. A null text
//                                  deletes the file. A new branch starts from the main one.
//     POST /repositories/{path}/replace    { files }: the repository is renamed away, and another
//                                  one with these files takes its path
//     POST /repositories/{path}/pullrequests/{id}/{merge|decline}    by a reviewer
//     POST /repositories/{path}/deliveries    { branch, secret } sends a push event once more,
//                                  signed with `secret` in place of the webhook's when it is given.
//                                  Answers { status } of the app
//   "expired": every call answers 401. "down": every call answers 503, as in an outage. "held":
//   calls that list or read files wait until the mode changes, and are then answered in the new
//   one, so a sync stops after it has read which commit the branch is at. A
//   repository's path is one encoded segment, such as acme%2Fweb. Webhooks are deleted with the
//   repository, and never called again after they are removed.
// - Any other call gets 404 and a log line.
// - WEBHOOK_ORIGIN replaces the origin of a webhook's address. The app gives its public one, which
//   leads nowhere from inside the stack.
import { createHmac, randomUUID } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { createServer } from "node:http";

import { GitServer, temporaryGitRoot } from "./git-server.mjs";

const API_PORT = 4251;
const CONTROL_PORT = 4250;
const API_ORIGIN = "https://api.bitbucket.org";
const WEB_ORIGIN = "https://bitbucket.org";
const API_PREFIX = "/2.0";
const { WEBHOOK_ORIGIN } = process.env;
const MODES = new Set(["normal", "expired", "down", "held"]);
const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 100;
const MAX_PULL_REQUEST_PAGE_SIZE = 50;
/** What each permission allows, lowest first. */
const PERMISSIONS = ["read", "write", "admin"];

const git = new GitServer(await temporaryGitRoot());
/** token -> { username, mode, access: Map of repository path to permission } */
const tokens = new Map();
/** Wakes the calls that are held when a token gets a new mode. */
const modeChanges = new EventEmitter().setMaxListeners(0);
/** path -> { uuid, path, mainBranch, pullRequests, hooks, deliveries, updatedAt } */
const repositories = new Map();

/** An answer other than 200, thrown from anywhere in a handler. */
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.body = { type: "error", error: { message } };
  }
}

const notFound = (what) => new HttpError(404, `${what} not found`);
const badRequest = (message) => new HttpError(400, message);
const bracedUuid = () => `{${randomUUID()}}`;

function send(res, status, body, headers = {}) {
  if (body === undefined) {
    res.writeHead(status, headers);
    return res.end();
  }
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  res.writeHead(status, { "content-type": "application/json", ...headers });
  return res.end(bytes);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function readJson(req) {
  const text = (await readBody(req)).toString("utf8");
  return text ? JSON.parse(text) : {};
}

/** One page of a list, with the link to the next one. Bitbucket refuses a page that is too long. */
function page(items, url, max = MAX_PAGE_SIZE) {
  const size = Number(url.searchParams.get("pagelen") ?? DEFAULT_PAGE_SIZE);
  if (!(size >= 1 && size <= max)) throw badRequest("Invalid pagelen");
  const number = Number(url.searchParams.get("page") ?? 1);
  const start = (number - 1) * size;
  const answer = { pagelen: size, page: number, values: items.slice(start, start + size) };
  if (start + size < items.length) {
    const next = new URL(url.pathname + url.search, API_ORIGIN);
    next.searchParams.set("page", String(number + 1));
    answer.next = next.href;
  }
  return answer;
}

// ---- What Bitbucket answers with ----------------------------------------------------------------

function repositoryJson({ uuid, path, mainBranch, updatedAt }) {
  return {
    type: "repository",
    uuid,
    full_name: path,
    name: path.split("/")[1],
    slug: path.split("/")[1],
    is_private: true,
    mainbranch: { type: "branch", name: mainBranch },
    updated_on: updatedAt,
    links: { html: { href: `${WEB_ORIGIN}/${path}` } },
  };
}

async function branchJson(repository, name) {
  const head = await git.branchHead(repository.path, name);
  if (!head) throw notFound("Branch");
  const { parents, message, date } = await git.describeCommit(repository.path, head);
  return {
    type: "branch",
    name,
    target: {
      type: "commit",
      hash: head,
      message,
      date,
      parents: parents.map((hash) => ({ type: "commit", hash })),
    },
  };
}

async function pullRequestJson(repository, pullRequest) {
  // An open one follows its branch. A merged or declined one keeps its last commit.
  if (pullRequest.state === "OPEN") {
    pullRequest.commit =
      (await git.branchHead(repository.path, pullRequest.source)) ?? pullRequest.commit;
  }
  const { id, title, description, state, source, destination, commit, author } = pullRequest;
  const side = (branch, hash) => ({
    branch: { name: branch },
    ...(hash ? { commit: { type: "commit", hash } } : {}),
    repository: { type: "repository", uuid: repository.uuid, full_name: repository.path },
  });
  return {
    type: "pullrequest",
    id,
    title,
    description,
    state,
    author: { type: "user", nickname: author },
    source: side(source, commit),
    destination: side(destination),
    close_source_branch: pullRequest.closeSourceBranch,
    created_on: pullRequest.createdAt,
    updated_on: pullRequest.updatedAt,
    links: { html: { href: `${WEB_ORIGIN}/${repository.path}/pull-requests/${id}` } },
  };
}

// ---- Webhooks -----------------------------------------------------------------------------------

/** Sends a push event to one webhook, and answers the status of the app, or 0 without an answer. */
async function deliver(repository, hook, branch, secret = hook.secret) {
  const head = await git.branchHead(repository.path, branch);
  const body = JSON.stringify({
    push: {
      changes: [
        {
          new: head && { type: "branch", name: branch, target: { type: "commit", hash: head } },
          closed: !head,
        },
      ],
    },
    repository: repositoryJson(repository),
  });
  const url = new URL(hook.url);
  const target = WEBHOOK_ORIGIN ? new URL(url.pathname + url.search, WEBHOOK_ORIGIN) : url;
  const status = await fetch(target, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": "Bitbucket-Webhooks/2.0",
      "x-event-key": "repo:push",
      "x-hook-uuid": hook.uuid.slice(1, -1),
      "x-request-uuid": randomUUID(),
      "x-hub-signature": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`,
    },
    body,
  }).then(
    async (response) => {
      await response.arrayBuffer();
      return response.status;
    },
    (error) => {
      console.error(`bitbucket-mock: no answer from ${target.origin}:`, error.cause ?? error);
      return 0;
    },
  );
  repository.deliveries.push({ hook: hook.uuid, branch, status });
  return status;
}

/** After a change to a branch: its webhooks hear of it, as on Bitbucket, without anyone waiting. */
function pushed(repository, branch) {
  repository.updatedAt = new Date().toISOString();
  for (const hook of repository.hooks) {
    if (hook.active && hook.events.includes("repo:push")) void deliver(repository, hook, branch);
  }
}

// ---- The REST API -------------------------------------------------------------------------------

function listWorkspaces({ token, url }) {
  const slugs = [...new Set([...token.access.keys()].map((path) => path.split("/")[0]))];
  const values = slugs.toSorted().map((slug) => ({
    type: "workspace_access",
    administrator: false,
    workspace: { type: "workspace_base", slug },
  }));
  return page(values, url);
}

function listRepositories({ token, url }, [workspace]) {
  const values = [...token.access.keys()]
    .filter((path) => path.split("/")[0] === workspace)
    .map((path) => repositoryJson(repositories.get(path)))
    .toSorted((left, right) => right.updated_on.localeCompare(left.updated_on));
  if (values.length === 0) throw notFound("Workspace");
  return page(values, url);
}

async function deleteBranch({ repository, res }, [branch]) {
  if (!(await git.branchHead(repository.path, branch))) throw notFound("Branch");
  if (branch === repository.mainBranch) throw badRequest("The main branch cannot be deleted");
  await git.deleteBranch(repository.path, branch);
  pushed(repository, branch);
  send(res, 204);
}

/** A file's bytes, or what is directly in a folder. */
async function readSource({ repository, url, res }, [revision, path]) {
  const commit = await git.resolve(repository.path, revision);
  if (!commit) throw notFound("Commit");
  const folder = path.replace(/\/+$/, "");
  const file = folder && (await git.readFile(repository.path, commit, folder));
  if (file) return send(res, 200, file.content, { "content-type": "application/octet-stream" });
  const entries = await git.listTree(repository.path, commit, { folder });
  if (folder && entries.length === 0) throw notFound(`No such file or directory: ${folder}`);
  const values = entries.map((entry) => ({
    type: entry.type === "tree" ? "commit_directory" : "commit_file",
    path: entry.path,
    commit: { type: "commit", hash: commit },
  }));
  return page(values, url);
}

async function readDiffstat({ repository, url }, [revision]) {
  const commit = await git.resolve(repository.path, revision);
  if (!commit) throw notFound("Commit");
  const changes = await git.commitChanges(repository.path, commit);
  const values = changes.map(({ status, path }) => ({
    type: "diffstat",
    status: { A: "added", M: "modified", D: "removed" }[status],
    old: status === "A" ? null : { type: "commit_file", path },
    new: status === "D" ? null : { type: "commit_file", path },
  }));
  return page(values, url);
}

/** A form with the files by path, and what to do with them in fields without a file name. */
async function createCommit({ repository, token, req, res }) {
  const form = await new Response(await readBody(req), {
    headers: { "content-type": req.headers["content-type"] },
  }).formData();
  const field = (name) => form.getAll(name).find((value) => typeof value === "string");
  const branch = field("branch") ?? repository.mainBranch;
  const head = await git.branchHead(repository.path, branch);
  const parent = field("parents");
  if (parent && head && parent !== head) {
    throw new HttpError(409, "The branch is not at the parent commit");
  }
  const from = parent ? await git.resolve(repository.path, parent) : head;
  if (!from) throw badRequest("Unknown parent commit");
  const clean = (path) => path.replace(/^\/+/, "");
  const changes = [];
  for (const [path, value] of form) {
    if (typeof value === "string") continue;
    changes.push({ path: clean(path), content: Buffer.from(await value.arrayBuffer()) });
  }
  for (const path of form.getAll("files").filter((value) => typeof value === "string")) {
    changes.push({ path: clean(path), content: null });
  }
  const commit = await git.commit(repository.path, {
    branch,
    from,
    message: field("message") ?? "Commit",
    changes,
    author: { name: token.username, email: `${token.username}@example.test` },
  });
  pushed(repository, branch);
  // No body: the address of the commit is in the header.
  send(res, 201, undefined, {
    location: `${API_ORIGIN}${API_PREFIX}/repositories/${repository.path}/commit/${commit}`,
  });
}

function findPullRequest(repository, id) {
  const found = repository.pullRequests.find((pullRequest) => pullRequest.id === Number(id));
  if (!found) throw notFound("Pull request");
  return found;
}

/** Filters by `state` and by the one query the app sends, the name of the source branch. */
async function listPullRequests({ repository, url }) {
  const query = url.searchParams.get("q");
  const branch = query && /^source\.branch\.name = "((?:[^"\\]|\\.)*)"$/.exec(query)?.[1];
  if (query && branch === undefined) throw badRequest(`Unknown query: ${query}`);
  const states = url.searchParams.getAll("state");
  const matching = repository.pullRequests
    .filter(
      ({ state, source }) =>
        (states.length > 0 ? states : ["OPEN"]).includes(state) &&
        (!query || source === branch.replace(/\\(.)/g, "$1")),
    )
    .toReversed();
  const values = await Promise.all(matching.map((entry) => pullRequestJson(repository, entry)));
  return page(values, url, MAX_PULL_REQUEST_PAGE_SIZE);
}

async function createPullRequest({ repository, token, req, res }) {
  const body = await readJson(req);
  const source = body.source?.branch?.name;
  const destination = body.destination?.branch?.name ?? repository.mainBranch;
  if (!body.title || !source) throw badRequest("title and source are required");
  for (const branch of [source, destination]) {
    if (!(await git.branchHead(repository.path, branch))) throw badRequest(`No branch ${branch}`);
  }
  const open = repository.pullRequests.find(
    (entry) =>
      entry.state === "OPEN" && entry.source === source && entry.destination === destination,
  );
  // Bitbucket changes the open one instead of making a second.
  const now = new Date().toISOString();
  const pullRequest = open ?? {
    id: repository.pullRequests.length + 1,
    state: "OPEN",
    source,
    destination,
    author: token.username,
    createdAt: now,
  };
  Object.assign(pullRequest, {
    title: body.title,
    description: body.description ?? "",
    closeSourceBranch: body.close_source_branch === true,
    updatedAt: now,
  });
  if (!open) repository.pullRequests.push(pullRequest);
  send(res, 201, await pullRequestJson(repository, pullRequest));
}

async function updatePullRequest({ repository, req }, [id]) {
  const pullRequest = findPullRequest(repository, id);
  if (pullRequest.state !== "OPEN") throw badRequest("Only open pull requests can be changed");
  const body = await readJson(req);
  if (!body.title) throw badRequest("title is required");
  Object.assign(pullRequest, {
    title: body.title,
    description: body.description ?? pullRequest.description,
    destination: body.destination?.branch?.name ?? pullRequest.destination,
    updatedAt: new Date().toISOString(),
  });
  return pullRequestJson(repository, pullRequest);
}

function decline(pullRequest) {
  if (pullRequest.state !== "OPEN") throw badRequest("The pull request is not open");
  Object.assign(pullRequest, { state: "DECLINED", updatedAt: new Date().toISOString() });
}

async function createHook({ repository, req, res }) {
  const { url, events, secret, active = true, description = "" } = await readJson(req);
  if (!url || !events?.length) throw badRequest("url and events are required");
  const hook = { uuid: bracedUuid(), url, events, secret, active, description };
  repository.hooks.push(hook);
  send(res, 201, {
    type: "webhook_subscription",
    uuid: hook.uuid,
    url,
    events,
    active,
    description,
    secret_set: Boolean(secret),
  });
}

function deleteHook({ repository, res }, [uuid]) {
  const index = repository.hooks.findIndex((hook) => hook.uuid === uuid);
  if (index < 0) throw notFound("Webhook");
  repository.hooks.splice(index, 1);
  send(res, 204);
}

/** Calls that list or read files at a commit. */
const READS_FILES = /^\/2\.0\/repositories\/[^/]+\/[^/]+\/src\/./;
const REPOSITORY = "/repositories/([^/]+)/([^/]+)";
/** Method, path under the repository, handler, and the permission it takes. */
const REPOSITORY_ROUTES = [
  ["GET", "", ({ repository }) => repositoryJson(repository), "read"],
  [
    "GET",
    "/refs/branches/([^/]+)",
    ({ repository }, [branch]) => branchJson(repository, branch),
    "read",
  ],
  ["DELETE", "/refs/branches/([^/]+)", deleteBranch, "write"],
  ["GET", "/src/([^/]+)/(.*)", readSource, "read"],
  ["POST", "/src", createCommit, "write"],
  ["GET", "/diffstat/([^/]+)", readDiffstat, "read"],
  ["GET", "/pullrequests", listPullRequests, "read"],
  ["POST", "/pullrequests", createPullRequest, "write"],
  [
    "GET",
    "/pullrequests/(\\d+)",
    ({ repository }, [id]) => pullRequestJson(repository, findPullRequest(repository, id)),
    "read",
  ],
  ["PUT", "/pullrequests/(\\d+)", updatePullRequest, "write"],
  [
    "POST",
    "/pullrequests/(\\d+)/decline",
    ({ repository }, [id]) => {
      const pullRequest = findPullRequest(repository, id);
      decline(pullRequest);
      return pullRequestJson(repository, pullRequest);
    },
    "write",
  ],
  ["POST", "/hooks", createHook, "admin"],
  ["DELETE", "/hooks/([^/]+)", deleteHook, "admin"],
].map(([method, path, handler, permission]) => ({
  method,
  pattern: new RegExp(`^${REPOSITORY}${path}$`),
  handler,
  permission,
}));

async function handleRest(req, res) {
  const url = new URL(req.url, API_ORIGIN);
  const token = tokens.get(/^Bearer (.+)$/i.exec(req.headers.authorization ?? "")?.[1]);
  while (token?.mode === "held" && READS_FILES.test(url.pathname)) {
    await once(modeChanges, "changed");
  }
  if (token?.mode === "down") throw new HttpError(503, "Service unavailable");
  if (!token || token.mode === "expired") {
    throw new HttpError(401, "Access token expired. Use your refresh token to obtain a new one.");
  }
  const path = url.pathname.slice(API_PREFIX.length);
  if (req.method === "GET" && path === "/user/workspaces") {
    return send(res, 200, listWorkspaces({ token, url }));
  }
  const workspace = /^\/repositories\/([^/]+)$/.exec(path);
  if (req.method === "GET" && workspace) {
    return send(res, 200, listRepositories({ token, url }, [decodeURIComponent(workspace[1])]));
  }
  for (const { method, pattern, handler, permission } of REPOSITORY_ROUTES) {
    const match = method === req.method && pattern.exec(path);
    if (!match) continue;
    const [owner, slug, ...parameters] = match.slice(1).map(decodeURIComponent);
    const allowed = token.access.get(`${owner}/${slug}`);
    if (!allowed) throw notFound(`Repository ${owner}/${slug}`);
    if (PERMISSIONS.indexOf(allowed) < PERMISSIONS.indexOf(permission)) {
      throw new HttpError(403, "Your credentials lack one or more required privilege scopes.");
    }
    const repository = repositories.get(`${owner}/${slug}`);
    const answer = await handler({ repository, token, url, req, res }, parameters);
    return res.headersSent ? undefined : send(res, 200, answer);
  }
  console.log(`bitbucket-mock: no route for ${req.method} ${url.pathname}`);
  throw new HttpError(404, "Resource not found");
}

// ---- Test controls ------------------------------------------------------------------------------

async function createRepository(path, files, mainBranch = "main") {
  await git.create(path, { defaultBranch: mainBranch, files });
  repositories.set(path, {
    uuid: bracedUuid(),
    path,
    mainBranch,
    pullRequests: [],
    hooks: [],
    deliveries: [],
    updatedAt: new Date().toISOString(),
  });
}

async function loadToken(secret, { username, repositories: list }) {
  const access = new Map();
  for (const { path, permission = "write", mainBranch, files } of list ?? []) {
    if (files) await createRepository(path, files, mainBranch);
    if (!repositories.has(path)) throw badRequest(`unknown repository: ${path}`);
    if (!PERMISSIONS.includes(permission)) throw badRequest(`unknown permission: ${permission}`);
    access.set(path, permission);
  }
  tokens.set(secret, { username, mode: "normal", access });
}

async function mergeByReviewer(repository, pullRequest) {
  if (pullRequest.state !== "OPEN") throw badRequest("The pull request is not open");
  const { source, destination, title } = pullRequest;
  const commit = await git.branchHead(repository.path, source);
  await git.merge(repository.path, {
    branch: destination,
    commit,
    message: `Merged in ${source} (pull request #${pullRequest.id})\n\n${title}`,
    author: { name: "reviewer", email: "reviewer@example.test" },
  });
  Object.assign(pullRequest, { commit, state: "MERGED" });
  if (pullRequest.closeSourceBranch) await git.deleteBranch(repository.path, source);
  pushed(repository, destination);
}

async function handleRepositoryControl(req, res, repository, action, query) {
  if (!action && req.method === "GET") {
    return send(res, 200, {
      uuid: repository.uuid,
      branches: await git.branches(repository.path),
      pullRequests: await Promise.all(
        repository.pullRequests.map((entry) => pullRequestJson(repository, entry)),
      ),
      hooks: repository.hooks,
      deliveries: repository.deliveries,
    });
  }
  if (action === "files" && req.method === "GET") {
    const ref = query.get("ref") ?? repository.mainBranch;
    const commit = await git.resolve(repository.path, ref);
    if (!commit) throw notFound("Commit");
    return send(res, 200, { files: await git.readFiles(repository.path, commit) });
  }
  if (req.method !== "POST") return send(res, 405, { error: "method_not_allowed" });
  if (action === "commits") {
    const {
      branch = repository.mainBranch,
      message = "Update files",
      files,
    } = await readJson(req);
    const from =
      (await git.branchHead(repository.path, branch)) ??
      (await git.branchHead(repository.path, repository.mainBranch));
    const commit = await git.commit(repository.path, {
      branch,
      from,
      message,
      changes: Object.entries(files).map(([path, content]) => ({ path, content })),
      author: { name: "colleague", email: "colleague@example.test" },
    });
    pushed(repository, branch);
    return send(res, 201, { hash: commit });
  }
  if (action === "replace") {
    const { files } = await readJson(req);
    await createRepository(repository.path, files, repository.mainBranch);
    return send(res, 204);
  }
  if (action === "deliveries") {
    const { branch = repository.mainBranch, secret } = await readJson(req);
    const [hook] = repository.hooks;
    if (!hook) throw notFound("Webhook");
    return send(res, 200, { status: await deliver(repository, hook, branch, secret) });
  }
  const review = /^pullrequests\/(\d+)\/(merge|decline)$/.exec(action ?? "");
  if (review) {
    const pullRequest = findPullRequest(repository, review[1]);
    if (review[2] === "merge") await mergeByReviewer(repository, pullRequest);
    else decline(pullRequest);
    return send(res, 204);
  }
  return send(res, 404, { error: "not_found" });
}

async function handleControl(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const [, kind, encodedName, ...rest] = pathname.split("/");
  const name = decodeURIComponent(encodedName ?? "");
  const action = rest.join("/") || null;

  if (kind === "tokens" && !action && req.method === "PUT") {
    await loadToken(name, await readJson(req));
    return send(res, 204);
  }
  if (kind === "tokens" && action === "mode" && req.method === "PUT") {
    const { mode } = await readJson(req);
    const token = tokens.get(name);
    if (!token) throw notFound("Token");
    if (!MODES.has(mode)) throw badRequest("invalid mode");
    token.mode = mode;
    modeChanges.emit("changed");
    return send(res, 204);
  }
  if (kind === "repositories") {
    const repository = repositories.get(name);
    if (!repository) throw notFound("Repository");
    return handleRepositoryControl(req, res, repository, action, searchParams);
  }
  return send(res, 404, { error: "not_found" });
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      if (!(error instanceof HttpError)) console.error("bitbucket-mock:", error);
      if (res.headersSent) return res.end();
      return error instanceof HttpError
        ? send(res, error.status, error.body)
        : send(res, 500, { type: "error", error: { message: "Something went wrong" } });
    });
  };
}

for (const [name, handler, port] of [
  ["API", handleRest, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`bitbucket-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
