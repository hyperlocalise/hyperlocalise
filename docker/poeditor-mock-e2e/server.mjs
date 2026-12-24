// Stands in for POEditor (https://poeditor.com/docs/api), with the calls that `hl sync push` and
// `hl sync pull` make: a project's languages and terms, new terms, and new translations.
//
// - docker/mock-gateway-e2e answers at the real https://api.poeditor.com and passes each call on to
//   port 4381.
// - Tests use the control API on plain HTTP port 4380. `id` is the project's ID in POEditor:
//     PUT    /projects/{id}  load { apiToken, languages, terms }. A term is { term, context,
//                            translations }, with the translations by language code
//     GET    /projects/{id}  the project's terms now, in the same form
//     DELETE /projects/{id}  forget the project
// - As at POEditor, a refused call answers 200, with the reason in `response`.
// - A call that is not listed here gets 404 and is logged.
import { createServer } from "node:http";

const API_PORT = 4381;
const CONTROL_PORT = 4380;

/** id -> { apiToken, languages, terms } */
const projects = new Map();

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  return res.end(body === undefined ? undefined : JSON.stringify(body));
}

const succeed = (res, result) =>
  send(res, 200, { response: { status: "success", code: "200", message: "OK" }, result });

const refuse = (res, code, message) =>
  send(res, 200, { response: { status: "fail", code, message } });

async function readText(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

const findTerm = (project, { term, context = "" }) =>
  project.terms.find((item) => item.term === term && item.context === context);

function addTerms(project, items) {
  let added = 0;
  for (const { term, context = "", plural = "" } of items) {
    if (findTerm(project, { term, context })) continue;
    project.terms.push({ term, context, plural, translations: {} });
    added += 1;
  }
  return { terms: { parsed: items.length, added } };
}

/**
 * Writes translations: `added` only where the term has none yet, `updated` only where it has one.
 * POEditor passes over the others, and over a term that the project does not have.
 */
function writeTranslations(project, language, items, count) {
  let written = 0;
  for (const item of items) {
    const term = findTerm(project, item);
    const { content } = item.translation;
    if (!term || Boolean(term.translations[language]) !== (count === "updated")) continue;
    if (term.translations[language] === content) continue;
    term.translations[language] = content;
    written += 1;
  }
  return { translations: { parsed: items.length, [count]: written } };
}

async function handleApi(req, res) {
  const { pathname } = new URL(req.url, "http://poeditor-mock");
  const form = new URLSearchParams(await readText(req));
  const project = projects.get(form.get("id"));
  if (![...projects.values()].some(({ apiToken }) => apiToken === form.get("api_token"))) {
    return refuse(res, "4011", "Invalid API Token");
  }
  if (project?.apiToken !== form.get("api_token")) {
    return refuse(res, "403", "You don't have permission to access this resource");
  }
  const language = form.get("language");
  if (language && !project.languages.includes(language)) {
    return refuse(res, "4044", "Project language does not exist.");
  }

  switch (`${req.method} ${pathname}`) {
    case "POST /v2/languages/list":
      return succeed(res, { languages: project.languages.map((code) => ({ name: code, code })) });
    case "POST /v2/terms/list":
      return succeed(res, {
        terms: project.terms.map(({ term, context, plural, translations }) => ({
          term,
          context,
          plural,
          ...(language ? { translation: { content: translations[language] ?? "" } } : {}),
        })),
      });
    case "POST /v2/terms/add":
      return succeed(res, addTerms(project, JSON.parse(form.get("data"))));
    case "POST /v2/translations/add":
    case "POST /v2/translations/update": {
      const count = pathname.endsWith("/add") ? "added" : "updated";
      const items = JSON.parse(form.get("data"));
      return succeed(res, writeTranslations(project, language, items, count));
    }
    default:
      console.error(`poeditor-mock: no answer for ${req.method} ${pathname}`);
      return send(res, 404, { error: "not_found" });
  }
}

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (req.method === "GET" && pathname === "/health") return send(res, 200, { ok: true });

  const [collection, id] = pathname.split("/").slice(1).map(decodeURIComponent);
  if (collection !== "projects" || !id) return send(res, 404, { error: "not_found" });
  if (req.method === "PUT") {
    const { apiToken, languages, terms = [] } = JSON.parse(await readText(req));
    if (!apiToken || !languages) return send(res, 400, { error: "invalid_project" });
    projects.set(id, {
      apiToken,
      languages,
      terms: terms.map((term) => ({ context: "", plural: "", translations: {}, ...term })),
    });
    return send(res, 204);
  }
  const project = projects.get(id);
  if (!project) return send(res, 404, { error: "unknown_project" });
  if (req.method === "GET") return send(res, 200, { terms: project.terms });
  if (req.method === "DELETE") {
    projects.delete(id);
    return send(res, 204);
  }
  return send(res, 405, { error: "method_not_allowed" });
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      console.error("poeditor-mock:", error);
      if (!res.headersSent) send(res, 400, { error: "bad_request" });
    });
  };
}

createServer(guard(handleApi)).listen(API_PORT, () =>
  console.log(`poeditor-mock: API on port ${API_PORT}`),
);

createServer(guard(handleControl)).listen(CONTROL_PORT, () =>
  console.log(`poeditor-mock: controls on http://localhost:${CONTROL_PORT}`),
);
