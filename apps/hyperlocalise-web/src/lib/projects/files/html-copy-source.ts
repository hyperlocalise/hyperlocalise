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

import { extractCustomPlaceholderSpans } from "@/lib/i18n/placeholder-patterns";

// Shared by the HTML extractor and the file translation workflow. Keep this
// module free of `node:crypto` so the workflow bundle can import it statically.

// oxlint-disable-next-line no-control-regex
const HTML_INLINE_PLACEHOLDER = /\x1eHLHTPH_[0-9A-F]{12}_\d+\x1f/g;

const HTML_NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  iexcl: "¡",
  cent: "¢",
  pound: "£",
  curren: "¤",
  yen: "¥",
  brvbar: "¦",
  sect: "§",
  uml: "¨",
  copy: "©",
  ordf: "ª",
  laquo: "«",
  not: "¬",
  shy: "\u00ad",
  reg: "®",
  macr: "¯",
  deg: "°",
  plusmn: "±",
  sup2: "²",
  sup3: "³",
  acute: "´",
  micro: "µ",
  para: "¶",
  middot: "·",
  cedil: "¸",
  sup1: "¹",
  ordm: "º",
  raquo: "»",
  frac14: "¼",
  frac12: "½",
  frac34: "¾",
  iquest: "¿",
  Agrave: "À",
  Aacute: "Á",
  Acirc: "Â",
  Atilde: "Ã",
  Auml: "Ä",
  Aring: "Å",
  AElig: "Æ",
  Ccedil: "Ç",
  Egrave: "È",
  Eacute: "É",
  Ecirc: "Ê",
  Euml: "Ë",
  Igrave: "Ì",
  Iacute: "Í",
  Icirc: "Î",
  Iuml: "Ï",
  ETH: "Ð",
  Ntilde: "Ñ",
  Ograve: "Ò",
  Oacute: "Ó",
  Ocirc: "Ô",
  Otilde: "Õ",
  Ouml: "Ö",
  times: "×",
  Oslash: "Ø",
  Ugrave: "Ù",
  Uacute: "Ú",
  Ucirc: "Û",
  Uuml: "Ü",
  Yacute: "Ý",
  THORN: "Þ",
  szlig: "ß",
  agrave: "à",
  aacute: "á",
  acirc: "â",
  atilde: "ã",
  auml: "ä",
  aring: "å",
  aelig: "æ",
  ccedil: "ç",
  egrave: "è",
  eacute: "é",
  ecirc: "ê",
  euml: "ë",
  igrave: "ì",
  iacute: "í",
  icirc: "î",
  iuml: "ï",
  eth: "ð",
  ntilde: "ñ",
  ograve: "ò",
  oacute: "ó",
  ocirc: "ô",
  otilde: "õ",
  ouml: "ö",
  divide: "÷",
  oslash: "ø",
  ugrave: "ù",
  uacute: "ú",
  ucirc: "û",
  uuml: "ü",
  yacute: "ý",
  thorn: "þ",
  yuml: "ÿ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  euro: "€",
  trade: "™",
};

export function unescapeHtml(value: string): string {
  return value.replace(
    /&(#x[0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]+);/g,
    (matched, entity: string) => {
      if (entity.startsWith("#")) {
        const code =
          entity[1] === "x" || entity[1] === "X"
            ? Number.parseInt(entity.slice(2), 16)
            : Number.parseInt(entity.slice(1), 10);
        if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) {
          return matched;
        }
        return String.fromCodePoint(code);
      }
      return HTML_NAMED_ENTITIES[entity] ?? matched;
    },
  );
}

/**
 * A token that a sending tool fills in: `${name}`, `<%link%>`, `{{user.name}}`, `{name}`,
 * `%{name}`, `%name%`, `%%name%%` or `*|NAME|*`. It holds a name only: `{{name | default:
 * "friend"}}` and a plural have words to translate. Matches `htmlTemplateTokenPattern` in the Go
 * parser.
 */
const HTML_TEMPLATE_TOKEN =
  /\$\{[A-Za-z_][\w.-]*\}|<%[=-]?[ \t]*[A-Za-z_][\w.-]*[ \t]*%>|\{\{\{?[ \t]*[A-Za-z_][\w.-]*[ \t]*\}?\}\}|%?\{[A-Za-z_][\w.-]*\}|%%[A-Za-z_][\w.-]*%%|%[A-Za-z_][\w.-]*%|\*\|[A-Za-z_][\w.:-]*\|\*/g;

function withoutCustomPlaceholders(
  text: string,
  patterns: readonly string[] | null | undefined,
): string {
  let rest = "";
  let position = 0;
  for (const span of extractCustomPlaceholderSpans(text, patterns)) {
    rest += text.slice(position, span.start);
    position = span.end;
  }
  return rest + text.slice(position);
}

/**
 * Reports whether an extracted HTML string has nothing to translate: no
 * letters once inline-tag placeholders are removed, entities decoded, and
 * tokens such as `${name}` or the file's custom placeholders taken out.
 * Numbers, symbols and punctuation (`2026`, `©`, `—`, `+12.5%`) qualify.
 * The correct translation is the source itself, so it never needs the model.
 */
export function isHtmlCopySourceText(
  text: string,
  placeholderPatterns?: readonly string[] | null,
): boolean {
  const plain = text.replace(HTML_INLINE_PLACEHOLDER, "");
  if (unescapeHtml(plain).trim() === "") {
    return false;
  }
  const words = unescapeHtml(withoutCustomPlaceholders(plain, placeholderPatterns)).replace(
    HTML_TEMPLATE_TOKEN,
    "",
  );
  return !/\p{L}/u.test(words);
}

/** Source-copy prefills for every key whose text has nothing to translate. */
export function htmlCopySourcePrefills(
  sourceEntries: Record<string, string>,
  placeholderPatterns?: readonly string[] | null,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, text] of Object.entries(sourceEntries)) {
    if (isHtmlCopySourceText(text, placeholderPatterns)) {
      out[key] = text;
    }
  }
  return out;
}
