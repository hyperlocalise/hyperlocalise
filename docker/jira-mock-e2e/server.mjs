// Stands in for the part of Jira Cloud's REST API (https://developer.atlassian.com/cloud/jira/platform/rest/v3)
// that apps/go-svc/integrations-jira.go calls: the sites of an account, the projects in which it may
// create issues, the issue types and fields of a project, and creating an issue.
//
// - The app calls https://api.atlassian.com. docker/mock-gateway-e2e answers there and passes each
//   call on to port 4361, so the code under test is unchanged.
// - Each Jira connection is a WorkOS Pipes token, which the WorkOS emulator makes up. Sites, projects
//   and issues are kept by token, so tests never see each other's, and a test can tell whose
//   connection was used. An unknown token gets 401, as Jira answers a token it did not issue.
// - Tests use the control API on plain HTTP port 4360:
//     PUT /connections/{token}         load { sites: [{ id, name, url, projects: [{ id, key, name,
//                                      canCreate, requiredFields }] }] }, with no issues. `canCreate`
//                                      is true and `requiredFields` ([] of names) empty when left out
//     PUT /connections/{token}/mode    { "mode": "normal" | "expired" | "down", "failSummaries": [] }
//     GET /connections/{token}/issues  the issues created, oldest first
//   "expired": every call answers 401. "down": every call answers 503, as in an outage. An issue
//   whose summary contains one of `failSummaries` is refused while the others are created.
// - It refuses an issue as Jira does: a summary with a line break, a missing required field, a field
//   that is not on the project's form, and a description that is not Atlassian Document Format. Any
//   other call gets 404 and a log line.
import { createServer } from "node:http";

const API_PORT = 4361;
const CONTROL_PORT = 4360;
const MODES = new Set(["normal", "expired", "down"]);
const MAX_PAGE_SIZE = 100;
const MAX_SUMMARY = 255;
const PRIORITIES = ["Highest", "High", "Medium", "Low", "Lowest"].map((name, index) => ({
  id: String(index + 1),
  name,
}));
// The issue types of a new project. Only "Task" is a plain issue: a subtask needs a parent, and an
// epic is one level higher.
const ISSUE_TYPES = [
  { id: "10000", name: "Epic", subtask: false, hierarchyLevel: 1 },
  { id: "10001", name: "Subtask", subtask: true, hierarchyLevel: -1 },
  { id: "10002", name: "Task", subtask: false, hierarchyLevel: 0 },
];
/** Which nodes a node of a document may hold, and which attributes and marks we know. */
const DOCUMENT_CHILDREN = {
  doc: ["paragraph", "codeBlock"],
  paragraph: ["text", "hardBreak"],
  codeBlock: ["text"],
};
const MARKS = new Set(["strong", "code", "link"]);

/** token -> { sites, issues, mode, failSummaries } */
const connections = new Map();

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

function jiraError(res, status, errorMessages, errors = {}) {
  send(res, status, { errorMessages, errors });
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

// ---- Jira ---------------------------------------------------------------------------------------

/** One page of `items`, and what Jira says about the page. */
function page(items, query) {
  const startAt = Number(query.get("startAt") ?? 0);
  const maxResults = Math.min(Number(query.get("maxResults") ?? 50), MAX_PAGE_SIZE);
  return {
    items: items.slice(startAt, startAt + maxResults),
    startAt,
    maxResults,
    total: items.length,
    isLast: startAt + maxResults >= items.length,
  };
}

function fieldsOf(project) {
  const field = (fieldId, name, required, hasDefaultValue = false, allowedValues = undefined) => ({
    fieldId,
    key: fieldId,
    name,
    required,
    hasDefaultValue,
    allowedValues,
  });
  return [
    field("summary", "Summary", true),
    field("issuetype", "Issue Type", true),
    field("project", "Project", true),
    field("reporter", "Reporter", true, true),
    field("description", "Description", false),
    field("priority", "Priority", false, true, PRIORITIES),
    ...(project.requiredFields ?? []).map((name, index) =>
      field(`customfield_${10100 + index}`, name, true),
    ),
  ];
}

/** Why Jira would refuse this node of a description, or null. */
function documentProblem(node, type) {
  if (node?.type !== type) return `expected ${type}`;
  if (type === "hardBreak") return null;
  if (type === "text") {
    if (typeof node.text !== "string" || node.text === "") return "a text must not be empty";
    for (const mark of node.marks ?? []) {
      if (!MARKS.has(mark.type)) return `unknown mark ${mark.type}`;
      if (mark.type === "link" && !URL.canParse(mark.attrs?.href)) return "a link needs an address";
    }
    // Code can be a link, and nothing else.
    const marks = new Set((node.marks ?? []).map((mark) => mark.type));
    return marks.has("code") && marks.has("strong") ? "code can not be strong" : null;
  }
  if (type === "doc" && node.version !== 1) return "version must be 1";
  for (const child of node.content ?? []) {
    if (!DOCUMENT_CHILDREN[type].includes(child?.type)) {
      return `${type} can not hold ${child?.type}`;
    }
    if (type === "codeBlock" && child.marks?.length) return "text in a codeBlock has no marks";
    const problem = documentProblem(child, child.type);
    if (problem) return problem;
  }
  return null;
}

/** What Jira finds wrong with the fields of a new issue, by field. */
function issueProblems(project, fields) {
  const problems = {};
  const known = fieldsOf(project);
  for (const id of Object.keys(fields)) {
    if (!known.some(({ fieldId }) => fieldId === id)) {
      problems[id] =
        `Field '${id}' cannot be set. It is not on the appropriate screen, or unknown.`;
    }
  }
  for (const { fieldId, name, required, hasDefaultValue } of known) {
    if (required && !hasDefaultValue && !fields[fieldId]) problems[fieldId] = `${name} is required.`;
  }
  const { summary, issuetype, priority, description } = fields;
  if (typeof summary === "string" && /[\r\n]/.test(summary)) {
    problems.summary = "The summary is invalid because it contains newline characters.";
  } else if (typeof summary === "string" && summary.length > MAX_SUMMARY) {
    problems.summary = `Summary can't exceed ${MAX_SUMMARY} characters.`;
  }
  const type = ISSUE_TYPES.find(({ id }) => id === issuetype?.id);
  if (!type) problems.issuetype = "Specify a valid issue type";
  else if (type.subtask) problems.parent = "Issue type is a sub-task but parent issue key not set.";
  if (priority && !PRIORITIES.some(({ id }) => id === priority.id)) {
    problems.priority = "Specify a valid priority";
  }
  if (description !== undefined) {
    const problem = documentProblem(description, "doc");
    if (problem) {
      console.log(`jira-mock: refused a description: ${problem}`);
      problems.description = "Operation value must be an Atlassian Document";
    }
  }
  return problems;
}

function createIssue(connection, site, { fields = {} }, res) {
  const project = site.projects.find(({ id }) => id === fields.project?.id);
  if (!project || project.canCreate === false) {
    return jiraError(res, 400, [], { project: "Specify a valid project ID or key" });
  }
  const problems = issueProblems(project, fields);
  if (Object.keys(problems).length > 0) return jiraError(res, 400, [], problems);
  if (connection.failSummaries.some((text) => fields.summary.includes(text))) {
    return jiraError(res, 500, ["Internal server error"]);
  }
  const number = connection.issues.filter((issue) => issue.projectId === project.id).length + 1;
  const key = `${project.key}-${number}`;
  const id = String(20000 + connection.issues.length);
  connection.issues.push({
    id,
    key,
    url: `${site.url}/browse/${key}`,
    siteId: site.id,
    projectId: project.id,
    summary: fields.summary,
    issueType: ISSUE_TYPES.find((type) => type.id === fields.issuetype.id).name,
    priority: PRIORITIES.find((priority) => priority.id === fields.priority?.id)?.name ?? null,
    description: fields.description ?? null,
  });
  return send(res, 201, {
    id,
    key,
    self: `https://api.atlassian.com/ex/jira/${site.id}/rest/api/3/issue/${id}`,
  });
}

function listProjects(site, query, res) {
  const allowed = site.projects
    .filter(({ canCreate }) => query.get("action") !== "create" || canCreate !== false)
    .toSorted((left, right) => left.name.localeCompare(right.name));
  const { items, ...rest } = page(allowed, query);
  return send(res, 200, { ...rest, values: items.map(({ id, key, name }) => ({ id, key, name })) });
}

/** The issue types of a project, or the fields of one of them. */
function describeForm(site, [projectId, typeId], query, res) {
  const project = site.projects.find(({ id, canCreate }) => id === projectId && canCreate !== false);
  if (!project || (typeId && !ISSUE_TYPES.some(({ id }) => id === typeId))) {
    return jiraError(res, 404, ["Project or issue type not found."]);
  }
  const { items, isLast: _isLast, ...rest } = page(typeId ? fieldsOf(project) : ISSUE_TYPES, query);
  return send(res, 200, { ...rest, [typeId ? "fields" : "issueTypes"]: items });
}

async function handleApi(req, res) {
  const { pathname, searchParams } = new URL(req.url ?? "/", "https://api.atlassian.com");
  const body = await readJson(req);
  const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  const connection = connections.get(token);
  if (connection?.mode === "down") return send(res, 503, "Service Unavailable");
  if (!connection || connection.mode === "expired") {
    return send(res, 401, { code: 401, message: "Unauthorized" });
  }
  if (req.method === "GET" && pathname === "/oauth/token/accessible-resources") {
    const scopes = ["read:jira-work", "write:jira-work"];
    return send(
      res,
      200,
      connection.sites.map(({ id, name, url }) => ({ id, name, url, scopes, avatarUrl: "" })),
    );
  }
  const [, siteId, path] = pathname.match(/^\/ex\/jira\/([^/]+)\/rest\/api\/3(\/.*)$/) ?? [];
  const site = connection.sites.find(({ id }) => id === decodeURIComponent(siteId ?? ""));
  if (site && req.method === "GET" && path === "/project/search") {
    return listProjects(site, searchParams, res);
  }
  if (site && req.method === "POST" && path === "/issue") {
    return createIssue(connection, site, body, res);
  }
  const form = path?.match(/^\/issue\/createmeta\/([^/]+)\/issuetypes(?:\/([^/]+))?$/);
  if (site && req.method === "GET" && form) {
    return describeForm(site, form.slice(1), searchParams, res);
  }
  console.log(`jira-mock: no route for ${req.method} ${pathname}`);
  return send(res, 404, { code: 404, message: "Not Found" });
}

// ---- Test controls ------------------------------------------------------------------------------

async function handleControl(req, res) {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const match = pathname.match(/^\/connections\/([^/]+)(?:\/(mode|issues))?$/);
  if (!match) return send(res, 404, { error: "not_found" });
  const token = decodeURIComponent(match[1]);
  const action = match[2];

  if (!action && req.method === "PUT") {
    const { sites = [] } = await readJson(req);
    connections.set(token, { sites, issues: [], mode: "normal", failSummaries: [] });
    return send(res, 204);
  }
  const connection = connections.get(token);
  if (!connection) return send(res, 404, { error: "unknown_connection" });
  if (action === "mode" && req.method === "PUT") {
    const { mode, failSummaries = [] } = await readJson(req);
    if (!MODES.has(mode)) return send(res, 400, { error: "invalid_mode" });
    Object.assign(connection, { mode, failSummaries });
    return send(res, 204);
  }
  if (action === "issues" && req.method === "GET") {
    return send(res, 200, { issues: connection.issues });
  }
  return send(res, 405, { error: "method_not_allowed" });
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      console.error("jira-mock:", error);
      if (!res.headersSent) send(res, 400, { error: "bad_request" });
    });
  };
}

for (const [name, handler, port] of [
  ["API", handleApi, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`jira-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
