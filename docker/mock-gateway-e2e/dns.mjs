// The stack's DNS server: a name that is not in the stack does not exist, unless it is allowed.
//
// Docker answers for the names of the stack itself. It asks this server about every other name, for
// the services that have `dns:` in docker-compose.e2e.yml, and Floci passes on what its functions ask.
//
// - A blocked name gets NXDOMAIN, so the call fails at once, and a log line.
// - A name in ALLOWED_HOSTS, or below one, is looked up as usual.
import { createSocket } from "node:dgram";

const PORT = 53;
/** Docker's own server, in every container. It asks the DNS servers of this machine. */
const DOCKER_DNS = { address: "127.0.0.11", port: 53 };
const LOOKUP_TIMEOUT_MS = 5_000;

const HEADER_BYTES = 12;
const QUERY_IS_REPLY = 0x80;
const RECURSION_DESIRED = 0x01;
const RECURSION_AVAILABLE = 0x80;
const NXDOMAIN = 3;

/** The first question of a DNS query: its name, and where it ends. Null when it cannot be read. */
export function readQuestion(query) {
  if (query.length < HEADER_BYTES || query[2] & QUERY_IS_REPLY || query.readUInt16BE(4) !== 1) {
    return null;
  }
  const labels = [];
  let at = HEADER_BYTES;
  while (at < query.length && query[at] !== 0) {
    const end = at + 1 + query[at];
    labels.push(query.toString("latin1", at + 1, end));
    at = end;
  }
  // The empty label, then the type and the class.
  const end = at + 5;
  return end <= query.length ? { host: labels.join(".").toLowerCase(), end } : null;
}

function noSuchName(query, end) {
  const reply = Buffer.from(query.subarray(0, end));
  reply[2] = QUERY_IS_REPLY | (query[2] & RECURSION_DESIRED);
  reply[3] = RECURSION_AVAILABLE | NXDOMAIN;
  // One question, and no records. The query may have had some of its own.
  reply.writeUInt16BE(1, 4);
  reply.fill(0, 6, HEADER_BYTES);
  return reply;
}

/** Whether `host` is one of `allowed`, or below one. */
export function isAllowed(host, allowed) {
  return allowed.some((name) => host === name || host.endsWith(`.${name}`));
}

/**
 * Starts the server. `onBlocked` gets each name that was refused. `lookupServer` answers for the
 * allowed ones.
 */
export function startDns({ allowed, onBlocked, port = PORT, lookupServer = DOCKER_DNS }) {
  const server = createSocket("udp4");
  server.on("message", (query, client) => {
    const question = readQuestion(query);
    if (!question) {
      return;
    }
    const { host, end } = question;
    if (!isAllowed(host, allowed)) {
      onBlocked(host);
      server.send(noSuchName(query, end), client.port, client.address);
      return;
    }
    const upstream = createSocket("udp4");
    const timer = setTimeout(() => upstream.close(), LOOKUP_TIMEOUT_MS);
    upstream.on("error", (error) => {
      console.error(`mock-gateway: could not look up ${host}: ${error.message}`);
      clearTimeout(timer);
      upstream.close();
    });
    upstream.on("message", (reply) => {
      server.send(reply, client.port, client.address);
      clearTimeout(timer);
      upstream.close();
    });
    upstream.send(query, lookupServer.port, lookupServer.address);
  });
  server.bind(port, "0.0.0.0", () => console.log(`mock-gateway answers DNS on ${port}`));
  return server;
}
