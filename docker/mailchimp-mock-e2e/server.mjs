// Stands in for Mailchimp's Marketing API (https://mailchimp.com/developer/marketing/api/) with the
// calls that apps/hyperlocalise-web/src/lib/mailchimp and go-svc make for campaigns and templates. It
// is written from that documentation, and has not been compared with a real account.
//
// - docker/mock-gateway-e2e answers at the real https://login.mailchimp.com, which tells the app the
//   account's data center, and at https://us21.api.mailchimp.com, the one that every account here is
//   in. It passes each call on to port 4291.
// - Each access token reaches an account of its own, so tests never see each other's. An account that no
//   test filled is empty. A call without a token gets 401.
// - Every account has one audience, "Harbour passengers".
// - A template's own calls never answer with its HTML, as in the real API: only a campaign made from it
//   shows it. Its default content has the parts that people can edit.
// - A new campaign has no HTML until its content is saved.
// - Tests use the control API on plain HTTP port 4290:
//     PUT    /accounts/{token}                  { "campaigns": [{ id, title, subject, preview, fromName,
//                                                 html }], "templates": [{ id, name, html, sections }] }
//     PUT    /accounts/{token}/mode             { "mode": "normal" | "expired" | "busy" | "failing",
//                                                 "times": 3, "after": 1 }
//     GET    /accounts/{token}                  { "campaigns": [...], "templates": [...] } as they are now
//     PATCH  /accounts/{token}/campaigns/{id}   what a marketer saves: any of the fields above
//     DELETE /accounts/{token}/campaigns/{id}
//   PATCH and DELETE also work for templates. "expired": every call answers 401. "busy": the next
//   `times` calls answer 429. "failing": after `after` more saves, the next `times` saves answer 500.
//   Both are normal again after that.
// - Any other call gets 404 and a log line.
import { createServer } from "node:http";

const API_PORT = 4291;
const CONTROL_PORT = 4290;
const API_ENDPOINT = "https://us21.api.mailchimp.com";
const MODES = new Set(["normal", "expired", "busy", "failing"]);
const AUDIENCE = {
  id: "harbour001",
  name: "Harbour passengers",
  campaign_defaults: {
    from_name: "Harbour Ferries",
    from_email: "hello@harbour-ferries.test",
    subject: "",
    language: "en",
  },
};

/** token -> { campaigns, templates, nextId, mode, times, after }. Campaigns and templates are by id. */
const accounts = new Map();

/** An answer other than 200, thrown from anywhere in a handler. */
class HttpError extends Error {}
const refuse = (status, title, detail) =>
  Object.assign(new HttpError(detail), { status, title });
const notFound = () =>
  refuse(404, "Resource Not Found", "The requested resource could not be found.");

function send(res, status, body) {
  if (body === undefined) {
    res.writeHead(status);
    return res.end();
  }
  const type = status >= 400 ? "application/problem+json" : "application/json";
  res.writeHead(status, { "content-type": type });
  return res.end(JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

function found(map, id) {
  const value = map.get(id);
  if (!value) throw notFound();
  return value;
}

function loadAccount(token, { campaigns = [], templates = [] } = {}) {
  const editedAt = "2026-12-01T00:00:00+00:00";
  const byId = (items) => new Map(items.map((item) => [`${item.id}`, { editedAt, ...item }]));
  const account = {
    campaigns: byId(campaigns),
    templates: byId(templates),
    nextId: 9001,
    mode: "normal",
    times: 0,
    after: 0,
  };
  accounts.set(token, account);
  return account;
}

/** The account that the call's token reaches. */
function authorize(req) {
  const [, token] = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "") ?? [];
  const account = token && (accounts.get(token) ?? loadAccount(token));
  if (!account || account.mode === "expired") {
    throw refuse(401, "API Key Invalid", "Your API key may be invalid, or you've attempted to access the wrong datacenter.");
  }
  if (account.mode === "busy") {
    spend(account);
    throw refuse(429, "Too Many Requests", "You have exceeded the limit of 10 simultaneous connections.");
  }
  return account;
}

function spend(account) {
  account.times -= 1;
  if (account.times <= 0) account.mode = "normal";
}

/** Lets a save through, or fails it. */
function countSave(account) {
  if (account.mode !== "failing") return;
  if (account.after > 0) {
    account.after -= 1;
    return;
  }
  spend(account);
  throw refuse(500, "Internal Server Error", "An unexpected internal error has occurred.");
}

// ---- What the app calls -------------------------------------------------------------------------

function showCampaign({ id, title, subject, preview, fromName, templateId, editedAt }) {
  return {
    id,
    type: "regular",
    status: "save",
    create_time: editedAt,
    recipients: { list_id: AUDIENCE.id, list_name: AUDIENCE.name },
    settings: {
      title,
      subject_line: subject ?? "",
      preview_text: preview ?? "",
      from_name: fromName ?? AUDIENCE.campaign_defaults.from_name,
      reply_to: AUDIENCE.campaign_defaults.from_email,
      template_id: templateId ?? 0,
    },
  };
}

function showTemplate({ id, name, editedAt }) {
  return {
    id: Number(id),
    type: "user",
    name,
    content_type: "html",
    drag_and_drop: false,
    active: true,
    date_created: editedAt,
    date_edited: editedAt,
  };
}

function page(items, params) {
  const offset = Number(params.get("offset") ?? 0);
  return items.slice(offset, offset + Number(params.get("count") ?? 10));
}

function saveSettings(campaign, settings) {
  Object.assign(campaign, {
    title: settings.title ?? campaign.title,
    subject: settings.subject_line ?? campaign.subject,
    preview: settings.preview_text ?? campaign.preview,
    fromName: settings.from_name ?? campaign.fromName,
    editedAt: new Date().toISOString(),
  });
}

function createCampaign(account, { type, recipients, settings = {} }) {
  if (type !== "regular" || recipients?.list_id !== AUDIENCE.id) {
    throw refuse(400, "Invalid Resource", "The resource submitted could not be validated.");
  }
  const campaign = { id: `c${account.nextId}`, html: "", templateId: settings.template_id };
  if (campaign.templateId) {
    campaign.html = found(account.templates, `${campaign.templateId}`).html;
  }
  account.nextId += 1;
  saveSettings(campaign, settings);
  account.campaigns.set(campaign.id, campaign);
  return campaign;
}

function saveTemplate(account, id, { name, html }) {
  const template = id ? found(account.templates, id) : { id: `${account.nextId}` };
  if (!id) account.nextId += 1;
  Object.assign(template, {
    name: name ?? template.name,
    html: html ?? template.html,
    editedAt: new Date().toISOString(),
  });
  account.templates.set(template.id, template);
  return template;
}

async function handleCampaign(req, res, account, id, content) {
  const campaign = found(account.campaigns, id);
  const call = `${req.method}${content ? " content" : ""}`;
  switch (call) {
    case "GET":
      return send(res, 200, showCampaign(campaign));
    case "GET content":
      return send(res, 200, { html: campaign.html, plain_text: "", archive_html: campaign.html });
    case "PATCH":
      countSave(account);
      saveSettings(campaign, (await readJson(req)).settings ?? {});
      return send(res, 200, showCampaign(campaign));
    case "PUT content": {
      const { html, template } = await readJson(req);
      countSave(account);
      campaign.html = template ? found(account.templates, `${template.id}`).html : html;
      return send(res, 200, { html: campaign.html, plain_text: "", archive_html: campaign.html });
    }
    case "DELETE":
      account.campaigns.delete(id);
      return send(res, 204);
    default:
      throw notFound();
  }
}

async function handleTemplate(req, res, account, id, defaultContent) {
  const template = found(account.templates, id);
  if (req.method === "GET") {
    return send(
      res,
      200,
      defaultContent ? { sections: template.sections ?? {} } : showTemplate(template),
    );
  }
  if (req.method !== "PATCH" || defaultContent) throw notFound();
  const body = await readJson(req);
  countSave(account);
  return send(res, 200, showTemplate(saveTemplate(account, id, body)));
}

async function handleService(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  const account = authorize(req);
  const { campaigns, templates } = account;
  switch (`${req.method} ${pathname}`) {
    case "GET /oauth2/metadata":
      return send(res, 200, { dc: "us21", accountname: "Harbour", api_endpoint: API_ENDPOINT });
    case "GET /3.0/lists":
      return send(res, 200, { lists: page([AUDIENCE], searchParams), total_items: 1 });
    case `GET /3.0/lists/${AUDIENCE.id}`:
      return send(res, 200, AUDIENCE);
    case "GET /3.0/campaigns":
      return send(res, 200, {
        campaigns: page([...campaigns.values()], searchParams).map(showCampaign),
        total_items: campaigns.size,
      });
    case "POST /3.0/campaigns": {
      const body = await readJson(req);
      countSave(account);
      return send(res, 200, showCampaign(createCampaign(account, body)));
    }
    case "GET /3.0/templates":
      return send(res, 200, {
        templates: page([...templates.values()], searchParams).map(showTemplate),
        total_items: templates.size,
      });
    case "POST /3.0/templates": {
      const body = await readJson(req);
      countSave(account);
      return send(res, 200, showTemplate(saveTemplate(account, null, body)));
    }
  }
  const [, campaignId, content] =
    pathname.match(/^\/3\.0\/campaigns\/([^/]+)(\/content)?$/) ?? [];
  if (campaignId) return handleCampaign(req, res, account, campaignId, content);
  const [, templateId, defaultContent] =
    pathname.match(/^\/3\.0\/templates\/([^/]+)(\/default-content)?$/) ?? [];
  if (templateId) return handleTemplate(req, res, account, templateId, defaultContent);
  throw notFound();
}

// ---- The test controls --------------------------------------------------------------------------

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const [, root, token, kind, id] = pathname.split("/").map(decodeURIComponent);
  if (root !== "accounts" || !token) throw notFound();
  if (!kind && req.method === "PUT") {
    loadAccount(token, await readJson(req));
    return send(res, 204);
  }
  const account = found(accounts, token);
  if (!kind && req.method === "GET") {
    return send(res, 200, {
      campaigns: [...account.campaigns.values()],
      templates: [...account.templates.values()],
    });
  }
  if (kind === "mode" && req.method === "PUT") {
    const { mode, times = 1, after = 0 } = await readJson(req);
    if (!MODES.has(mode)) throw refuse(400, "Bad Request", "mode");
    Object.assign(account, { mode, times, after });
    return send(res, 204);
  }
  if (kind !== "campaigns" && kind !== "templates") throw notFound();
  const item = found(account[kind], id);
  if (req.method === "DELETE") {
    account[kind].delete(id);
    return send(res, 204);
  }
  if (req.method !== "PATCH") throw notFound();
  Object.assign(item, await readJson(req), { editedAt: new Date().toISOString() });
  return send(res, 204);
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      if (error.status === 404) {
        console.error(`mailchimp-mock: no answer for ${req.method} ${req.url}`);
      } else if (!(error instanceof HttpError)) {
        console.error("mailchimp-mock:", error);
      }
      if (res.headersSent) return res.end();
      const { status, title, message } =
        error instanceof HttpError ? error : refuse(500, "Internal Server Error", "internal error");
      return send(res, status, { type: "about:blank", title, status, detail: message });
    });
  };
}

for (const [name, handler, port] of [
  ["Mailchimp", handleService, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`mailchimp-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
