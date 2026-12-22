/** Something wrong with a JSON value, before it is sent. */
export type JsonProblem = { kind: "invalid" } | { kind: "duplicate"; key: string };

export type JsonResult = { ok: true; value: unknown } | { ok: false; problem: JsonProblem };

const JSON_TOKEN = /"(?:[^"\\]|\\.)*"|[{}[\],:]/g;

/**
 * The first key an object repeats, in text that is valid JSON. `JSON.parse` keeps the last one
 * without a word, so the value apps get would not be the one on screen.
 */
function duplicateKey(text: string): string | null {
  const tokens = text.match(JSON_TOKEN) ?? [];
  const objects: (Set<string> | null)[] = [];
  for (const [index, token] of tokens.entries()) {
    if (token === "{") {
      objects.push(new Set());
    } else if (token === "[") {
      objects.push(null);
    } else if (token === "}" || token === "]") {
      objects.pop();
    } else if (token.startsWith('"') && tokens[index + 1] === ":") {
      const key = JSON.parse(token) as string;
      const keys = objects.at(-1);
      if (keys?.has(key)) {
        return key;
      }
      keys?.add(key);
    }
  }
  return null;
}

export function parseJsonText(text: string): JsonResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, problem: { kind: "invalid" } };
  }
  const key = duplicateKey(text);
  return key === null ? { ok: true, value } : { ok: false, problem: { kind: "duplicate", key } };
}

/** An experiment flag's value is optional: an empty field turns the flag on with no value. */
export function parseOptionalJsonText(text: string): JsonResult {
  return text.trim() === "" ? { ok: true, value: null } : parseJsonText(text);
}

export function formatJsonValue(value: unknown): string {
  return value === null || value === undefined ? "" : JSON.stringify(value, null, 2);
}
