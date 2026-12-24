// Stands in for a customer's own server, which receives webhooks, answers the HTTP steps of workflows,
// and can offer tools as an MCP server. It records every request as it arrived, so a test can check the signature against the raw
// body.
//
// - The app sends to https://hooks.webhook-receiver.test/<inbox>. docker/mock-gateway-e2e answers
//   there and passes each request on to port 4131, so the app's own address checks stay on.
// - Each test opens an inbox with a name of its own, so tests never see each other's requests. A
//   request to an inbox that is not open gets 404 and a log line.
// - Tests use the control API on plain HTTP port 4130:
//     PUT /inboxes/{inbox}            open an empty inbox, with { answers: [], mcp }
//     PUT /inboxes/{inbox}/answers    change how it answers, and keep its requests
//     GET /inboxes/{inbox}/requests   the requests received, oldest first, as
//                                     { method, headers, body, receivedAt }
//   An answer is { "status": 500, "headers": {}, "body": "" }, or { "hang": true } to never answer.
//   Each request takes the next one. When none are left, the inbox answers 204.
//   An inbox opened with { mcp: { token, tools: [{ name, title, description, answer }] } } is an MCP
//   server instead once none are left. It refuses other tokens, and each tool returns its answer.
import { createServer } from "node:http";

const RECEIVER_PORT = 4131;
const CONTROL_PORT = 4130;
const ACCEPTED = 204;

/** name -> { answers, requests, mcp } */
const inboxes = new Map();

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

async function readText(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

function isAnswer(answer) {
  return answer?.hang === true || (Number.isInteger(answer?.status) && answer.status >= 200);
}

/** An MCP server's answer over streamable HTTP, without sessions or streams. */
function answerMcp({ token, tools }, req, body) {
  if (req.headers.authorization !== `Bearer ${token}`) return { status: 401 };
  if (req.method !== "POST") return { status: 405 };
  const { id, method, params } = JSON.parse(body);
  if (id === undefined) return { status: 202 };
  const reply = (answer) => ({
    status: 200,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id, ...answer }),
  });
  if (method === "initialize") {
    return reply({
      result: {
        protocolVersion: params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "customer-server", version: "1.0.0" },
      },
    });
  }
  if (method === "tools/list") {
    const inputSchema = { type: "object", properties: {}, additionalProperties: true };
    return reply({
      result: {
        tools: tools.map(({ name, title, description }) => ({
          name,
          title,
          description,
          inputSchema,
        })),
      },
    });
  }
  const tool = method === "tools/call" && tools.find(({ name }) => name === params.name);
  return tool
    ? reply({ result: { content: [{ type: "text", text: tool.answer }] } })
    : reply({ error: { code: -32601, message: "Method not found" } });
}

async function handleReceiver(req, res) {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");
  const inbox = inboxes.get(decodeURIComponent(pathname.slice(1)));
  const body = await readText(req);
  if (!inbox) {
    console.log(`webhook-receiver: no inbox for ${req.method} ${pathname}`);
    return send(res, 404, { error: "unknown_inbox" });
  }
  inbox.requests.push({
    method: req.method,
    headers: req.headers,
    body,
    receivedAt: new Date().toISOString(),
  });
  const answer =
    inbox.answers.shift() ?? (inbox.mcp ? answerMcp(inbox.mcp, req, body) : { status: ACCEPTED });
  // The sender gives up and closes the connection.
  if (answer.hang) return undefined;
  res.writeHead(answer.status, answer.headers);
  return res.end(answer.body);
}

async function handleControl(req, res) {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const match = pathname.match(/^\/inboxes\/([^/]+)(?:\/(answers|requests))?$/);
  if (!match) return send(res, 404, { error: "not_found" });
  const name = decodeURIComponent(match[1]);
  const action = match[2];

  if (req.method === "PUT" && action !== "requests") {
    const { answers = [], mcp } = JSON.parse((await readText(req)) || "{}");
    if (!Array.isArray(answers) || !answers.every(isAnswer)) {
      return send(res, 400, { error: "invalid_answers" });
    }
    if (action && !inboxes.has(name)) return send(res, 404, { error: "unknown_inbox" });
    inboxes.set(name, action ? { ...inboxes.get(name), answers } : { answers, requests: [], mcp });
    return send(res, 204);
  }
  if (req.method === "GET" && action === "requests") {
    const inbox = inboxes.get(name);
    return inbox
      ? send(res, 200, { requests: inbox.requests })
      : send(res, 404, { error: "unknown_inbox" });
  }
  return send(res, 405, { error: "method_not_allowed" });
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      console.error("webhook-receiver:", error);
      if (!res.headersSent) send(res, 400, { error: "bad_request" });
    });
  };
}

for (const [name, handler, port] of [
  ["receiver", handleReceiver, RECEIVER_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`webhook-receiver: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
