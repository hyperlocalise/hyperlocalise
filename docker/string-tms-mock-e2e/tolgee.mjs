// Tolgee's REST API (https://docs.tolgee.io/api) with a project API key: the languages, the
// translations, and an import that can replace them. The answers have the shape that the Tolgee server gave in December 2026.
import {
  addString,
  findProject,
  findString,
  readText,
  send,
  SOURCE_LANGUAGE,
} from "./projects.mjs";

/** Tolgee writes a plural with a line for each form, and moves the words around it into each. */
function writeInTolgeesWay(text) {
  const [, before, argument, forms, after] =
    text.match(/^([^{]*)\{(\w+), plural,((?:\s*[\w=]+ \{[^{}]*\})+)\s*\}([^{]*)$/) ?? [];
  if (!argument) return text;
  const lines = [...forms.matchAll(/([\w=]+) \{([^{}]*)\}/g)].map(
    ([, form, words]) => `${form} {${before}${words}${after}}`,
  );
  return `{${argument}, plural,\n${lines.join("\n")}\n}`;
}

function textsIn(project, language) {
  const texts = project.strings.map((string) => [
    string.key,
    language === SOURCE_LANGUAGE ? string.source : string.translations[language],
  ]);
  return Object.fromEntries(texts.filter(([, text]) => text));
}

export async function handleTolgee(req, res) {
  const { pathname } = new URL(req.url, "http://tolgee-mock");
  const project = findProject(req.headers["x-api-key"]);
  if (!project) return send(res, 401, { code: "invalid_project_api_key", params: null });
  const languages = [SOURCE_LANGUAGE, ...project.languages];

  if (req.method === "GET" && pathname === "/v2/projects/languages") {
    const items = languages.map((tag) => ({ tag, base: tag === SOURCE_LANGUAGE }));
    return send(res, 200, { _embedded: { languages: items } });
  }
  const [, tags] = pathname.match(/^\/v2\/projects\/translations\/([^/]+)$/) ?? [];
  if (tags && req.method === "GET") {
    const wanted = decodeURIComponent(tags).split(",");
    return send(
      res,
      200,
      Object.fromEntries(wanted.map((language) => [language, textsIn(project, language)])),
    );
  }
  if (req.method === "POST" && pathname === "/v2/projects/single-step-import-resolvable") {
    const { keys } = JSON.parse(await readText(req));
    const unknown = keys
      .flatMap(({ translations }) => Object.keys(translations))
      .find((language) => !languages.includes(language));
    if (unknown) return send(res, 400, { code: "existing_language_not_selected" });
    for (const { name, translations } of keys) {
      const string = findString(project, name) ?? addString(project, name, "");
      for (const [language, { text }] of Object.entries(translations)) {
        if (language === SOURCE_LANGUAGE) string.source = writeInTolgeesWay(text);
        else string.translations[language] = writeInTolgeesWay(text);
      }
    }
    return send(res, 200, { unresolvedConflicts: [] });
  }
}
