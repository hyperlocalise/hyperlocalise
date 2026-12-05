/**
 * Plural forms set on a text layer. The layer uploads as one ICU plural string, such as
 * `{count, plural, one {# item} other {# items}}`, so translators give every form their
 * language needs.
 */
export const FIGMA_PLURAL_NAMESPACE = "hyperlocalise:plural:v1";

export type PluralForms = {
  /** Argument name, such as `count`. */
  variable: string;
  /** Optional text for exactly zero. */
  zero?: string;
  one: string;
  other: string;
};

const VARIABLE_NAME = /^[\p{L}_][\p{L}\p{N}_]*$/u;

export function isValidPluralVariable(name: string): boolean {
  return VARIABLE_NAME.test(name.trim());
}

export function parsePluralForms(raw: string): PluralForms | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<PluralForms>;
    if (
      typeof parsed.variable !== "string" ||
      !isValidPluralVariable(parsed.variable) ||
      typeof parsed.one !== "string" ||
      typeof parsed.other !== "string" ||
      !parsed.other.trim()
    ) {
      return null;
    }
    return {
      variable: parsed.variable.trim(),
      ...(typeof parsed.zero === "string" && parsed.zero.trim() ? { zero: parsed.zero } : {}),
      one: parsed.one,
      other: parsed.other,
    };
  } catch {
    return null;
  }
}

export function serializePluralForms(forms: PluralForms): string {
  return JSON.stringify(forms);
}

/** Quotes ICU syntax characters; `#` stays live so it shows the number. */
function escapeForm(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/'/g, "''")
    .replace(/[{}]/g, (char) => `'${char}'`);
}

export function buildPluralMessage(forms: PluralForms): string {
  const branches = [
    forms.zero?.trim() ? `=0 {${escapeForm(forms.zero)}}` : null,
    forms.one.trim() ? `one {${escapeForm(forms.one)}}` : null,
    `other {${escapeForm(forms.other)}}`,
  ].filter(Boolean);
  return `{${forms.variable.trim()}, plural, ${branches.join(" ")}}`;
}
