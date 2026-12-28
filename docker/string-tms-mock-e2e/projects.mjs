/** id -> { id, token, languages, strings, format } */
export const projects = new Map();

/** The language that every project translates from. */
export const SOURCE_LANGUAGE = "en";

export function send(res, status, body, headers = {}) {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  return res.end(body === undefined ? undefined : JSON.stringify(body));
}

export async function readText(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

export const findProject = (token) =>
  [...projects.values()].find((project) => project.token === token);

export const findString = (project, key) => project.strings.find((string) => string.key === key);

export function addString(project, key, source) {
  const string = { key, source, translations: {} };
  project.strings.push(string);
  return string;
}
