// Stands in for the HubSpot API (https://developers.hubspot.com/docs/api/overview) with the calls an
// automation makes to import a marketing email, and the lists behind the automation's settings:
//   GET /marketing/v3/emails          one page with the one email
//   GET /marketing/v3/emails/{id}     that email with its content
//   GET /cms/v3/blogs/posts           no blog posts
//   GET /marketing/forms/2026-09-beta no forms
//
// - docker/mock-gateway-e2e answers at the real https://api.hubapi.com and passes each call on to
//   port 4061. It records the calls and their tokens, so a test reads them there.
// - Every account holds the same content. Any bearer token is accepted, and a call without one gets
//   401, as from HubSpot. The tokens come from the WorkOS emulator, which HubSpot does not know.
// - Nothing can be changed. A call that is not listed here gets 404 and is logged.
import { createServer } from "node:http";

const PORT = 4061;
const UPDATED_AT = "2026-12-01T00:00:00.000Z";

/** src/e2e/helpers/pipes-fixture.ts in the web app repeats this email's id, name and language. */
const EMAIL = {
  id: "7001",
  name: "Harbour welcome",
  language: "en",
  subject: "Welcome aboard the harbour ferry",
  state: "DRAFT",
  type: "BATCH_EMAIL",
  isPublished: false,
  createdAt: UPDATED_AT,
  updatedAt: UPDATED_AT,
  content: {
    widgets: {
      greeting: { id: "greeting", body: { html: "<p>Your first crossing is free.</p>" } },
    },
  },
};

/** The email as a list shows it, without its content. */
function emailSummary({ content: _content, ...summary }) {
  return summary;
}

const RESPONSES = {
  "/marketing/v3/emails": { total: 1, results: [emailSummary(EMAIL)] },
  [`/marketing/v3/emails/${EMAIL.id}`]: EMAIL,
  "/cms/v3/blogs/posts": { total: 0, results: [] },
  "/marketing/forms/2026-09-beta": { results: [] },
};

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { status: "ok" });
  if (!/^Bearer \S+$/.test(req.headers.authorization ?? "")) {
    return send(res, 401, {
      status: "error",
      category: "INVALID_AUTHENTICATION",
      message: "Authentication credentials not found.",
    });
  }
  // HubSpot's own client ends the address of a list with a slash.
  const body = RESPONSES[pathname.replace(/\/$/, "")];
  if (req.method !== "GET" || !body) {
    console.error(`hubspot-mock: no answer for ${req.method} ${req.url}`);
    return send(res, 404, {
      status: "error",
      category: "OBJECT_NOT_FOUND",
      message: "Not in the HubSpot mock.",
    });
  }
  return send(res, 200, body);
}).listen(PORT, () => console.log(`hubspot-mock: API on port ${PORT}`));
