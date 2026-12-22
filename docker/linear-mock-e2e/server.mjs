// Stands in for the Linear GraphQL API (https://linear.app/developers/graphql) with the two
// operations apps/go-svc/integrations-linear.go sends: the `teams` query and the `issueCreate`
// mutation.
//
// - The app calls https://api.linear.app/graphql. docker/mock-gateway-e2e answers there and passes
//   each call on to port 4081, so the code under test is unchanged.
// - Each Linear connection is a WorkOS Pipes token, which the WorkOS emulator makes up. Teams and
//   issues are kept by token, so tests never see each other's, and a test can tell whose connection
//   was used. An unknown token gets 401, as Linear answers a token it did not issue.
// - Tests use the control API on plain HTTP port 4110:
//     PUT /connections/{token}         load { teams: [{ id, key, name }] }, with no issues
//     PUT /connections/{token}/mode    { "mode": "normal" | "expired" | "down", "failTitles": [] }
//     GET /connections/{token}/issues  the issues created, oldest first
//   "expired": every call answers 401. "down": every call answers 503, as in an outage. An issue
//   whose title contains one of `failTitles` is refused while the others are created.
// - It does not run GraphQL: it picks the operation by the field it asks for, and answers with
//   every field it knows. Any other operation gets 400 and a log line.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const API_PORT = 4081;
const CONTROL_PORT = 4110;
const MODES = new Set(["normal", "expired", "down"]);
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 250;
const MAX_PRIORITY = 4;

/** token -> { teams, issues, mode, failTitles } */
const connections = new Map();

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

function linearError(res, status, code, message) {
  send(res, status, { errors: [{ message, extensions: { code } }] });
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

// ---- Linear -------------------------------------------------------------------------------------

/** One page of teams. The cursor is the id of the last team sent. */
function listTeams({ teams }, variables, res) {
  const first = variables.first ?? DEFAULT_PAGE_SIZE;
  if (!Number.isInteger(first) || first < 1 || first > MAX_PAGE_SIZE) {
    return linearError(res, 400, "INVALID_INPUT", `first must be from 1 to ${MAX_PAGE_SIZE}`);
  }
  const start = variables.after ? teams.findIndex((team) => team.id === variables.after) + 1 : 0;
  const nodes = teams.slice(start, start + first);
  return send(res, 200, {
    data: {
      teams: {
        nodes,
        pageInfo: {
          hasNextPage: start + first < teams.length,
          endCursor: nodes.at(-1)?.id ?? null,
        },
      },
    },
  });
}

/** Why Linear would refuse this issue, or null. */
function issueProblem({ teams }, input) {
  if (!teams.some((team) => team.id === input?.teamId)) return "Entity not found: Team";
  if (typeof input.title !== "string" || !input.title.trim()) return "title must not be empty";
  const { priority = 0 } = input;
  if (!Number.isInteger(priority) || priority < 0 || priority > MAX_PRIORITY) {
    return `priority must be from 0 to ${MAX_PRIORITY}`;
  }
  return null;
}

function createIssue(connection, { input }, res) {
  const problem = issueProblem(connection, input);
  if (problem) return linearError(res, 400, "INVALID_INPUT", problem);
  if (connection.failTitles.some((text) => input.title.includes(text))) {
    return linearError(res, 500, "INTERNAL_SERVER_ERROR", "Internal server error");
  }
  const team = connection.teams.find(({ id }) => id === input.teamId);
  const number = connection.issues.filter(({ teamId }) => teamId === team.id).length + 1;
  const identifier = `${team.key}-${number}`;
  const issue = {
    id: randomUUID(),
    identifier,
    url: `https://linear.app/e2e/issue/${identifier}`,
    teamId: team.id,
    title: input.title,
    description: input.description ?? null,
    priority: input.priority ?? 0,
  };
  connection.issues.push(issue);
  return send(res, 200, { data: { issueCreate: { success: true, issue } } });
}

async function handleApi(req, res) {
  const { pathname } = new URL(req.url ?? "/", "https://api.linear.app");
  if (req.method !== "POST" || pathname !== "/graphql") {
    console.log(`linear-mock: no route for ${req.method} ${pathname}`);
    return linearError(res, 404, "NOT_FOUND", "Not found");
  }
  const { query = "", variables } = await readJson(req);
  const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  const connection = connections.get(token);
  if (connection?.mode === "down") return send(res, 503, "Service Unavailable");
  if (!connection || connection.mode === "expired") {
    return linearError(res, 401, "AUTHENTICATION_ERROR", "Authentication required");
  }
  if (/\bissueCreate\s*\(/.test(query)) return createIssue(connection, variables ?? {}, res);
  if (/\bteams\s*\(/.test(query)) return listTeams(connection, variables ?? {}, res);
  console.log(`linear-mock: unknown operation: ${query}`);
  return linearError(res, 400, "GRAPHQL_VALIDATION_FAILED", "The mock does not know this operation");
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
    const { teams = [] } = await readJson(req);
    connections.set(token, { teams, issues: [], mode: "normal", failTitles: [] });
    return send(res, 204);
  }
  const connection = connections.get(token);
  if (!connection) return send(res, 404, { error: "unknown_connection" });
  if (action === "mode" && req.method === "PUT") {
    const { mode, failTitles = [] } = await readJson(req);
    if (!MODES.has(mode)) return send(res, 400, { error: "invalid_mode" });
    Object.assign(connection, { mode, failTitles });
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
      console.error("linear-mock:", error);
      if (!res.headersSent) send(res, 400, { error: "bad_request" });
    });
  };
}

for (const [name, handler, port] of [
  ["API", handleApi, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`linear-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
