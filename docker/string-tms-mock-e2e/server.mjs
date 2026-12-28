// Stands in for the APIs of Weblate, Tolgee, Transifex and Pontoon, with the calls that
// `hl sync push` and `hl sync pull` make. Each has a file with its calls, such as weblate.mjs.
//
// - docker/mock-gateway-e2e answers at their real addresses, and at the one of a Weblate that a
//   company hosts itself.
// - Tests use the control API on plain HTTP port 4400. A project is in one of the four, by its token:
//     PUT /projects/{id}               load { token, languages, strings, format }. English is the
//                                      source language, and `languages` are the target ones. A string
//                                      is { key, source, translations }, with the translations by
//                                      language. Only Transifex has a `format`
//     GET /projects/{id}               the project's strings now, in the same form
//     PUT /projects/{id}/translations  people there translate: { language, texts }
// - A call that is not listed gets 404 and is logged.
import { createServer } from "node:http";

import { handlePontoon } from "./pontoon.mjs";
import { projects, readText, send } from "./projects.mjs";
import { handleTolgee } from "./tolgee.mjs";
import { handleTransifex } from "./transifex.mjs";
import { handleWeblate } from "./weblate.mjs";

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (req.method === "GET" && pathname === "/health") return send(res, 200, { ok: true });

  const [collection, id, part] = pathname.split("/").slice(1).map(decodeURIComponent);
  if (collection !== "projects" || !id) return send(res, 404, { error: "not_found" });
  if (req.method === "PUT" && !part) {
    const { token, languages, strings = [], format } = JSON.parse(await readText(req));
    if (!token || !languages) return send(res, 400, { error: "invalid_project" });
    projects.set(id, { id, token, languages, strings, format });
    return send(res, 204);
  }
  const project = projects.get(id);
  if (!project) return send(res, 404, { error: "unknown_project" });
  if (req.method === "GET" && !part) return send(res, 200, { strings: project.strings });
  if (req.method === "PUT" && part === "translations") {
    const { language, texts } = JSON.parse(await readText(req));
    for (const string of project.strings) {
      if (string.key in texts) string.translations[language] = texts[string.key];
    }
    return send(res, 204);
  }
  return send(res, 405, { error: "method_not_allowed" });
}

function listen(name, port, handler) {
  createServer((req, res) => {
    Promise.resolve(handler(req, res)).then(
      () => {
        if (res.headersSent) return;
        console.error(`${name}: no answer for ${req.method} ${req.url}`);
        send(res, 404, { error: "not_found" });
      },
      (error) => {
        console.error(`${name}:`, error);
        if (!res.headersSent) send(res, 400, { error: "bad_request" });
      },
    );
  }).listen(port, () => console.log(`${name} on port ${port}`));
}

listen("string-tms-mock Weblate", 4401, handleWeblate);
listen("string-tms-mock Tolgee", 4402, handleTolgee);
listen("string-tms-mock Transifex", 4403, handleTransifex);
listen("string-tms-mock Pontoon", 4404, handlePontoon);
listen("string-tms-mock controls", 4400, handleControl);
