// Answers for services whose address is fixed in the code, such as https://api.contentful.com.
// Network aliases in docker-compose.e2e.yml lead those names here, and routes.mjs says which mock
// each request goes to, over plain HTTP and with its original Host.
//
// - A host without a mock gets 400 and a log line. Clients try again after a 5xx, and Node's fetch
//   after a 421.
// - A mock that cannot be reached gets 502 and a log line.
//
// It is also the stack's DNS server (dns.mjs): any other outside name does not exist, unless
// E2E_ALLOWED_HOSTS holds it. The websites that tests make, one level below WEBSITE_DOMAIN, lead here
// too and go to website-mock.
//
// Controls, over plain HTTP on 4070:
//
// - GET /requests?host=<host>&token=<token>: the requests received, oldest first, as
//   { host, method, path, token, userAgent, status }. `token` is the bearer token. Both filters are
//   optional.
// - GET /blocked?host=<host>: the outside names that were asked for and refused, each once. The filter
//   is optional.
// - POST /dns { host, txt, address }: the TXT records of a name below WEBSITE_DOMAIN, and an address
//   other than this gateway's. Both are optional, and replace what the name had.
// - GET /ca.pem: the CA certificate, for a program outside the stack to trust.
//
// A program outside the stack, such as the `hl` that a test runs, reaches the same services through
// the HTTPS proxy on 4071 (HTTPS_PROXY). It leads to the hosts in ROUTES and to the AI providers of
// ai-mock, which has a CA certificate of its own. Any other host gets 403.
import { copyFileSync, readFileSync } from "node:fs";
import { lookup } from "node:dns/promises";
import { createServer as createHttpServer, request as httpRequest } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { connect } from "node:net";
import { networkInterfaces } from "node:os";
import { pipeline } from "node:stream";

import { startDns } from "./dns.mjs";
import { AI_PROVIDER_HOSTS, AI_PROVIDER_MOCK, ROUTES, WEBSITE_DOMAIN, WEBSITE_MOCK } from "./routes.mjs";

const SERVICE_PORT = 443;
const CONTROL_PORT = 4070;
const PROXY_PORT = 4071;
const CERT_DIR = "/app/certs";
/** Older requests are forgotten, so a long run does not fill the memory. */
const MAX_RECORDED_REQUESTS = 10_000;

/** The outside hosts that the stack may reach, separated by commas. */
const ALLOWED_HOSTS = (process.env.E2E_ALLOWED_HOSTS ?? "")
  .split(",")
  .map((host) => host.trim().toLowerCase())
  .filter(Boolean);

/** What a test gave the names below WEBSITE_DOMAIN, by name. */
const websiteNames = new Map();

const isWebsiteName = (host) => host.endsWith(`.${WEBSITE_DOMAIN}`);

/** This gateway's address in the stack. */
function ownAddress() {
  return Object.values(networkInterfaces())
    .flat()
    .find(({ family, internal }) => family === "IPv4" && !internal).address;
}

function website(host) {
  return isWebsiteName(host)
    ? { address: ownAddress(), txt: [], ...websiteNames.get(host) }
    : null;
}

const recorded = [];
const blocked = new Set();

/** A client asks for a name more than once, for IPv4 and IPv6. It gets one log line. */
function recordBlocked(host) {
  if (blocked.has(host)) {
    return;
  }
  blocked.add(host);
  console.error(
    `mock-gateway: blocked ${host}, which has no mock. To allow it, add it to E2E_ALLOWED_HOSTS.`,
  );
}

function sendJson(res, status, value) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(value));
}

/** Every host must lead here. One that does not would send its calls to the real service. */
async function assertHostsLeadHere() {
  const own = new Set(
    Object.values(networkInterfaces()).flatMap((addresses) =>
      addresses.map(({ address }) => address),
    ),
  );
  for (const host of Object.keys(ROUTES)) {
    const { address } = await lookup(host).catch(() => ({ address: null }));
    if (!own.has(address)) {
      throw new Error(`${host} needs a network alias on mock-gateway in docker-compose.e2e.yml`);
    }
  }
}

function handleService(req, res) {
  const host = (req.headers.host ?? "").replace(/:\d+$/, "").toLowerCase();
  // Without the query, which can hold a key.
  const path = req.url.split("?")[0];
  const entry = {
    host,
    method: req.method,
    path,
    token: /^Bearer (.+)$/i.exec(req.headers.authorization ?? "")?.[1] ?? null,
    userAgent: req.headers["user-agent"] ?? null,
    status: null,
  };
  recorded.push(entry);
  if (recorded.length > MAX_RECORDED_REQUESTS) {
    recorded.shift();
  }

  const refuse = (status, message) => {
    entry.status = status;
    console.error(`mock-gateway: ${message}`);
    sendJson(res, status, { error: "mock_gateway", message });
  };
  const mock = Object.hasOwn(ROUTES, host)
    ? ROUTES[host]
    : isWebsiteName(host)
      ? WEBSITE_MOCK
      : null;
  if (!mock) {
    req.resume();
    refuse(400, `no mock for ${req.method} https://${host}${path}`);
    return;
  }

  const { hostname, port } = new URL(mock);
  const { connection: _connection, ...headers } = req.headers;
  const upstream = httpRequest(
    { hostname, port, method: req.method, path: req.url, headers, agent: false },
    (reply) => {
      entry.status = reply.statusCode;
      const { connection: _replyConnection, ...replyHeaders } = reply.headers;
      res.writeHead(reply.statusCode, replyHeaders);
      pipeline(reply, res, () => {});
    },
  );
  upstream.on("error", (error) => {
    // The client went away, or the reply broke off after it began.
    if (res.headersSent || res.destroyed) {
      res.destroy();
      return;
    }
    refuse(502, `${mock} did not answer ${req.method} https://${host}${path}: ${error.message}`);
  });
  res.on("close", () => {
    if (!res.writableFinished) {
      upstream.destroy();
    }
  });
  req.pipe(upstream);
}

/** Where the proxy leads a host, as "name:port": this gateway, ai-mock or nowhere. */
function proxyTarget(target) {
  const { hostname, port } = new URL(`https://${target}`);
  if (port) {
    return null; // Not 443.
  }
  if (AI_PROVIDER_HOSTS.includes(hostname)) {
    return AI_PROVIDER_MOCK;
  }
  return Object.hasOwn(ROUTES, hostname) ? { host: "127.0.0.1", port: SERVICE_PORT } : null;
}

/** Joins a client of the proxy to the host it asked for. The TLS connection goes through it. */
function handleConnect(req, client, head) {
  client.on("error", () => {});
  const target = proxyTarget(req.url);
  if (!target) {
    console.error(`mock-gateway: the proxy refused ${req.url}, which has no mock`);
    client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    return;
  }
  const upstream = connect(target, () => {
    client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    upstream.write(head);
    pipeline(client, upstream, client, () => {});
  });
  upstream.on("error", (error) => {
    console.error(`mock-gateway: no connection to ${req.url}: ${error.message}`);
    client.destroy();
  });
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function handleControl(req, res) {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true });
    return;
  }
  if (req.method === "GET" && url.pathname === "/ca.pem") {
    res.writeHead(200, { "content-type": "application/x-pem-file" });
    res.end(readFileSync(`${CERT_DIR}/ca.pem`));
    return;
  }
  if (req.method === "GET" && url.pathname === "/requests") {
    const host = url.searchParams.get("host");
    const token = url.searchParams.get("token");
    const requests = recorded.filter(
      (entry) => (!host || entry.host === host) && (!token || entry.token === token),
    );
    sendJson(res, 200, { requests });
    return;
  }
  if (req.method === "GET" && url.pathname === "/blocked") {
    const host = url.searchParams.get("host");
    sendJson(res, 200, { hosts: [...blocked].filter((name) => !host || name === host) });
    return;
  }
  if (req.method === "POST" && url.pathname === "/dns") {
    const { host, txt = [], address } = await readJson(req);
    if (typeof host !== "string" || !isWebsiteName(host)) {
      sendJson(res, 400, { error: `host must be below ${WEBSITE_DOMAIN}` });
      return;
    }
    websiteNames.set(host, address ? { txt, address } : { txt });
    sendJson(res, 200, { ok: true });
    return;
  }
  sendJson(res, 404, { error: "not_found" });
}

await assertHostsLeadHere();
// The CA certificate goes to the shared volume, for the other services to trust.
copyFileSync(`${CERT_DIR}/ca.pem`, "/ca/ca.pem");

const proxy = createHttpServer((_req, res) => sendJson(res, 405, { error: "connect_only" }));
proxy.on("connect", handleConnect);

const servers = [
  [proxy, PROXY_PORT],
  [
    createHttpsServer(
      {
        key: readFileSync(`${CERT_DIR}/server-key.pem`),
        cert: readFileSync(`${CERT_DIR}/server.pem`),
      },
      handleService,
    ),
    SERVICE_PORT,
  ],
  [
    createHttpServer((req, res) => {
      handleControl(req, res).catch((error) => sendJson(res, 500, { error: error.message }));
    }),
    CONTROL_PORT,
  ],
];
for (const [server, port] of servers) {
  server.listen(port, "0.0.0.0", () => console.log(`mock-gateway listening on ${port}`));
}

startDns({ allowed: ALLOWED_HOSTS, onBlocked: recordBlocked, website });

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
