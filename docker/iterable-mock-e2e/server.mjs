// Stands in for Iterable's API (https://api.iterable.com/api/docs) with the calls that
// apps/hyperlocalise-web/src/lib/iterable and go-svc make for templates and snippets. It is written from
// that documentation, and has not been compared with a real project.
//
// - docker/mock-gateway-e2e answers at the real https://api.iterable.com and https://api.eu.iterable.com,
//   and passes each call on to port 4321.
// - Each API key reaches a project of its own, so tests never see each other's. Only the keys that a test
//   loaded are known. Any other gets 401, and so does a key in the other data center.
// - A template has content in each language, and a default language. Reading a language that it does not
//   have answers 404. Saving one that the project does not have answers 400.
// - The API cannot change a drag-and-drop email or in-app message, and does not say who made one: only the
//   other editors have a name in `editorType`.
// - Tests use the control API on plain HTTP port 4320:
//     PUT    /projects/{key}                    { "region": "us" | "eu", "locales": ["en", "fr-FR"],
//                                                 "templates": [{ id, medium, name, editorType, settings,
//                                                 content: { en: {...} } }],
//                                                 "snippets": [{ name, content, variables }] }
//     PUT    /projects/{key}/mode               { "mode": "normal" | "expired" | "busy" | "failing",
//                                                 "times": 3, "after": 1 }
//     GET    /projects/{key}                    { "templates": [...], "snippets": [...] } as they are now
//     PATCH  /projects/{key}/templates/{id}     { "name", "locale", "content" }: what a marketer saves. The
//                                                 fields of `content` go to the language `locale`
//     DELETE /projects/{key}/templates/{id}
//   `medium` is Email, InApp, Push or SMS. The first of `locales` is the default. "expired": every call
//   answers 401. "busy": the next `times` calls answer 429. "failing": after `after` more saves, the next
//   `times` saves answer 500. Both are normal again after that.
// - Any other call gets 404 and a log line.
import { createServer } from "node:http";

const API_PORT = 4321;
const CONTROL_PORT = 4320;
const MODES = new Set(["normal", "expired", "busy", "failing"]);
const HOSTS = { us: "api.iterable.com", eu: "api.eu.iterable.com" };
const MEDIUMS = { email: "Email", inapp: "InApp", push: "Push", sms: "SMS" };
/** What each medium keeps for each language. The rest of a save goes to the template. */
const CONTENT_FIELDS = {
  Email: ["subject", "preheaderText", "html", "plainText"],
  InApp: ["html", "inboxMetadata"],
  Push: ["title", "message"],
  SMS: ["message"],
};

/** key -> { region, locales, templates, snippets, nextId, mode, times, after }. */
const projects = new Map();

/** An answer other than 200, thrown from anywhere in a handler. */
class HttpError extends Error {}
const refuse = (status, code, message) =>
  Object.assign(new HttpError(message), { status, code });
const notFound = (what = "Not found") => refuse(404, "NotFound", what);

function send(res, status, body) {
  if (body === undefined) {
    res.writeHead(status);
    return res.end();
  }
  res.writeHead(status, { "content-type": "application/json" });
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
  if (!value) throw notFound(`${id} does not exist`);
  return value;
}

function loadProject(key, { region = "us", locales = ["en"], templates = [], snippets = [] }) {
  projects.set(key, {
    region,
    locales,
    templates: new Map(templates.map((template) => [Number(template.id), template])),
    snippets: new Map(snippets.map((snippet) => [snippet.name, snippet])),
    nextId: 900001,
    mode: "normal",
    times: 0,
    after: 0,
  });
}

/** The project that the call's API key reaches in this data center. */
function authorize(req) {
  const project = projects.get(req.headers["api-key"]);
  const host = (req.headers.host ?? "").split(":")[0];
  if (!project || project.mode === "expired" || HOSTS[project.region] !== host) {
    throw refuse(401, "BadApiKey", "Invalid API key");
  }
  if (project.mode === "busy") {
    spend(project);
    throw refuse(429, "RateLimitExceeded", "Rate limit exceeded");
  }
  return project;
}

function spend(project) {
  project.times -= 1;
  if (project.times <= 0) project.mode = "normal";
}

/** Lets a save through, or fails it. */
function countSave(project) {
  if (project.mode !== "failing") return;
  if (project.after > 0) {
    project.after -= 1;
    return;
  }
  spend(project);
  throw refuse(500, "GenericError", "An error occurred");
}

// ---- What the app calls -------------------------------------------------------------------------

function listTemplates(project, params) {
  const medium = params.get("messageMedium");
  const all = [...project.templates.values()].filter(
    (template) => !medium || template.medium === medium,
  );
  const size = Number(params.get("pageSize") ?? 10);
  const start = (Number(params.get("page") ?? 1) - 1) * size;
  return {
    templates: all
      .slice(start, start + size)
      .map(({ id, name }) => ({ templateId: Number(id), name, messageTypeId: 1 })),
    totalTemplatesCount: all.length,
    ...(start + size < all.length ? { nextPageUrl: "/api/templates?next" } : {}),
  };
}

function showTemplate(project, template, locale = project.locales[0]) {
  const content = template.content[locale];
  if (!content) throw notFound(`Template ${template.id} has no content for locale ${locale}`);
  return {
    templateId: Number(template.id),
    name: template.name,
    messageTypeId: 1,
    ...(template.editorType ? { editorType: template.editorType } : {}),
    ...template.settings,
    ...content,
    locale,
  };
}

function saveContent(project, template, { locale = project.locales[0], ...fields }) {
  if (!project.locales.includes(locale)) {
    throw refuse(400, "BadParams", `Locale ${locale} is not defined for this project`);
  }
  const names = CONTENT_FIELDS[template.medium];
  const content = Object.fromEntries(
    names.filter((name) => fields[name] !== undefined).map((name) => [name, fields[name]]),
  );
  template.content[locale] = { ...template.content[locale], ...content };
}

function updateTemplate(project, medium, { templateId, name, ...fields }) {
  const template = found(project.templates, Number(templateId));
  if (template.medium !== medium) throw notFound();
  if ((medium === "Email" || medium === "InApp") && !template.editorType) {
    throw refuse(400, "BadParams", "Templates made with the drag-and-drop editor can't be updated");
  }
  saveContent(project, template, fields);
  if (name) template.name = name;
}

/** Makes a template with our own ID, or saves over the one that has it. */
function upsertTemplate(project, medium, { clientTemplateId, name, ...fields }) {
  let template = [...project.templates.values()].find(
    (item) => item.medium === medium && item.clientTemplateId === clientTemplateId,
  );
  if (!template) {
    template = { id: project.nextId, medium, clientTemplateId, editorType: "WYSIWYG", content: {} };
    project.nextId += 1;
    project.templates.set(template.id, template);
  }
  const names = CONTENT_FIELDS[medium];
  template.name = name;
  template.settings = Object.fromEntries(
    Object.entries(fields).filter(([field]) => !names.includes(field) && field !== "locale"),
  );
  saveContent(project, template, fields);
}

const saved = (msg = "") => ({ msg, code: "Success", params: null });

async function handleService(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  const project = authorize(req);
  const call = `${req.method} ${pathname}`;
  if (call === "GET /api/templates") return send(res, 200, listTemplates(project, searchParams));
  if (call === "GET /api/templates/getByClientTemplateId") {
    const id = searchParams.get("clientTemplateId");
    const templates = [...project.templates.values()]
      // In-app messages made through the API are not found this way.
      .filter((template) => template.medium !== "InApp" && template.clientTemplateId === id)
      .map((template) => showTemplate(project, template));
    return send(res, 200, { templates });
  }
  const [, mediumPath, action] =
    pathname.match(/^\/api\/templates\/(email|inapp|push|sms)\/(get|update|upsert)$/) ?? [];
  const medium = MEDIUMS[mediumPath];
  if (action === "get" && req.method === "GET") {
    const template = found(project.templates, Number(searchParams.get("templateId")));
    if (template.medium !== medium) throw notFound();
    const locale = searchParams.get("locale") ?? undefined;
    return send(res, 200, showTemplate(project, template, locale));
  }
  if (action && req.method === "POST") {
    const body = await readJson(req);
    countSave(project);
    (action === "update" ? updateTemplate : upsertTemplate)(project, medium, body);
    return send(res, 200, saved());
  }
  if (call === "GET /api/snippets") {
    return send(res, 200, { snippets: [...project.snippets.values()] });
  }
  const [, name] = pathname.match(/^\/api\/snippets\/([^/]+)$/) ?? [];
  if (name && req.method === "GET") {
    return send(res, 200, { snippet: found(project.snippets, decodeURIComponent(name)) });
  }
  if (name && req.method === "PUT") {
    const body = await readJson(req);
    countSave(project);
    const key = decodeURIComponent(name);
    project.snippets.set(key, { ...project.snippets.get(key), name: key, ...body });
    return send(res, 200, { snippetId: 1 });
  }
  throw notFound();
}

// ---- The test controls --------------------------------------------------------------------------

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const [, root, key, kind, id] = pathname.split("/").map(decodeURIComponent);
  if (root !== "projects" || !key) throw notFound();
  if (!kind && req.method === "PUT") {
    loadProject(key, await readJson(req));
    return send(res, 204);
  }
  const project = found(projects, key);
  if (!kind && req.method === "GET") {
    return send(res, 200, {
      templates: [...project.templates.values()],
      snippets: [...project.snippets.values()],
    });
  }
  if (kind === "mode" && req.method === "PUT") {
    const { mode, times = 1, after = 0 } = await readJson(req);
    if (!MODES.has(mode)) throw refuse(400, "BadParams", "mode");
    Object.assign(project, { mode, times, after });
    return send(res, 204);
  }
  if (kind !== "templates") throw notFound();
  const template = found(project.templates, Number(id));
  if (req.method === "DELETE") {
    project.templates.delete(Number(id));
    return send(res, 204);
  }
  if (req.method !== "PATCH") throw notFound();
  const { name, locale, content = {} } = await readJson(req);
  if (name) template.name = name;
  saveContent(project, template, { locale, ...content });
  return send(res, 204);
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      if (error.status === 404) {
        console.error(`iterable-mock: no answer for ${req.method} ${req.url}`);
      } else if (!(error instanceof HttpError)) {
        console.error("iterable-mock:", error);
      }
      if (res.headersSent) return res.end();
      const { status, code, message } =
        error instanceof HttpError ? error : refuse(500, "GenericError", "internal error");
      return send(res, status, { msg: message, code, params: null });
    });
  };
}

for (const [name, handler, port] of [
  ["Iterable", handleService, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`iterable-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
