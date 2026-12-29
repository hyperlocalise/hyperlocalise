// Stands in for GitLab.com with the REST API calls in apps/hyperlocalise-web/src/lib/gitlab, and with
// real Git repositories that go-svc clones (docker/git-server-e2e). The API and Git read and write
// the same repositories, as on GitLab.
//
// - The app calls https://gitlab.com. docker/mock-gateway-e2e answers there and passes each call on
//   to port 4151, so the code under test is unchanged.
// - Projects are kept by path. An access token reaches only the projects it was loaded with, so tests
//   never see each other's. An unknown token gets 401.
// - As on GitLab, reading files takes the Reporter role and the read_api scope, writing takes
//   Developer and api, webhooks take Maintainer and api, and Git takes read_repository, write_repository or api.
// - A push sends an event to the project's webhooks with their secret token. The push that the app
//   makes when it sends translations counts too, as on GitLab.
// - Tests use the control API on plain HTTP port 4150:
//     PUT  /tokens/{token}         load { username, scopes, expiresAt, projects: [{ path,
//                                  accessLevel, defaultBranch, files }] }. `files` is text by path,
//                                  and makes the project. Without it, the project must exist.
//     PUT  /tokens/{token}/mode    { "mode": "normal" | "expired" | "down" | "held" }
//     GET  /projects/{path}        { id, branches, commitMessages, mergeRequests, hooks,
//                                  deliveries }. `commitMessages` has each branch's last one.
//     GET  /projects/{path}/files?ref=<branch or commit>    every file, as text by path
//     POST /projects/{path}/commits    { branch, message, files } from a colleague. A null text
//                                  deletes the file. A new branch starts from the default one.
//     POST /projects/{path}/deliveries    { branch, token } sends a push event once more, with
//                                  `token` in place of the webhook's when it is given.
//     POST /projects/{path}/merge_requests/{iid}/{merge|close|reopen}    by a reviewer
//   "expired": every call answers 401. "down": every call answers 503, as in an outage.
//   "held": every API call waits until the mode changes, and is then answered in the new one. The
//   app gives up on a call after 15 seconds.
//   A project's path is one encoded segment, such as acme%2Fweb.
// - WEBHOOK_ORIGIN replaces the origin of a webhook's address. The app gives its public one, which
//   this container can't reach.
// - Any other call gets 404 and a log line.
import { randomUUID } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { createServer } from "node:http";

import {
  basicCredentials,
  GitServer,
  parseGitHttpRequest,
  temporaryGitRoot,
} from "./git-server.mjs";

const API_PORT = 4151;
const CONTROL_PORT = 4150;
const ORIGIN = "https://gitlab.com";
const API_PREFIX = "/api/v4";
const MODES = new Set(["normal", "expired", "down", "held"]);
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const REPORTER = 20;
const DEVELOPER = 30;
const MAINTAINER = 40;
const { WEBHOOK_ORIGIN } = process.env;
const API_READ_SCOPES = ["api", "read_api"];
const GIT_READ_SCOPES = ["api", "read_repository", "write_repository"];
const GIT_WRITE_SCOPES = ["api", "write_repository"];

const git = new GitServer(await temporaryGitRoot());
/** token -> { username, scopes, expiresAt, mode, access: Map of project path to role } */
const tokens = new Map();
/** Wakes the calls that are held when a token gets a new mode. */
const modeChanges = new EventEmitter().setMaxListeners(0);
/** path -> { id, path, name, defaultBranch, mergeRequests, hooks, deliveries, updatedAt } */
const projects = new Map();
let lastProjectId = 1000;
let lastMergeRequestId = 5000;
let lastHookId = 9000;

/** An answer other than 200, thrown from anywhere in a handler. */
class HttpError extends Error {
  constructor(status, body) {
    super(JSON.stringify(body));
    this.status = status;
    this.body = body;
  }
}

const notFound = (what) => new HttpError(404, { message: `404 ${what} Not Found` });
const badRequest = (message) => new HttpError(400, { message });

function send(res, status, body, headers = {}) {
  if (body === undefined) {
    res.writeHead(status, headers);
    return res.end();
  }
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  res.writeHead(status, { "content-type": "application/json", ...headers });
  return res.end(bytes);
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

/** One page of a list, by GitLab's page and per_page. */
function page(items, query) {
  const size = Math.min(Number(query.get("per_page") ?? DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);
  const start = (Number(query.get("page") ?? 1) - 1) * size;
  return items.slice(start, start + size);
}

// ---- What GitLab answers with -------------------------------------------------------------------

function projectJson(project, accessLevel) {
  return {
    id: project.id,
    name: project.name,
    path: project.path.split("/").at(-1),
    path_with_namespace: project.path,
    default_branch: project.defaultBranch,
    visibility: "private",
    archived: false,
    web_url: `${ORIGIN}/${project.path}`,
    http_url_to_repo: `${ORIGIN}/${project.path}.git`,
    last_activity_at: project.updatedAt,
    permissions: { project_access: { access_level: accessLevel }, group_access: null },
  };
}

async function commitJson(project, id) {
  const commit = await git.describeCommit(project.path, id);
  return {
    id: commit.id,
    short_id: commit.id.slice(0, 8),
    title: commit.title,
    message: commit.message,
    author_name: commit.authorName,
    author_email: commit.authorEmail,
    committed_date: commit.date,
    created_at: commit.date,
    parent_ids: commit.parents,
    web_url: `${ORIGIN}/${project.path}/-/commit/${commit.id}`,
  };
}

async function mergeRequestJson(project, mergeRequest) {
  // An open one follows its branch. A merged or closed one keeps its last commit.
  if (mergeRequest.state === "opened") {
    mergeRequest.sha =
      (await git.branchHead(project.path, mergeRequest.source_branch)) ?? mergeRequest.sha;
  }
  return {
    ...mergeRequest,
    project_id: project.id,
    source_project_id: project.id,
    target_project_id: project.id,
    web_url: `${ORIGIN}/${project.path}/-/merge_requests/${mergeRequest.iid}`,
  };
}

// ---- Webhooks -----------------------------------------------------------------------------------

/** Sends a push event to one webhook, and answers the status of the app, or 0 without an answer. */
async function deliver(project, hook, branch, token = hook.token) {
  const head = await git.branchHead(project.path, branch);
  const url = new URL(hook.url);
  const target = WEBHOOK_ORIGIN ? new URL(url.pathname + url.search, WEBHOOK_ORIGIN) : url;
  const status = await fetch(target, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": "GitLab/19.1.0",
      "x-gitlab-event": "Push Hook",
      "x-gitlab-event-uuid": randomUUID(),
      "x-gitlab-instance": ORIGIN,
      "x-gitlab-token": token,
    },
    body: JSON.stringify({
      object_kind: "push",
      event_name: "push",
      ref: `refs/heads/${branch}`,
      after: head ?? "0".repeat(40),
      checkout_sha: head,
      project_id: project.id,
      project: {
        id: project.id,
        name: project.name,
        path_with_namespace: project.path,
        default_branch: project.defaultBranch,
      },
      commits: [],
      total_commits_count: 0,
    }),
  }).then(
    async (response) => {
      await response.arrayBuffer();
      return response.status;
    },
    (error) => {
      console.error(`gitlab-mock: no answer from ${target.origin}:`, error.cause ?? error);
      return 0;
    },
  );
  project.deliveries.push({ hook: hook.id, branch, status });
  return status;
}

/** After a change to a branch: its webhooks hear of it, as on GitLab, without anyone waiting. */
function pushed(project, branch) {
  project.updatedAt = new Date().toISOString();
  for (const hook of project.hooks) {
    if (hook.push_events) void deliver(project, hook, branch);
  }
}

// ---- The REST API -------------------------------------------------------------------------------

function requireScope(token, scopes) {
  if (!scopes.some((scope) => token.scopes.includes(scope))) {
    throw new HttpError(403, {
      error: "insufficient_scope",
      error_description: "The request requires higher privileges than provided by the access token.",
      scope: scopes.join(" "),
    });
  }
}

function requireRole(accessLevel, role) {
  if (accessLevel < role) throw new HttpError(403, { message: "403 Forbidden" });
}

/** The project that a path or id names, if the token can see it. */
function findProject(token, idOrPath) {
  const project =
    projects.get(idOrPath) ?? [...projects.values()].find(({ id }) => String(id) === idOrPath);
  const accessLevel = project && token.access.get(project.path);
  if (!accessLevel) throw notFound("Project");
  return { project, accessLevel };
}

function listProjects({ token, query }) {
  const minimum = Number(query.get("min_access_level") ?? 0);
  const listed = [...token.access]
    .filter(([, accessLevel]) => accessLevel >= minimum)
    .map(([path, accessLevel]) => projectJson(projects.get(path), accessLevel))
    .toSorted((left, right) => right.last_activity_at.localeCompare(left.last_activity_at));
  return page(listed, query);
}

async function listTree({ project, query }) {
  const commit = await git.resolve(project.path, query.get("ref") ?? project.defaultBranch);
  if (!commit) throw notFound("Tree");
  const folder = (query.get("path") ?? "").replace(/^\/+|\/+$/g, "");
  const entries = await git.listTree(project.path, commit, {
    folder,
    recursive: query.get("recursive") === "true",
  });
  if (folder && entries.length === 0) throw notFound("Tree");
  return page(entries, query).map((entry) => ({ ...entry, name: entry.path.split("/").at(-1) }));
}

async function findFile({ project, query }, file) {
  const ref = query.get("ref");
  if (!ref) throw badRequest("ref is missing");
  const commit = await git.resolve(project.path, ref);
  if (!commit) throw notFound("Commit");
  const found = await git.readFile(project.path, commit, file);
  if (!found) throw notFound("File");
  return { ...found, commit, ref };
}

async function readFile(context, [file]) {
  const { id, content, commit, ref } = await findFile(context, file);
  return {
    file_name: file.split("/").at(-1),
    file_path: file,
    size: content.length,
    encoding: "base64",
    content: content.toString("base64"),
    ref,
    blob_id: id,
    commit_id: commit,
  };
}

async function readRawFile(context, [file]) {
  const { content } = await findFile(context, file);
  send(context.res, 200, content, { "content-type": "application/octet-stream" });
}

async function readBranch({ project }, [branch]) {
  const head = await git.branchHead(project.path, branch);
  if (!head) throw notFound("Branch");
  return {
    name: branch,
    default: branch === project.defaultBranch,
    protected: branch === project.defaultBranch,
    commit: await commitJson(project, head),
  };
}

async function deleteBranch({ project, res }, [branch]) {
  if (!(await git.branchHead(project.path, branch))) throw notFound("Branch");
  if (branch === project.defaultBranch) {
    throw new HttpError(403, { message: "Cannot remove HEAD branch" });
  }
  await git.deleteBranch(project.path, branch);
  pushed(project, branch);
  send(res, 204);
}

/** The commits API: https://docs.gitlab.com/api/commits/#create-a-commit-with-multiple-files-and-actions */
async function createCommit({ project, token, res, body }) {
  const { branch, start_sha: startSha, start_branch: startBranch, force = false } = body;
  const actions = body.actions ?? [];
  if (!branch || !body.commit_message) throw badRequest("branch and commit_message are required");
  if (branch === project.defaultBranch && force) {
    throw badRequest("You are not allowed to force push code to a protected branch on this project.");
  }
  const head = await git.branchHead(project.path, branch);
  const start = startSha ?? startBranch;
  if (start && head && !force) {
    throw badRequest(
      `A branch called '${branch}' already exists. Switch to that branch in order to make changes`,
    );
  }
  const from = start ? await git.resolve(project.path, start) : head;
  if (!from) throw badRequest("You can only create or edit files when you are on a branch");

  const changes = [];
  for (const { action, file_path: file, content = "", encoding = "text" } of actions) {
    const existing = await git.readFile(project.path, from, file);
    if (action === "create" && existing) {
      throw badRequest("A file with this name already exists");
    }
    if ((action === "update" || action === "delete") && !existing) {
      throw badRequest("A file with this name doesn't exist");
    }
    if (!["create", "update", "delete"].includes(action)) {
      console.log(`gitlab-mock: unknown commit action: ${action}`);
      throw badRequest("actions[0][action] does not have a valid value");
    }
    changes.push({
      path: file,
      content:
        action === "delete" ? null : Buffer.from(content, encoding === "base64" ? "base64" : "utf8"),
    });
  }
  const commit = await git.commit(project.path, {
    branch,
    from,
    message: body.commit_message,
    changes,
    author: { name: token.username, email: `${token.username}@example.test` },
  });
  pushed(project, branch);
  send(res, 201, await commitJson(project, commit));
}

async function readCommitDiff({ project, query }, [sha]) {
  const commit = await git.resolve(project.path, sha);
  if (!commit) throw notFound("Commit");
  const changes = await git.commitChanges(project.path, commit);
  // The texts of a change are left out: the app reads the paths only.
  return page(changes, query).map(({ status, path }) => ({
    old_path: path,
    new_path: path,
    new_file: status === "A",
    renamed_file: false,
    deleted_file: status === "D",
    diff: "",
  }));
}

function findMergeRequest(project, iid) {
  const found = project.mergeRequests.find((mergeRequest) => mergeRequest.iid === Number(iid));
  if (!found) throw notFound("Merge Request");
  return found;
}

function listMergeRequests({ project, query }) {
  const state = query.get("state") ?? "all";
  const source = query.get("source_branch");
  const target = query.get("target_branch");
  const matching = project.mergeRequests
    .filter(
      (mergeRequest) =>
        (state === "all" || mergeRequest.state === state) &&
        (!source || mergeRequest.source_branch === source) &&
        (!target || mergeRequest.target_branch === target),
    )
    .toReversed();
  return Promise.all(page(matching, query).map((entry) => mergeRequestJson(project, entry)));
}

async function createMergeRequest({ project, token, res, body }) {
  const { source_branch: source, target_branch: target, title } = body;
  if (!source || !target || !title) {
    throw badRequest("source_branch, target_branch and title are required");
  }
  const sha = await git.branchHead(project.path, source);
  if (!sha) throw badRequest({ source_branch: ["does not exist"] });
  if (!(await git.branchHead(project.path, target))) {
    throw badRequest({ target_branch: ["does not exist"] });
  }
  const open = project.mergeRequests.find(
    (mergeRequest) =>
      mergeRequest.state === "opened" &&
      mergeRequest.source_branch === source &&
      mergeRequest.target_branch === target,
  );
  if (open) {
    throw new HttpError(409, {
      message: [`Another open merge request already exists for this source branch: !${open.iid}`],
    });
  }
  const now = new Date().toISOString();
  lastMergeRequestId += 1;
  const mergeRequest = {
    id: lastMergeRequestId,
    iid: project.mergeRequests.length + 1,
    title,
    description: body.description ?? null,
    state: "opened",
    source_branch: source,
    target_branch: target,
    sha,
    author: { username: token.username },
    force_remove_source_branch: body.remove_source_branch === true,
    created_at: now,
    updated_at: now,
  };
  project.mergeRequests.push(mergeRequest);
  send(res, 201, await mergeRequestJson(project, mergeRequest));
}

async function updateMergeRequest({ project, body }, [iid]) {
  const mergeRequest = findMergeRequest(project, iid);
  for (const field of ["title", "description", "target_branch"]) {
    if (body[field] !== undefined) mergeRequest[field] = body[field];
  }
  if (body.state_event) changeState(mergeRequest, body.state_event);
  mergeRequest.updated_at = new Date().toISOString();
  return mergeRequestJson(project, mergeRequest);
}

function changeState(mergeRequest, event) {
  const next = { close: ["opened", "closed"], reopen: ["closed", "opened"] }[event];
  if (!next) throw badRequest("state_event does not have a valid value");
  if (mergeRequest.state !== next[0]) throw badRequest(`Cannot ${event} this merge request`);
  mergeRequest.state = next[1];
}

/** A webhook as the API shows it: never its secret token. */
function createHook({ project, res, body }) {
  if (!body.url) throw badRequest("url is missing");
  lastHookId += 1;
  const { name = null, url, token, push_events = true, tag_push_events = false } = body;
  const hook = { id: lastHookId, name, url, token, push_events, tag_push_events };
  project.hooks.push(hook);
  send(res, 201, { ...hook, token: undefined, project_id: project.id });
}

function deleteHook({ project, res }, [id]) {
  const index = project.hooks.findIndex((hook) => hook.id === Number(id));
  if (index < 0) throw notFound("Project Hook");
  project.hooks.splice(index, 1);
  send(res, 204);
}

const PROJECT = "/projects/([^/]+)";
/** Method, path under the project, handler, and the lowest role that may call it. */
const PROJECT_ROUTES = [
  ["GET", "", ({ project, accessLevel }) => projectJson(project, accessLevel), 0],
  ["GET", "/repository/tree", listTree, REPORTER],
  ["GET", "/repository/files/([^/]+)", readFile, REPORTER],
  ["GET", "/repository/files/([^/]+)/raw", readRawFile, REPORTER],
  ["GET", "/repository/branches/([^/]+)", readBranch, REPORTER],
  ["DELETE", "/repository/branches/([^/]+)", deleteBranch, DEVELOPER],
  ["POST", "/repository/commits", createCommit, DEVELOPER],
  ["GET", "/repository/commits/([^/]+)/diff", readCommitDiff, REPORTER],
  ["GET", "/merge_requests", listMergeRequests, REPORTER],
  ["POST", "/merge_requests", createMergeRequest, DEVELOPER],
  [
    "GET",
    "/merge_requests/(\\d+)",
    ({ project }, [iid]) => mergeRequestJson(project, findMergeRequest(project, iid)),
    REPORTER,
  ],
  ["PUT", "/merge_requests/(\\d+)", updateMergeRequest, DEVELOPER],
  ["POST", "/hooks", createHook, MAINTAINER],
  ["DELETE", "/hooks/(\\d+)", deleteHook, MAINTAINER],
].map(([method, path, handler, role]) => ({
  method,
  pattern: new RegExp(`^${PROJECT}${path}$`),
  handler,
  role,
}));

async function handleRest(req, res, path, query) {
  const secret = /^Bearer (.+)$/i.exec(req.headers.authorization ?? "")?.[1];
  const token = tokens.get(secret ?? req.headers["private-token"]);
  while (token?.mode === "held") await once(modeChanges, "changed");
  if (token?.mode === "down") throw new HttpError(503, { message: "503 Service Unavailable" });
  if (!token || token.mode === "expired") throw new HttpError(401, { message: "401 Unauthorized" });

  if (req.method === "GET" && path === "/user") {
    requireScope(token, [...API_READ_SCOPES, "read_user"]);
    return send(res, 200, { id: 1, username: token.username, name: token.username });
  }
  // A token may always describe itself.
  if (req.method === "GET" && path === "/personal_access_tokens/self") {
    const { scopes, expiresAt } = token;
    return send(res, 200, { id: 1, active: true, revoked: false, scopes, expires_at: expiresAt });
  }
  if (req.method === "GET" && path === "/projects") {
    requireScope(token, API_READ_SCOPES);
    return send(res, 200, listProjects({ token, query }));
  }
  for (const { method, pattern, handler, role } of PROJECT_ROUTES) {
    const match = method === req.method && pattern.exec(path);
    if (!match) continue;
    const [idOrPath, ...parameters] = match.slice(1).map(decodeURIComponent);
    requireScope(token, method === "GET" ? API_READ_SCOPES : ["api"]);
    const { project, accessLevel } = findProject(token, idOrPath);
    requireRole(accessLevel, role);
    const body = method === "POST" || method === "PUT" ? await readJson(req) : {};
    const answer = await handler(
      { project, accessLevel, token, query, body, req, res },
      parameters,
    );
    return res.headersSent ? undefined : send(res, 200, answer);
  }
  console.log(`gitlab-mock: no route for ${req.method} ${API_PREFIX}${path}`);
  throw new HttpError(404, { error: "404 Not Found" });
}

// ---- Git over HTTP ------------------------------------------------------------------------------

/** GitLab takes an access token as the password, with any user name. */
function handleGit(req, res, request) {
  const token = tokens.get(basicCredentials(req)?.password);
  if (token?.mode === "down") return send(res, 503);
  if (!token || token.mode === "expired") {
    return send(res, 401, undefined, { "www-authenticate": 'Basic realm="GitLab"' });
  }
  const accessLevel = token.access.get(request.repository);
  if (!accessLevel) {
    return send(res, 404, Buffer.from("The project you were looking for could not be found."), {
      "content-type": "text/plain",
    });
  }
  const scopes = request.push ? GIT_WRITE_SCOPES : GIT_READ_SCOPES;
  const role = request.push ? DEVELOPER : REPORTER;
  if (accessLevel < role || !scopes.some((scope) => token.scopes.includes(scope))) {
    return send(res, 403, Buffer.from("You are not allowed to use this repository."), {
      "content-type": "text/plain",
    });
  }
  return git.handleHttp(req, res, request);
}

async function handleService(req, res) {
  const { pathname, searchParams } = new URL(req.url, ORIGIN);
  if (pathname.startsWith(`${API_PREFIX}/`)) {
    return handleRest(req, res, pathname.slice(API_PREFIX.length), searchParams);
  }
  const request = parseGitHttpRequest(req.url);
  if (request) return handleGit(req, res, request);
  console.log(`gitlab-mock: no route for ${req.method} ${pathname}`);
  throw new HttpError(404, { error: "404 Not Found" });
}

// ---- Test controls ------------------------------------------------------------------------------

async function loadToken(secret, { username, scopes = ["api"], expiresAt = null, projects: list }) {
  const access = new Map();
  for (const { path, accessLevel = DEVELOPER, defaultBranch = "main", files } of list ?? []) {
    if (files) {
      await git.create(path, { defaultBranch, files });
      lastProjectId += 1;
      projects.set(path, {
        id: lastProjectId,
        path,
        name: path.split("/").at(-1),
        defaultBranch,
        mergeRequests: [],
        hooks: [],
        deliveries: [],
        updatedAt: new Date().toISOString(),
      });
    }
    if (!projects.has(path)) throw badRequest(`unknown project: ${path}`);
    access.set(path, accessLevel);
  }
  tokens.set(secret, { username, scopes, expiresAt, mode: "normal", access });
}

async function mergeByReviewer(project, mergeRequest) {
  if (mergeRequest.state !== "opened") throw badRequest("The merge request is not open");
  const { source_branch: source, target_branch: target } = mergeRequest;
  const commit = await git.branchHead(project.path, source);
  await git.merge(project.path, {
    branch: target,
    commit,
    message: `Merge branch '${source}' into '${target}'\n\n${mergeRequest.title}`,
    author: { name: "reviewer", email: "reviewer@example.test" },
  });
  Object.assign(mergeRequest, { sha: commit, state: "merged" });
  if (mergeRequest.force_remove_source_branch) await git.deleteBranch(project.path, source);
  pushed(project, target);
}

async function handleProjectControl(req, res, project, action, query) {
  if (!action && req.method === "GET") {
    const mergeRequests = await Promise.all(
      project.mergeRequests.map((mergeRequest) => mergeRequestJson(project, mergeRequest)),
    );
    const branches = await git.branches(project.path);
    const commitMessages = {};
    for (const [branch, commit] of Object.entries(branches)) {
      commitMessages[branch] = (await git.describeCommit(project.path, commit)).message.trim();
    }
    const { id, hooks, deliveries } = project;
    return send(res, 200, {
      id,
      branches,
      commitMessages,
      mergeRequests,
      hooks,
      deliveries,
    });
  }
  if (action === "files" && req.method === "GET") {
    const commit = await git.resolve(project.path, query.get("ref") ?? project.defaultBranch);
    if (!commit) throw notFound("Commit");
    return send(res, 200, { files: await git.readFiles(project.path, commit) });
  }
  if (action === "commits" && req.method === "POST") {
    const { branch = project.defaultBranch, message = "Update files", files } = await readJson(req);
    const from =
      (await git.branchHead(project.path, branch)) ??
      (await git.branchHead(project.path, project.defaultBranch));
    const commit = await git.commit(project.path, {
      branch,
      from,
      message,
      changes: Object.entries(files).map(([path, content]) => ({ path, content })),
      author: { name: "colleague", email: "colleague@example.test" },
    });
    pushed(project, branch);
    return send(res, 201, { id: commit });
  }
  if (action === "deliveries" && req.method === "POST") {
    const { branch = project.defaultBranch, token } = await readJson(req);
    const [hook] = project.hooks;
    if (!hook) throw notFound("Webhook");
    return send(res, 200, { status: await deliver(project, hook, branch, token) });
  }
  const review = /^merge_requests\/(\d+)\/(merge|close|reopen)$/.exec(action ?? "");
  if (review && req.method === "POST") {
    const mergeRequest = findMergeRequest(project, review[1]);
    if (review[2] === "merge") await mergeByReviewer(project, mergeRequest);
    else changeState(mergeRequest, review[2]);
    return send(res, 204);
  }
  return send(res, 405, { error: "method_not_allowed" });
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
  if (kind === "projects") {
    const project = projects.get(name);
    if (!project) throw notFound("Project");
    return handleProjectControl(req, res, project, action, searchParams);
  }
  return send(res, 404, { error: "not_found" });
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      if (!(error instanceof HttpError)) console.error("gitlab-mock:", error);
      if (res.headersSent) return res.end();
      return error instanceof HttpError
        ? send(res, error.status, error.body)
        : send(res, 500, { message: "500 Internal Server Error" });
    });
  };
}

for (const [name, handler, port] of [
  ["API and Git", handleService, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`gitlab-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
