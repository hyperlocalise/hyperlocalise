import type { FigmaSessionProject } from "./hyperlocalise-client";
import { PSEUDO_LOCALE, PSEUDO_LOCALE_LABEL } from "./pseudo-localize";

export function localeLabel(locale: string) {
  const tag = locale.trim();
  if (!tag) {
    return tag;
  }
  if (tag === PSEUDO_LOCALE) {
    return PSEUDO_LOCALE_LABEL;
  }

  try {
    const language =
      new Intl.DisplayNames(["en"], { type: "language" }).of(new Intl.Locale(tag).language) ?? tag;
    return `${language} (${tag})`;
  } catch {
    return tag;
  }
}

/** Source locale first, then project targets (deduped). Matches Canva `localeOptions`. */
export function translateToOptionsForProject(project: FigmaSessionProject | null | undefined) {
  if (!project) {
    return [];
  }

  const seen = new Set<string>();
  return [project.sourceLocale, ...project.targetLocales]
    .map((locale) => locale.trim())
    .filter((locale) => {
      if (!locale || seen.has(locale)) {
        return false;
      }
      seen.add(locale);
      return true;
    })
    .map((locale) => ({
      value: locale,
      label: localeLabel(locale),
    }));
}

export function defaultSelectedLocale(
  project: FigmaSessionProject | null | undefined,
  current: string,
) {
  if (!project) {
    return "";
  }

  const locales = [project.sourceLocale, ...project.targetLocales]
    .map((locale) => locale.trim())
    .filter(Boolean);
  if (current && locales.includes(current)) {
    return current;
  }
  return locales[0] ?? "";
}
