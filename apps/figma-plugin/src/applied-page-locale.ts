import type { AppliedPageLocale } from "./plugin-messages";

/**
 * On the page itself, not in one person's settings: anyone who opens the file must know that the
 * canvas shows a translation, or Upload would store that translation as the source text.
 */
export const APPLIED_PAGE_LOCALE_KEY = "hyperlocalise:applied-locale:v1";

export function serializeAppliedPageLocale(applied: AppliedPageLocale): string {
  return JSON.stringify({ projectId: applied.projectId, locale: applied.locale });
}

export function parseAppliedPageLocale(raw: string): AppliedPageLocale | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<AppliedPageLocale> | null;
    return typeof parsed?.projectId === "string" && typeof parsed.locale === "string"
      ? { projectId: parsed.projectId, locale: parsed.locale }
      : null;
  } catch {
    return null;
  }
}

/** What each page shows. The page's own note wins over this person's settings. */
export function shownLocaleByPage(
  pages: ReadonlyArray<{ pageId: string; appliedLocale?: AppliedPageLocale | null }>,
  appliedLocaleByPage: Record<string, string>,
  projectId: string,
): Record<string, string> {
  const shown = { ...appliedLocaleByPage };
  for (const { pageId, appliedLocale } of pages) {
    if (appliedLocale && appliedLocale.projectId === projectId) {
      shown[pageId] = appliedLocale.locale;
    }
  }
  return shown;
}
