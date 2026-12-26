// The stack's DNS server: a name that is not in the stack does not exist, unless it is allowed.
//
// Docker answers for the names of the stack itself. It asks this server about every other name, for
// the services that have `dns:` in docker-compose.e2e.yml, and Floci passes on what its functions ask.
//
// - A blocked name gets NXDOMAIN, so the call fails at once, and a log line.
// - A name in ALLOWED_HOSTS, or below one, is looked up as usual.
// - A website that tests make leads to this gateway, and has the TXT records that a test gives it.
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
const TYPE_A = 1;
const TYPE_TXT = 16;
const CLASS_IN = 1;
/** Where the question's name starts, as the pointer that DNS uses for a repeated name. */
const POINTER_TO_NAME = 0xc000 | HEADER_BYTES;
/** The part of a record before its data: name, type, class, time to keep it, length of the data. */
const RECORD_HEAD_BYTES = 12;
/** A TXT record holds its text in parts of at most this many bytes. */
const MAX_TXT_PART_BYTES = 255;

/** The first question of a DNS query: its name, its type, and where it ends. Null when it cannot be read. */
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
  return end <= query.length
    ? { host: labels.join(".").toLowerCase(), type: query.readUInt16BE(at + 1), end }
    : null;
}

/** A reply to the question that ends at `end`, with these records of the type it asked for. */
function replyTo(query, { type, end }, { code = 0, records = [] } = {}) {
  const head = Buffer.from(query.subarray(0, end));
  head[2] = QUERY_IS_REPLY | (query[2] & RECURSION_DESIRED);
  head[3] = RECURSION_AVAILABLE | code;
  // One question. The query may have had records of its own.
  head.writeUInt16BE(1, 4);
  head.fill(0, 6, HEADER_BYTES);
  head.writeUInt16BE(records.length, 6);
  const answers = records.map((data) => {
    // The time to keep it stays 0 seconds.
    const fields = Buffer.alloc(RECORD_HEAD_BYTES);
    fields.writeUInt16BE(POINTER_TO_NAME, 0);
    fields.writeUInt16BE(type, 2);
    fields.writeUInt16BE(CLASS_IN, 4);
    fields.writeUInt16BE(data.length, 10);
    return Buffer.concat([fields, data]);
  });
  return Buffer.concat([head, ...answers]);
}

function txtData(text) {
  const bytes = Buffer.from(text, "utf8");
  const parts = [];
  for (let at = 0; at < bytes.length || at === 0; at += MAX_TXT_PART_BYTES) {
    const part = bytes.subarray(at, at + MAX_TXT_PART_BYTES);
    parts.push(Buffer.from([part.length]), part);
  }
  return Buffer.concat(parts);
}

/** The records of a website that a test made, for the type of the question. Empty for other types. */
function websiteRecords(type, { address, txt }) {
  if (type === TYPE_A) {
    return [Buffer.from(address.split(".").map(Number))];
  }
  return type === TYPE_TXT ? txt.map(txtData) : [];
}

/** Whether `host` is one of `allowed`, or below one. */
export function isAllowed(host, allowed) {
  return allowed.some((name) => host === name || host.endsWith(`.${name}`));
}

/**
 * Starts the server. `onBlocked` gets each name that was refused. `lookupServer` answers for the
 * allowed ones. `website` gives the address and TXT records of a website that tests make, and null
 * for any other name.
 */
export function startDns({
  allowed,
  onBlocked,
  website = () => null,
  port = PORT,
  lookupServer = DOCKER_DNS,
}) {
  const server = createSocket("udp4");
  server.on("message", (query, client) => {
    const question = readQuestion(query);
    if (!question) {
      return;
    }
    const { host } = question;
    const site = website(host);
    if (site) {
      const records = websiteRecords(question.type, site);
      server.send(replyTo(query, question, { records }), client.port, client.address);
      return;
    }
    if (!isAllowed(host, allowed)) {
      onBlocked(host);
      server.send(replyTo(query, question, { code: NXDOMAIN }), client.port, client.address);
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
