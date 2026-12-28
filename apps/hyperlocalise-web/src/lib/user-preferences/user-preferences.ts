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
import type { AppLocale } from "@/lib/app-i18n/locales";
import { isSupportedAppLocale, normalizeAppLocale } from "@/lib/app-i18n/locales";
import {
  DEFAULT_USER_EDITOR_DENSITY,
  DEFAULT_USER_EDITOR_TEXT_SIZE,
  DEFAULT_USER_WEEK_START,
  USER_APPEARANCE_THEMES,
  USER_EDITOR_DENSITIES,
  USER_EDITOR_TEXT_SIZES,
  USER_HOUR_CYCLES,
  USER_WEEK_STARTS,
  type UserAppearanceTheme,
  type UserEditorDensity,
  type UserEditorTextSize,
  type UserHourCycle,
  type UserWeekStart,
} from "@/lib/database/schema/user-preferences";
import type { WeekDay } from "@/lib/primitives/week-start/week-start";

export type UserPreferences = {
  theme: UserAppearanceTheme;
  locale: AppLocale;
  timezone: string;
  hourCycle: UserHourCycle;
  /** The first day of the week in calendars and Reports. */
  weekStart: UserWeekStart;
  /** Row size of the content editor grid and tool lists. */
  editorDensity: UserEditorDensity;
  /** Clip editor rows to one line, except the active row. */
  editorOneLine: boolean;
  /** Size of sources and translations in the content editor, in percent. */
  editorTextSize: UserEditorTextSize;
  /**
   * What the person has already been shown, so it doesn't repeat in another browser: content editor
   * tips and tours, and product news (`packages/workspace/announcing-updates`).
   * The server merges what's sent with what it has; it never forgets a tip.
   */
  editorTipsSeen: readonly string[];
  /** Row height of every list. Missing until the person picks one. */
  tableRowSize?: UserEditorDensity;
  /**
   * How the person set up the columns of lists, by list id, as `components/ui/use-table-layout`
   * wrote them. The server keeps the lists that a change doesn't name.
   */
  tableLayouts?: Readonly<Record<string, unknown>>;
};

/**
 * Density for a saved bundle that has no density yet. Only bundles saved
 * before the setting existed lack one, and those accounts keep Comfortable.
 */
const LEGACY_USER_EDITOR_DENSITY: UserEditorDensity = "comfortable";

export const USER_PREFERENCES_QUERY_KEY = ["user-preferences"] as const;

export function isUserAppearanceTheme(value: unknown): value is UserAppearanceTheme {
  return typeof value === "string" && USER_APPEARANCE_THEMES.includes(value as UserAppearanceTheme);
}

export function isUserEditorDensity(value: unknown): value is UserEditorDensity {
  return typeof value === "string" && USER_EDITOR_DENSITIES.includes(value as UserEditorDensity);
}

export function isUserEditorTextSize(value: unknown): value is UserEditorTextSize {
  return typeof value === "number" && USER_EDITOR_TEXT_SIZES.includes(value as UserEditorTextSize);
}

export function isUserHourCycle(value: unknown): value is UserHourCycle {
  return typeof value === "string" && USER_HOUR_CYCLES.includes(value as UserHourCycle);
}

export function isUserWeekStart(value: unknown): value is UserWeekStart {
  return typeof value === "string" && USER_WEEK_STARTS.includes(value as UserWeekStart);
}

export function defaultHourCycleForLocale(locale: string): UserHourCycle {
  try {
    const cycle = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions().hourCycle;
    return cycle === "h11" || cycle === "h12" ? "h12" : "h23";
  } catch {
    return "h12";
  }
}

export function detectBrowserTimezone(): string {
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone?.trim();
    return timezone || "UTC";
  } catch {
    return "UTC";
  }
}

export function buildDefaultUserPreferences(locale: AppLocale): UserPreferences {
  return {
    theme: "light",
    locale,
    timezone: detectBrowserTimezone(),
    hourCycle: defaultHourCycleForLocale(locale),
    weekStart: DEFAULT_USER_WEEK_START,
    editorDensity: DEFAULT_USER_EDITOR_DENSITY,
    editorOneLine: false,
    editorTextSize: DEFAULT_USER_EDITOR_TEXT_SIZE,
    editorTipsSeen: [],
  };
}

export function formattingLocaleForHourCycle(locale: AppLocale, hourCycle: UserHourCycle): string {
  return `${locale}-u-hc-${hourCycle}`;
}

/**
 * The locale dates and times are formatted with. It carries the clock and a chosen first day of
 * the week, which every calendar reads from it.
 */
export function formattingLocaleForPreferences(
  locale: AppLocale,
  { hourCycle, weekStart }: Pick<UserPreferences, "hourCycle" | "weekStart">,
): string {
  const formattingLocale = formattingLocaleForHourCycle(locale, hourCycle);
  // Unicode names the days by their first three letters.
  return weekStart === "auto"
    ? formattingLocale
    : `${formattingLocale}-fw-${weekStart.slice(0, 3)}`;
}

/**
 * The day the weeks of Reports start on, or undefined for Reports' own Monday. Only a chosen day
 * counts: with the language's own, figures would change with the language of the app.
 */
export function reportWeekStart(weekStart: UserWeekStart): WeekDay | undefined {
  return weekStart === "auto" ? undefined : weekStart;
}

export function parseUserPreferences(value: unknown): UserPreferences | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const record = value as Record<string, unknown>;
  if (!isUserAppearanceTheme(record.theme) || !isUserHourCycle(record.hourCycle)) {
    return null;
  }
  if (typeof record.locale !== "string" || !isSupportedAppLocale(record.locale)) {
    return null;
  }
  if (typeof record.timezone !== "string" || record.timezone.trim() === "") {
    return null;
  }

  const locale = normalizeAppLocale(record.locale);
  if (!locale) {
    return null;
  }

  return {
    theme: record.theme,
    locale,
    timezone: record.timezone.trim(),
    hourCycle: record.hourCycle,
    weekStart: isUserWeekStart(record.weekStart) ? record.weekStart : DEFAULT_USER_WEEK_START,
    editorDensity: isUserEditorDensity(record.editorDensity)
      ? record.editorDensity
      : LEGACY_USER_EDITOR_DENSITY,
    editorOneLine: record.editorOneLine === true,
    editorTextSize: isUserEditorTextSize(record.editorTextSize)
      ? record.editorTextSize
      : DEFAULT_USER_EDITOR_TEXT_SIZE,
    editorTipsSeen: Array.isArray(record.editorTipsSeen)
      ? record.editorTipsSeen.filter((tip): tip is string => typeof tip === "string")
      : [],
    ...(isUserEditorDensity(record.tableRowSize) ? { tableRowSize: record.tableRowSize } : null),
    ...(record.tableLayouts && typeof record.tableLayouts === "object"
      ? { tableLayouts: record.tableLayouts as Record<string, unknown> }
      : null),
  };
}
