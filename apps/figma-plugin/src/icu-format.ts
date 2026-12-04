/**
 * A small ICU MessageFormat renderer for previews on the canvas: simple arguments, `number`,
 * `plural` (with `=n`, `offset:` and `#`), `selectordinal` and `select`. Dates, times and
 * skeletons render the raw value. Anything it cannot parse is returned unchanged.
 */

type MessagePart =
  | { kind: "text"; value: string }
  | { kind: "pound" }
  | { kind: "argument"; name: string; format: string | null }
  | {
      kind: "choice";
      name: string;
      type: "plural" | "selectordinal" | "select";
      offset: number;
      options: Map<string, MessagePart[]>;
    };

export type SampleValues = Record<string, string>;

/** `{name}` or `{n, plural, …}`; mustache `{{name}}` is not ICU. */
const ARGUMENT_HINT = /(?<!\{)\{\s*[\p{L}_][\p{L}\p{N}_]*\s*(?:,|\}(?!\}))/u;

export function looksLikeIcuMessage(text: string): boolean {
  return ARGUMENT_HINT.test(text);
}

class ParseError extends Error {}

class Parser {
  private index = 0;

  constructor(private readonly source: string) {}

  parse(): MessagePart[] {
    const parts = this.parseMessage(false);
    if (this.index < this.source.length) {
      throw new ParseError("unexpected }");
    }
    return parts;
  }

  private parseMessage(inPlural: boolean): MessagePart[] {
    const parts: MessagePart[] = [];
    let text = "";
    const flush = () => {
      if (text) {
        parts.push({ kind: "text", value: text });
        text = "";
      }
    };
    while (this.index < this.source.length) {
      const char = this.source[this.index]!;
      if (char === "}") {
        break;
      }
      if (char === "{") {
        flush();
        parts.push(this.parseArgument());
        continue;
      }
      if (char === "#" && inPlural) {
        flush();
        parts.push({ kind: "pound" });
        this.index += 1;
        continue;
      }
      if (char === "'") {
        text += this.parseQuoted(inPlural);
        continue;
      }
      text += char;
      this.index += 1;
    }
    flush();
    return parts;
  }

  /** `''` is a literal apostrophe; `'{…}'` quotes syntax characters. */
  private parseQuoted(inPlural: boolean): string {
    const next = this.source[this.index + 1];
    if (next === "'") {
      this.index += 2;
      return "'";
    }
    if (next === "{" || next === "}" || (inPlural && next === "#")) {
      const end = this.source.indexOf("'", this.index + 1);
      const close = end === -1 ? this.source.length : end;
      const quoted = this.source.slice(this.index + 1, close);
      this.index = end === -1 ? this.source.length : end + 1;
      return quoted;
    }
    this.index += 1;
    return "'";
  }

  private skipSpace() {
    while (/\s/.test(this.source[this.index] ?? "")) {
      this.index += 1;
    }
  }

  private readWord(): string {
    this.skipSpace();
    const start = this.index;
    while (this.index < this.source.length && !/[\s,{}]/.test(this.source[this.index]!)) {
      this.index += 1;
    }
    return this.source.slice(start, this.index);
  }

  private expect(char: string) {
    this.skipSpace();
    if (this.source[this.index] !== char) {
      throw new ParseError(`expected ${char}`);
    }
    this.index += 1;
  }

  private parseArgument(): MessagePart {
    this.expect("{");
    const name = this.readWord();
    if (!name) {
      throw new ParseError("empty argument");
    }
    this.skipSpace();
    if (this.source[this.index] === "}") {
      this.index += 1;
      return { kind: "argument", name, format: null };
    }
    this.expect(",");
    const type = this.readWord();
    this.skipSpace();
    if (type === "plural" || type === "selectordinal" || type === "select") {
      this.expect(",");
      return this.parseChoice(name, type);
    }
    // `{n, number}` or `{n, number, ::currency/EUR}`: keep the raw value, skip the style.
    let depth = 0;
    while (this.index < this.source.length) {
      const char = this.source[this.index]!;
      if (char === "{") {
        depth += 1;
      } else if (char === "}") {
        if (depth === 0) {
          break;
        }
        depth -= 1;
      }
      this.index += 1;
    }
    this.expect("}");
    return { kind: "argument", name, format: type || null };
  }

  private parseChoice(name: string, type: "plural" | "selectordinal" | "select"): MessagePart {
    const options = new Map<string, MessagePart[]>();
    let offset = 0;
    for (;;) {
      this.skipSpace();
      if (this.source[this.index] === "}") {
        this.index += 1;
        break;
      }
      const selector = this.readWord();
      if (!selector) {
        throw new ParseError("missing selector");
      }
      if (selector.startsWith("offset:")) {
        offset = Number.parseInt(selector.slice("offset:".length), 10) || 0;
        continue;
      }
      this.expect("{");
      const message = this.parseMessage(type !== "select");
      this.expect("}");
      options.set(selector, message);
    }
    if (!options.has("other")) {
      throw new ParseError("missing other");
    }
    return { kind: "choice", name, type, offset, options };
  }
}

function pluralRules(locale: string, type: "cardinal" | "ordinal") {
  try {
    return new Intl.PluralRules(locale, { type });
  } catch {
    return new Intl.PluralRules("en", { type });
  }
}

function formatNumber(value: number, locale: string) {
  try {
    return new Intl.NumberFormat(locale).format(value);
  } catch {
    return String(value);
  }
}

function render(
  parts: MessagePart[],
  values: SampleValues,
  locale: string,
  pound: number | null,
): string {
  let out = "";
  for (const part of parts) {
    if (part.kind === "text") {
      out += part.value;
      continue;
    }
    if (part.kind === "pound") {
      out += pound == null ? "#" : formatNumber(pound, locale);
      continue;
    }
    const raw = values[part.name];
    if (part.kind === "argument") {
      if (raw == null) {
        out += `{${part.name}}`;
        continue;
      }
      const numeric = Number(raw);
      out +=
        part.format === "number" && Number.isFinite(numeric) ? formatNumber(numeric, locale) : raw;
      continue;
    }
    if (part.type === "select") {
      const branch = part.options.get(raw ?? "") ?? part.options.get("other")!;
      out += render(branch, values, locale, pound);
      continue;
    }
    const value = Number(raw ?? "");
    const number = Number.isFinite(value) && raw != null ? value : 1;
    const exact = part.options.get(`=${number}`);
    if (exact) {
      out += render(exact, values, locale, number - part.offset);
      continue;
    }
    const category = pluralRules(
      locale,
      part.type === "selectordinal" ? "ordinal" : "cardinal",
    ).select(number - part.offset);
    const branch = part.options.get(category) ?? part.options.get("other")!;
    out += render(branch, values, locale, number - part.offset);
  }
  return out;
}

/** Renders `text` with sample values; plurals without a value use 1. Unparseable text is kept. */
export function formatIcuMessage(text: string, locale: string, values: SampleValues): string {
  if (!looksLikeIcuMessage(text)) {
    return text;
  }
  try {
    return render(new Parser(text).parse(), values, locale, null);
  } catch {
    return text;
  }
}

/** True when `text` is an ICU message this renderer understands. */
export function isValidIcuMessage(text: string): boolean {
  try {
    new Parser(text).parse();
    return true;
  } catch {
    return false;
  }
}

/** `count=3, name=Alex` → `{ count: "3", name: "Alex" }`. */
export function parseSampleValues(text: string): SampleValues {
  const values: SampleValues = {};
  for (const entry of text.split(/[,\n]/)) {
    const [rawName, ...rest] = entry.split("=");
    const name = rawName?.trim();
    if (!name || rest.length === 0 || !/^[\p{L}_][\p{L}\p{N}_]*$/u.test(name)) {
      continue;
    }
    values[name] = rest.join("=").trim();
  }
  return values;
}

export function serializeSampleValues(values: SampleValues): string {
  return Object.entries(values)
    .map(([name, value]) => `${name}=${value}`)
    .join(", ");
}
