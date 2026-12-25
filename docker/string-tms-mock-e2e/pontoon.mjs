// Pontoon (https://pontoon.mozilla.org/docs/dev/api/): a project's languages, the download of a file
// from its website, and uploads. The resource is `app.json`, in a project with the test project's ID.
// The answers have the shape that a Pontoon server gave in December 2026.
import { findProject, findString, projects, send } from "./projects.mjs";

const RESOURCE = "app.json";

async function readForm(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const headers = { "content-type": req.headers["content-type"] };
  return new Response(Buffer.concat(chunks), { headers }).formData();
}

export async function handlePontoon(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://pontoon-mock");

  // Everyone can download the files of a public project.
  if (req.method === "GET" && pathname === "/translations/") {
    const project = projects.get(searchParams.get("slug"));
    const language = searchParams.get("code");
    if (!project?.languages.includes(language) || searchParams.get("part") !== RESOURCE) {
      return send(res, 404, { error: "not_found" });
    }
    const texts = project.strings
      .map(({ key, translations }) => [key, translations[language]])
      .filter(([, text]) => text);
    return send(res, 200, Object.fromEntries(texts));
  }

  const project = findProject((req.headers.authorization ?? "").replace(/^Bearer /, ""));
  if (!project) return send(res, 403, { detail: "Invalid token." });

  if (req.method === "GET" && pathname === `/api/v2/projects/${project.id}/`) {
    return send(res, 200, { locales: project.languages });
  }
  if (req.method === "POST" && pathname === "/api/v2/upload/translations/") {
    const form = await readForm(req);
    if (form.get("project") !== project.id || form.get("resource") !== RESOURCE) {
      return send(res, 404, { detail: "Not found." });
    }
    const texts = Object.entries(JSON.parse(await form.get("uploadfile").text()));
    const undefinedKeys = [];
    for (const [key, text] of texts) {
      const string = findString(project, key);
      if (string) string.translations[form.get("locale")] = text;
      else undefinedKeys.push([key]);
    }
    return send(res, 200, {
      undefined_keys: undefinedKeys.slice(0, 100),
      undefined_keys_count: undefinedKeys.length,
    });
  }
}
