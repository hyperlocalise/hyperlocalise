/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */

/**
 * Android's `strings.xml` as over-the-air bundles write it. An Android build reads a resource's
 * text by its own rules on top of XML: a backslash escapes, a double quote starts or ends quoted
 * text and is dropped, runs of spaces become one, and a leading `@` or `?` makes a reference.
 * The Android SDK (`apps/ota-android`) reads bundles by the same rules, so a string looks the
 * same over the air as in the build.
 */

const PLURAL_CATEGORIES = ["zero", "one", "two", "few", "many", "other"] as const;
const PLURAL_FORM_KEY = /^(.+)\.(zero|one|two|few|many|other)$/;

const XLIFF_NAMESPACE = "urn:oasis:names:tc:xliff:document:1.2";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** One tag, CDATA section or comment, or one entity. */
const MARKUP =
  /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<(\/?)([A-Za-z_][\w.-]*(?::[\w.-]+)?)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
const ENTITY = /&(?:(amp|lt|gt|quot|apos)|#(\d{1,7})|#x([0-9a-fA-F]{1,6}));/y;

type Token =
  | { kind: "text"; raw: string; text: string }
  | { kind: "markup"; raw: string }
  | { kind: "cdata"; raw: string; text: string };

/** The value as XML tokens, or null when it is not well-formed on its own. */
function tokenize(value: string): Token[] | null {
  const tokens: Token[] = [];
  const open: string[] = [];
  let raw = "";
  let text = "";
  const endText = () => {
    if (raw) {
      tokens.push({ kind: "text", raw, text });
    }
    raw = "";
    text = "";
  };
  let index = 0;
  while (index < value.length) {
    const char = value[index]!;
    if (char === "<") {
      MARKUP.lastIndex = index;
      const match = MARKUP.exec(value);
      if (!match) {
        return null;
      }
      endText();
      index = MARKUP.lastIndex;
      const [markup, cdata, closing, name, , selfClosing] = match;
      if (cdata !== undefined) {
        tokens.push({ kind: "cdata", raw: markup, text: cdata });
        continue;
      }
      if (name !== undefined) {
        // Only the prefix the bundle declares.
        if (name.includes(":") && !name.startsWith("xliff:")) {
          return null;
        }
        if (closing) {
          if (open.pop() !== name) {
            return null;
          }
        } else if (!selfClosing) {
          open.push(name);
        }
      }
      tokens.push({ kind: "markup", raw: markup });
      continue;
    }
    if (char === "&") {
      ENTITY.lastIndex = index;
      const match = ENTITY.exec(value);
      if (!match) {
        return null;
      }
      const [entity, named, decimal, hex] = match;
      const codePoint = decimal ? Number.parseInt(decimal, 10) : Number.parseInt(hex ?? "0", 16);
      if (!named && (codePoint === 0 || codePoint > 0x10ffff)) {
        return null;
      }
      raw += entity;
      text += named ? ENTITIES[named] : String.fromCodePoint(codePoint);
      index = ENTITY.lastIndex;
      continue;
    }
    raw += char;
    text += char;
    index += 1;
  }
  endText();
  return open.length === 0 ? tokens : null;
}

function escapeXmlText(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function escapeXmlAttribute(value: string): string {
  return escapeXmlText(value).replaceAll('"', "&quot;");
}

/** Plain text, such as a JSON file's, as a resource value that reads back to the same text. */
export function encodePlainAndroidText(text: string): string {
  const escaped = text
    .replaceAll(/[\\'"]/g, String.raw`\$&`)
    .replaceAll("\n", String.raw`\n`)
    .replaceAll("\t", String.raw`\t`)
    .replaceAll("\r", String.raw`\u000d`)
    // Spaces the build would drop: all but the last of a run, and those at either end.
    .replaceAll(/ (?= )|^ | $/g, String.raw`\u0020`)
    .replace(/^[@?]/, String.raw`\$&`);
  return escapeXmlText(escaped);
}

const RESOURCE_REFERENCE =
  /^\s*(?:@(?:[\w.]+:)?[a-z]+\/[\w.]+|\?(?:[\w.]+:)?(?:[a-z]+\/)?[\w.]+)\s*$/;

/**
 * Text from an Android file, which already is a resource value: only what the build would refuse
 * is escaped, as the file export does (`encodeAndroidResourceValue` in
 * `internal/i18n/translationfileparser/android_xml_parser.go`).
 */
export function encodeRawAndroidText(value: string): string {
  if (RESOURCE_REFERENCE.test(value) && value.trimStart().startsWith("@")) {
    return value;
  }
  const lead = /^[@?]/.test(value) ? "\\" : "";
  const trimmed = value.trim();
  const isQuoted = trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"');
  const escapeQuotes = (text: string) =>
    isQuoted
      ? text
      : text.replaceAll(/\\[\s\S]|['"]/g, (match) => (match.length > 1 ? match : `\\${match}`));
  const tokens = tokenize(value);
  return (
    lead +
    (tokens
      ? tokens
          .map((token) => (token.kind === "text" ? escapeQuotes(token.raw) : token.raw))
          .join("")
      : escapeXmlText(escapeQuotes(value)))
  );
}

/** A value of a bundle as a reader sees it. Tags stay as they are written. */
export function decodeAndroidText(value: string): string {
  const tokens = tokenize(value);
  if (!tokens) {
    return value;
  }
  let out = "";
  let isQuoted = false;
  // True at the start, so that leading spaces go.
  let afterSpace = true;
  let endsWithSpace = false;
  for (const token of tokens) {
    if (token.kind === "markup") {
      out += token.raw;
      continue;
    }
    for (const match of token.text.matchAll(/\\u([0-9a-fA-F]{4})|\\([\s\S])|([\s\S])/g)) {
      const [, unicode, escaped, char] = match;
      if (char !== undefined && !isQuoted && /[ \t\n\r\f\v]/.test(char)) {
        if (!afterSpace) {
          out += " ";
          endsWithSpace = true;
        }
        afterSpace = true;
        continue;
      }
      if (char === '"') {
        isQuoted = !isQuoted;
        afterSpace = false;
        continue;
      }
      if (unicode !== undefined) {
        out += String.fromCharCode(Number.parseInt(unicode, 16));
      } else if (escaped !== undefined) {
        out += escaped === "n" ? "\n" : escaped === "t" ? "\t" : escaped;
      } else {
        out += char;
      }
      afterSpace = false;
      endsWithSpace = false;
    }
  }
  return endsWithSpace && out.endsWith(" ") ? out.slice(0, -1) : out;
}

/** Whether a source file is an Android one, whose texts are saved as resource values. */
export function isAndroidResourceFile(sourcePath: string | null | undefined): boolean {
  return /(?:^|\/)res\/values(?:-[^/]+)?\/[^/]+\.xml$|(?:^|\/)strings\.xml$/i.test(
    (sourcePath ?? "").replaceAll("\\", "/"),
  );
}

/** The `<string name>` a key is written under in an Android bundle. */
export function androidResourceName(key: string): string {
  return key.replaceAll(/[./]/g, "_");
}

/**
 * The keys of a file that are plural forms: `items.one` and `items.other` together are the plural
 * `items`. An Android plural can have `other` alone; elsewhere that is a key that ends so.
 */
function pluralBases(keys: Iterable<string>, isAndroidSource: boolean): Set<string> {
  const categories = new Map<string, Set<string>>();
  for (const key of keys) {
    const match = PLURAL_FORM_KEY.exec(key);
    if (match) {
      const [, base = "", category = ""] = match;
      categories.set(base, (categories.get(base) ?? new Set()).add(category));
    }
  }
  return new Set(
    [...categories]
      .filter(([, forms]) => forms.has("other") && (isAndroidSource || forms.size > 1))
      .map(([base]) => base),
  );
}

export type AndroidEntry = { key: string; text: string };

export type AndroidFileSource = {
  sourcePath?: string | null;
  /** Every visible key of the file, also those this locale leaves out. */
  keys?: Iterable<string>;
};

/**
 * Writes `<string>` and `<plurals>`. An item of a `<string-array>` is a `<string>` named
 * `planets[0]`: an array with a hole would move the items after it.
 */
export function serializeAndroidStrings(
  entries: readonly AndroidEntry[],
  source: AndroidFileSource = {},
): string {
  const isAndroidSource = isAndroidResourceFile(source.sourcePath);
  const encode = isAndroidSource ? encodeRawAndroidText : encodePlainAndroidText;
  const bases = pluralBases(source.keys ?? entries.map((entry) => entry.key), isAndroidSource);

  const lines: string[] = [];
  const plurals = new Map<string, Map<string, string>>();
  for (const { key, text } of entries) {
    const [, base = "", category = ""] = PLURAL_FORM_KEY.exec(key) ?? [];
    if (!bases.has(base)) {
      lines.push(
        `    <string name="${escapeXmlAttribute(androidResourceName(key))}">${encode(text)}</string>`,
      );
      continue;
    }
    let forms = plurals.get(base);
    if (!forms) {
      forms = new Map();
      plurals.set(base, forms);
      // Holds the plural's place in the file until its forms are known.
      lines.push(`\0${base}`);
    }
    forms.set(category, encode(text));
  }

  const body = lines.flatMap((line) => {
    if (!line.startsWith("\0")) {
      return [line];
    }
    const base = line.slice(1);
    const forms = plurals.get(base);
    return [
      `    <plurals name="${escapeXmlAttribute(androidResourceName(base))}">`,
      ...PLURAL_CATEGORIES.flatMap((category) => {
        const text = forms?.get(category);
        return text === undefined ? [] : [`        <item quantity="${category}">${text}</item>`];
      }),
      `    </plurals>`,
    ];
  });
  const namespace = body.some((line) => line.includes("<xliff:"))
    ? ` xmlns:xliff="${XLIFF_NAMESPACE}"`
    : "";
  return [
    `<?xml version="1.0" encoding="utf-8"?>`,
    `<resources${namespace}>`,
    ...body,
    `</resources>`,
    "",
  ].join("\n");
}

/** Reads a bundle back: resource name to text, with a plural's forms as `items_one`. */
export function parseAndroidStrings(body: string): Map<string, string> {
  const entries = new Map<string, string>();
  const attribute = (value: string) => {
    const tokens = tokenize(value);
    return (
      tokens?.map((token) => (token.kind === "text" ? token.text : token.raw)).join("") ?? value
    );
  };
  for (const match of body.matchAll(
    /<string name="([^"]*)">([\s\S]*?)<\/string>|<plurals name="([^"]*)">([\s\S]*?)<\/plurals>/g,
  )) {
    const [, name, text = "", plural = "", items = ""] = match;
    if (name !== undefined) {
      entries.set(attribute(name), decodeAndroidText(text));
      continue;
    }
    for (const [, category = "", form = ""] of items.matchAll(
      /<item quantity="([a-z]+)">([\s\S]*?)<\/item>/g,
    )) {
      entries.set(`${attribute(plural)}_${category}`, decodeAndroidText(form));
    }
  }
  return entries;
}
