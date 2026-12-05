import { FIGMA_SEGMENT_KEY_PREFIX } from "./segment-file";
import type { KeyCase } from "./upload-options";

/** The server accepts keys up to 256 characters; leave room for a `_99` suffix. */
const MAX_KEY_LENGTH = 240;

export type KeyPatternParts = {
  page?: string;
  frame?: string | null;
  element?: string;
  collection?: string;
  group?: string;
  variable?: string;
};

const PLACEHOLDER = /\[%(page|frame|element|collection|group|variable)\]/g;

function words(value: string): string[] {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function caseName(value: string, keyCase: KeyCase): string {
  const parts = words(value);
  if (keyCase === "snake") {
    return parts.join("_");
  }
  return parts
    .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join("");
}

/**
 * Builds the readable part of a key from a pattern such as `[%page].[%frame].[%element]`.
 * Dots in the pattern separate key segments; empty segments (no frame) are dropped.
 */
export function buildPatternKeyName(
  pattern: string,
  parts: KeyPatternParts,
  keyCase: KeyCase,
): string {
  const segments = pattern
    .split(".")
    .map((segment) =>
      segment
        .replace(PLACEHOLDER, (_match, name: keyof KeyPatternParts) => ` ${parts[name] ?? ""} `)
        .trim(),
    );
  return segments
    .map((segment) => caseName(segment, keyCase))
    .filter(Boolean)
    .join(".");
}

/** A stamp key from a pattern, unique against `used`; null when the names give no key. */
export function mintPatternKey(
  pattern: string,
  parts: KeyPatternParts,
  keyCase: KeyCase,
  used: Set<string>,
): string | null {
  const name = buildPatternKeyName(pattern, parts, keyCase).slice(0, MAX_KEY_LENGTH);
  if (!name) {
    return null;
  }
  const base = `${FIGMA_SEGMENT_KEY_PREFIX}${name.replace(/\.+$/, "")}`;
  let key = base;
  for (let suffix = 2; used.has(key); suffix += 1) {
    key = `${base}${keyCase === "snake" ? "_" : ""}${suffix}`;
  }
  used.add(key);
  return key;
}
