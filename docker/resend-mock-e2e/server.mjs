// Stands in for Resend with Vercel's emulator (https://github.com/vercel-labs/emulate), which keeps
// the emails the app sends in memory and sends none. The app reaches it through RESEND_BASE_URL.
//
// What this adds to the emulator:
//
// - Received emails: GET /emails/receiving/{id}, its /attachments and /attachments/{id}, and the
//   files behind their download addresses.
// - The attachments of sent emails, in GET /emails and GET /emails/{id}.
//
// Test controls, on the same port:
//
//   POST /_e2e/received-emails   someone writes to the app: { from, to: [], subject, text,
//                                attachments: [{ filename, contentType, content }] }, with base64
//                                content. Resend tells the app about it with a signed webhook.
//                                Answers { id, status }: the email's id, and what the app answered
//                                `authenticated: false`: no check says that the sender is genuine
//                                `forged: true`: the webhook is signed with another secret
//                                `expired: true`: the attachments can't be downloaded any more
//   POST /_e2e/received-emails/{id}/deliveries   Resend sends the same webhook again
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createServer, request as httpRequest } from "node:http";

import { createEmulator } from "emulate";

const PORT = 4080;
/** Where the emulator listens, inside this container only. */
const EMULATOR_PORT = 4081;

function setting(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const WEBHOOK_URL = setting("RESEND_WEBHOOK_URL");
const WEBHOOK_SECRET = setting("RESEND_WEBHOOK_SECRET");

/** Emails people sent to the app, by id. */
const received = new Map();
/** The attachments of emails the app sent, by email id. */
const sentAttachments = new Map();

class NotFound extends Error {}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function sendJson(res, status, value) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(value));
}

// ---- Received emails ----------------------------------------------------------------------------

function receiveEmail({ from, to, subject, text, attachments = [], ...options }) {
  const id = randomUUID();
  const address = /<([^>]+)>/.exec(from)?.[1] ?? from;
  const domain = address.split("@").at(-1);
  const email = {
    id,
    from,
    to,
    subject,
    text,
    messageId: `<${randomUUID()}@${domain}>`,
    createdAt: new Date().toISOString(),
    // The receiving mail server's verdict on the sender.
    authentication: `mx.resend.example; dkim=${options.authenticated === false ? "none" : "pass"} header.d=${domain}`,
    forged: options.forged === true,
    expired: options.expired === true,
    attachments: attachments.map(({ filename, contentType, content }) => ({
      id: randomUUID(),
      filename,
      contentType,
      content: Buffer.from(content, "base64"),
    })),
  };
  received.set(id, email);
  return email;
}

/** Tells the app about an email, as Resend does: without its text, signed in Svix's way. */
async function deliver(email) {
  const body = JSON.stringify({
    type: "email.received",
    created_at: email.createdAt,
    data: {
      email_id: email.id,
      created_at: email.createdAt,
      from: email.from,
      to: email.to,
      bcc: [],
      cc: [],
      message_id: email.messageId,
      subject: email.subject,
      attachments: email.attachments.map(attachmentSummary),
    },
  });
  const id = `msg_${randomUUID()}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const secret = email.forged
    ? randomBytes(24)
    : Buffer.from(WEBHOOK_SECRET.replace(/^whsec_/, ""), "base64");
  const signature = createHmac("sha256", secret)
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64");
  const response = await fetch(WEBHOOK_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "svix-id": id,
      "svix-timestamp": String(timestamp),
      "svix-signature": `v1,${signature}`,
    },
    body,
  });
  await response.arrayBuffer();
  return { id: email.id, status: response.status };
}

const attachmentSummary = ({ id, filename, contentType }) => ({
  id,
  filename,
  content_type: contentType,
  content_disposition: "attachment",
  content_id: null,
});

function attachmentDetails(req, email, attachment) {
  return {
    ...attachmentSummary(attachment),
    size: attachment.content.length,
    download_url: `http://${req.headers.host}/received-files/${email.id}/${attachment.id}`,
    expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  };
}

function receivedEmail(id) {
  const email = received.get(id);
  if (!email) throw new NotFound("Email not found");
  return email;
}

function receivedAttachment(emailId, id) {
  const email = receivedEmail(emailId);
  const attachment = email.attachments.find((candidate) => candidate.id === id);
  if (!attachment || email.expired) throw new NotFound("Attachment not found");
  return { email, attachment };
}

/** Answers a request about received emails. False when it is about something else. */
async function handleReceived(req, res, path) {
  const [first, second, id, part, attachmentId, ...rest] = path.split("/").slice(1);
  if (rest.length > 0) return false;

  if (first === "_e2e" && second === "received-emails" && req.method === "POST") {
    if (!id) {
      const email = receiveEmail(JSON.parse((await readBody(req)).toString("utf8")));
      sendJson(res, 201, await deliver(email));
      return true;
    }
    if (part === "deliveries" && !attachmentId) {
      sendJson(res, 200, await deliver(receivedEmail(id)));
      return true;
    }
    return false;
  }
  if (req.method !== "GET") return false;

  if (first === "received-files" && second && id && !part) {
    const { attachment } = receivedAttachment(second, id);
    res.writeHead(200, { "content-type": attachment.contentType });
    res.end(attachment.content);
    return true;
  }
  if (first !== "emails" || second !== "receiving" || !id) return false;

  if (!part) {
    const email = receivedEmail(id);
    sendJson(res, 200, {
      object: "email",
      id: email.id,
      from: email.from,
      to: email.to,
      bcc: [],
      cc: [],
      reply_to: [],
      subject: email.subject,
      text: email.text,
      html: null,
      headers: { "authentication-results": email.authentication },
      message_id: email.messageId,
      created_at: email.createdAt,
      attachments: email.attachments.map(attachmentSummary),
    });
    return true;
  }
  if (part !== "attachments") return false;
  if (attachmentId) {
    const { email, attachment } = receivedAttachment(id, attachmentId);
    sendJson(res, 200, { object: "attachment", ...attachmentDetails(req, email, attachment) });
    return true;
  }
  const email = receivedEmail(id);
  const data = email.expired
    ? []
    : email.attachments.map((attachment) => attachmentDetails(req, email, attachment));
  sendJson(res, 200, { object: "list", has_more: false, data });
  return true;
}

// ---- Everything else: the emulator --------------------------------------------------------------

/** Passes a request on to the emulator, and gives its whole answer. */
function askEmulator(req, body) {
  const { "transfer-encoding": _chunked, connection: _connection, ...headers } = req.headers;
  return new Promise((resolve, reject) => {
    const upstream = httpRequest(
      {
        host: "127.0.0.1",
        port: EMULATOR_PORT,
        method: req.method,
        path: req.url,
        agent: false,
        headers: { ...headers, "content-length": body.length },
      },
      (reply) => {
        readBody(reply).then(
          (content) => resolve({ status: reply.statusCode, headers: reply.headers, content }),
          reject,
        );
      },
    );
    upstream.on("error", reject);
    upstream.end(body);
  });
}

const withAttachments = (email) => ({ ...email, attachments: sentAttachments.get(email.id) ?? [] });

function parseJson(buffer) {
  try {
    return JSON.parse(buffer.toString("utf8"));
  } catch {
    return null;
  }
}

async function handle(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (await handleReceived(req, res, pathname)) return;

  const body = await readBody(req);
  const reply = await askEmulator(req, body);
  if (reply.status === 200 && req.method === "POST" && pathname === "/emails") {
    // The emulator forgets attachments.
    const { id } = parseJson(reply.content);
    const files = parseJson(body)?.attachments ?? [];
    sentAttachments.set(
      id,
      files.map(({ filename, content, content_type }) => ({ filename, content, content_type })),
    );
  }
  if (reply.status === 200 && req.method === "GET" && /^\/emails(\/[^/]+)?$/.test(pathname)) {
    const answer = parseJson(reply.content);
    sendJson(
      res,
      200,
      Array.isArray(answer.data)
        ? { ...answer, data: answer.data.map(withAttachments) }
        : withAttachments(answer),
    );
    return;
  }
  const { "transfer-encoding": _chunked, connection: _connection, ...headers } = reply.headers;
  res.writeHead(reply.status, { ...headers, "content-length": reply.content.length });
  res.end(reply.content);
}

const emulator = await createEmulator({ service: "resend", port: EMULATOR_PORT });

const server = createServer((req, res) => {
  handle(req, res).catch((error) => {
    const missing = error instanceof NotFound;
    if (!missing) console.error(error);
    if (res.headersSent) {
      res.destroy();
    } else {
      const statusCode = missing ? 404 : 500;
      const name = missing ? "not_found" : "application_error";
      sendJson(res, statusCode, { statusCode, name, message: error.message });
    }
  });
});
server.listen(PORT, "0.0.0.0", () => console.log(`Resend mock listening on ${PORT}`));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close();
    void emulator.close().then(() => process.exit(0));
  });
}
