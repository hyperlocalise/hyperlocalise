import type { OtaManifest } from "./manifest";

interface LocaleParts {
  tag: string;
  language: string;
  /** Four letters, or empty when the tag does not say. Chinese always has one. */
  script: string;
  region: string;
}

const TRADITIONAL_CHINESE_REGIONS = new Set(["tw", "hk", "mo"]);

function parse(locale: string): LocaleParts {
  const tag = locale.replaceAll("_", "-").toLowerCase();
  const [first = "", ...rest] = tag.split("-");
  // Norwegian Bokmål is written as both `nb` and `no`.
  const language = first === "nb" ? "no" : first;
  const region = rest.find((part) => /^(?:[a-z]{2}|\d{3})$/.test(part)) ?? "";
  let script = rest.find((part) => /^[a-z]{4}$/.test(part)) ?? "";
  if (!script && language === "zh") {
    script = TRADITIONAL_CHINESE_REGIONS.has(region) ? "hant" : "hans";
  }
  return { tag, language, script, region };
}

/**
 * Finds the distribution locale to use for an app locale:
 * the manifest's `language_mapping`, then an exact match ignoring case and
 * `_`/`-`, then the same language (`fr` → `fr-FR`, `fr-CA` → `fr-FR`), in the
 * same script when there is one (`zh-Hant-HK` → `zh-TW`, not `zh-CN`).
 *
 * The iOS and Android SDKs follow the same rules: see `test-vectors/locale.json`.
 */
export function resolveLocale(
  manifest: Pick<OtaManifest, "languages" | "language_mapping">,
  requested: string,
): string | undefined {
  const languages = manifest.languages;
  const mapped = manifest.language_mapping[requested];
  if (mapped && languages.includes(mapped)) {
    return mapped;
  }

  const wanted = parse(requested);
  const candidates = languages.map((locale) => ({ locale, ...parse(locale) }));
  const exact = candidates.find((candidate) => candidate.tag === wanted.tag);
  if (exact) {
    return exact.locale;
  }

  const sameLanguage = candidates.filter((candidate) => candidate.language === wanted.language);
  const sameScript = sameLanguage.filter((candidate) => candidate.script === wanted.script);
  const closest = sameScript.length > 0 ? sameScript : sameLanguage;
  // Prefer the same region, then the bare language or its "default" region (fr → fr-FR, de → de-DE).
  return (
    closest.find((candidate) => wanted.region !== "" && candidate.region === wanted.region) ??
    closest.find((candidate) => !candidate.tag.includes("-")) ??
    closest.find((candidate) => candidate.region === candidate.language) ??
    closest[0]
  )?.locale;
}
