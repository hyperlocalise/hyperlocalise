// Weblate's REST API (https://docs.weblate.org/en/latest/api.html): a component with its languages,
// and its strings read, added and translated. The component is `app`, in a project with the test
// project's ID. The answers have the shape that Weblate 2026.12 gave.
import {
  addString,
  findProject,
  findString,
  readText,
  send,
  SOURCE_LANGUAGE,
} from "./projects.mjs";

const TRANSLATED = 20;

/** The ID of a string in a language: the place of both in the project. */
const unitId = (project, string, language) =>
  project.strings.indexOf(string) * 100 + project.languages.indexOf(language) + 1;

const units = (project, language) =>
  project.strings.map((string) => {
    const target =
      language === SOURCE_LANGUAGE ? string.source : (string.translations[language] ?? "");
    return {
      id: unitId(project, string, language),
      context: string.key,
      source: [string.source],
      target: [target],
      state: target ? TRANSLATED : 0,
    };
  });

export async function handleWeblate(req, res) {
  const { pathname } = new URL(req.url, "http://weblate-mock");
  const project = findProject((req.headers.authorization ?? "").replace(/^Token /, ""));
  if (!project) {
    return send(res, 401, {
      errors: [{ code: "authentication_failed", detail: "Invalid token." }],
    });
  }
  const list = (results) => send(res, 200, { count: results.length, next: null, results });

  const component = `/api/components/${project.id}/app/`;
  if (req.method === "GET" && pathname === component) {
    return send(res, 200, {
      template: "lang/en.json",
      source_language: { code: SOURCE_LANGUAGE },
    });
  }
  if (req.method === "GET" && pathname === `${component}translations/`) {
    return list([SOURCE_LANGUAGE, ...project.languages].map((code) => ({ language: { code } })));
  }

  const [, language] = pathname.match(/^\/api\/translations\/[^/]+\/app\/([^/]+)\/units\/$/) ?? [];
  if (language && pathname.includes(`/${project.id}/`)) {
    if (req.method === "GET") return list(units(project, language));
    if (req.method === "POST" && language === SOURCE_LANGUAGE) {
      const { key, value } = JSON.parse(await readText(req));
      if (findString(project, key)) return send(res, 400, { errors: [{ code: "invalid" }] });
      addString(project, key, value[0]);
      return send(res, 200, {});
    }
  }

  const [, id] = pathname.match(/^\/api\/units\/(\d+)\/$/) ?? [];
  if (id && req.method === "PATCH") {
    const { target } = JSON.parse(await readText(req));
    const string = project.strings[Math.floor(Number(id) / 100)];
    string.translations[project.languages[(Number(id) % 100) - 1]] = target[0];
    return send(res, 200, {});
  }
}
