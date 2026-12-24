// Serves the websites that tests make: the site a customer claims or audits. mock-gateway puts HTTPS
// in front of it, at every name one level below website-mock.test, and answers DNS for those names.
//
// - Port 4301 serves a site by its Host. A path that the site does not have gets 404, and so does a
//   host that no test made.
// - Tests use the control API on plain HTTP port 4300:
//     POST /sites { host, pages }  makes the site, or replaces it. `pages` holds a page by path:
//       { status, headers, body, delayMs }, each optional. The body is HTML unless the headers say
//       otherwise, and "headers": { "location": ... } with a 3xx status redirects.
//     GET /requests?host=<host>    the requests of a site, oldest first, as { path, userAgent, status }
import { createServer } from "node:http";

const CONTROL_PORT = 4300;
const SITE_PORT = 4301;
/** Older requests are forgotten, so a long run does not fill the memory. */
const MAX_RECORDED_REQUESTS = 10_000;

const sites = new Map();
const recorded = [];

function sendJson(res, status, value) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(value));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function handleSite(req, res) {
  const host = (req.headers.host ?? "").replace(/:\d+$/, "").toLowerCase();
  const { pathname } = new URL(req.url, `http://${host}`);
  const page = sites.get(host)?.[pathname] ?? { status: 404, body: "Not found" };
  const { status = 200, headers = {}, body = "", delayMs = 0 } = page;
  recorded.push({ host, path: pathname, userAgent: req.headers["user-agent"] ?? null, status });
  if (recorded.length > MAX_RECORDED_REQUESTS) {
    recorded.shift();
  }
  if (delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  res.writeHead(status, { "content-type": "text/html; charset=utf-8", ...headers });
  res.end(body);
}

async function handleControl(req, res) {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true });
    return;
  }
  if (req.method === "GET" && url.pathname === "/requests") {
    const host = url.searchParams.get("host");
    const requests = recorded
      .filter((entry) => entry.host === host)
      .map(({ host: _host, ...entry }) => entry);
    sendJson(res, 200, { requests });
    return;
  }
  if (req.method === "POST" && url.pathname === "/sites") {
    const { host, pages } = await readJson(req);
    if (typeof host !== "string" || !host || typeof pages !== "object" || !pages) {
      sendJson(res, 400, { error: "host and pages are required" });
      return;
    }
    sites.set(host.toLowerCase(), pages);
    sendJson(res, 200, { ok: true });
    return;
  }
  sendJson(res, 404, { error: "not_found" });
}

/** Answers 500 when a handler throws, instead of stopping the mock. */
const guard = (handler) => (req, res) => {
  handler(req, res).catch((error) => {
    console.error("website-mock:", error);
    if (!res.headersSent) {
      sendJson(res, 500, { error: "website_mock_failed" });
    }
  });
};

for (const [name, handler, port] of [
  ["websites", handleSite, SITE_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`website-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
