/**
 * Dev-mode key tagging. It appends each message's key to the rendered text as invisible
 * characters, so the screenshot helpers can find where every key renders without a
 * `data-i18n-key` attribute and without OCR. Enable it in test builds only.
 */

/** Starts a tag. U+2063 INVISIBLE SEPARATOR renders with no width. */
export const TAG_START = "⁣";
/** Ends a tag. U+2064 INVISIBLE PLUS renders with no width. */
export const TAG_END = "⁤";
const ZERO = "​";
const ONE = "‌";

/** Encodes a key, and optionally its source file, as invisible characters. */
export function encodeKeyTag(key: string, filePath?: string): string {
  const payload = filePath ? `${filePath}\n${key}` : key;
  let bits = "";
  for (const byte of new TextEncoder().encode(payload)) {
    for (let i = 7; i >= 0; i--) {
      bits += (byte >> i) & 1 ? ONE : ZERO;
    }
  }
  return TAG_START + bits + TAG_END;
}

/** Decodes the characters between TAG_START and TAG_END. Returns undefined when malformed. */
export function decodeKeyTag(body: string): { key: string; filePath?: string } | undefined {
  if (body.length === 0 || body.length % 8 !== 0) {
    return undefined;
  }
  const bytes = new Uint8Array(body.length / 8);
  for (let i = 0; i < body.length; i++) {
    const char = body[i];
    if (char !== ZERO && char !== ONE) {
      return undefined;
    }
    const index = Math.floor(i / 8);
    bytes[index] = ((bytes[index] ?? 0) << 1) | (char === ONE ? 1 : 0);
  }
  const payload = new TextDecoder().decode(bytes);
  const split = payload.indexOf("\n");
  if (split === -1) {
    return { key: payload };
  }
  return { filePath: payload.slice(0, split), key: payload.slice(split + 1) };
}

/** Appends a key tag to a rendered string. */
export function tagText(text: string, key: string, filePath?: string): string {
  return text + encodeKeyTag(key, filePath);
}

/** Removes every key tag from a string, for code that compares rendered text. */
export function stripKeyTags(text: string): string {
  return text.replace(/⁣[​‌]*⁤/g, "");
}

export interface TagMessagesOptions {
  /** The source file the keys come from, when the key exists in more than one file. */
  filePath?: string;
}

/**
 * Tags every message in a flat or nested catalog, for react-intl, next-intl, vue-i18n and
 * similar libraries. The tag goes after the message, outside any ICU argument, so plurals
 * and selects keep working. Nested objects produce dotted keys.
 *
 * ```ts
 * const messages = process.env.HYPERLOCALISE_TAG_KEYS ? tagMessages(en) : en;
 * <IntlProvider locale="en" messages={messages}>
 * ```
 */
export function tagMessages<T extends Record<string, unknown>>(
  messages: T,
  options: TagMessagesOptions = {},
  prefix = "",
): T {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(messages)) {
    const key = prefix ? `${prefix}.${name}` : name;
    if (typeof value === "string") {
      out[name] = tagText(value, key, options.filePath);
    } else if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      out[name] = tagMessages(value as Record<string, unknown>, options, key);
    } else {
      out[name] = value;
    }
  }
  return out as T;
}

/** The i18next post-processor shape, so this file needs no i18next import. */
export interface KeyTagPostProcessor {
  type: "postProcessor";
  name: string;
  process(value: string, key: string | string[], options: unknown, translator: unknown): string;
}

/** The post-processor name to list in i18next's `postProcess` option. */
export const I18NEXT_POST_PROCESSOR_NAME = "hyperlocaliseKeys";

/**
 * An i18next post-processor that tags every translation with its key.
 *
 * ```ts
 * i18next.use(i18nextKeyTagger()).init({ postProcess: [I18NEXT_POST_PROCESSOR_NAME], ... });
 * ```
 *
 * With namespaces, `includeNamespace` writes keys as `ns:key`; leave it off when your
 * Hyperlocalise keys do not carry the namespace.
 */
export function i18nextKeyTagger(
  options: TagMessagesOptions & { includeNamespace?: boolean } = {},
): KeyTagPostProcessor {
  return {
    type: "postProcessor",
    name: I18NEXT_POST_PROCESSOR_NAME,
    process(value, key, translateOptions) {
      const resolved = Array.isArray(key) ? key[0] : key;
      if (typeof value !== "string" || !resolved) {
        return value;
      }
      let fullKey = resolved;
      const ns = (translateOptions as { ns?: string | string[] } | undefined)?.ns;
      const namespace = Array.isArray(ns) ? ns[0] : ns;
      if (options.includeNamespace && namespace && !resolved.includes(":")) {
        fullKey = `${namespace}:${resolved}`;
      }
      if (!options.includeNamespace) {
        const colon = fullKey.indexOf(":");
        if (colon !== -1) {
          fullKey = fullKey.slice(colon + 1);
        }
      }
      return tagText(value, fullKey, options.filePath);
    },
  };
}
