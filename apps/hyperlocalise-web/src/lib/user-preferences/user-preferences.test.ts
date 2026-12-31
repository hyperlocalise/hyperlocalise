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
import { firstDayOfWeek } from "@ui-sdk/react/date";
import { describe, expect, it } from "vite-plus/test";

import { USER_EDITOR_TEXT_SIZES } from "@/lib/database/schema/user-preferences";
import { CONTENT_EDITOR_TEXT_SIZES } from "@/packages/content-editor/choosing-row-size/text-size";

import {
  buildDefaultUserPreferences,
  defaultHourCycleForLocale,
  formattingLocaleForHourCycle,
  formattingLocaleForPreferences,
  parseUserPreferences,
  reportWeekStart,
} from "./user-preferences";

describe("user preferences", () => {
  it("parses a stored appearance bundle", () => {
    expect(
      parseUserPreferences({
        theme: "dark",
        locale: "fr-FR",
        timezone: "Europe/Paris",
        hourCycle: "h23",
        weekStart: "monday",
        editorDensity: "compact",
        editorOneLine: true,
        editorTextSize: 150,
        editorTipsSeen: ["tour", 3, "nudge:grid+qa"],
        tableRowSize: "comfortable",
        tableLayouts: { jobs: { order: ["due"] } },
      }),
    ).toEqual({
      theme: "dark",
      locale: "fr-FR",
      timezone: "Europe/Paris",
      hourCycle: "h23",
      weekStart: "monday",
      editorDensity: "compact",
      editorOneLine: true,
      editorTextSize: 150,
      editorTipsSeen: ["tour", "nudge:grid+qa"],
      tableRowSize: "comfortable",
      tableLayouts: { jobs: { order: ["due"] } },
    });
  });

  it("reads the text size as 100% when the bundle has none, or one that is not a step", () => {
    const bundle = { theme: "light", locale: "en", timezone: "UTC", hourCycle: "h12" };
    expect(parseUserPreferences(bundle)?.editorTextSize).toBe(100);
    for (const editorTextSize of [130, 0, "150", null]) {
      expect(parseUserPreferences({ ...bundle, editorTextSize })?.editorTextSize).toBe(100);
    }
  });

  it("leaves the first day of the week on automatic when the bundle has none, or not a day", () => {
    const bundle = { theme: "light", locale: "en", timezone: "UTC", hourCycle: "h12" };
    for (const weekStart of [undefined, "funday", 1]) {
      expect(parseUserPreferences({ ...bundle, weekStart })?.weekStart).toBe("auto");
    }
  });

  it("puts a chosen first day of the week in the formatting locale, for every calendar", () => {
    const locale = (weekStart: "auto" | "monday" | "saturday") =>
      formattingLocaleForPreferences("en", { hourCycle: "h12", weekStart });
    expect(firstDayOfWeek(locale("auto"))).toBe(0);
    expect(firstDayOfWeek(locale("monday"))).toBe(1);
    expect(firstDayOfWeek(locale("saturday"))).toBe(6);
    // The clock stays as chosen.
    expect(
      new Intl.DateTimeFormat(locale("monday"), { hour: "numeric" }).resolvedOptions().hourCycle,
    ).toBe("h12");
  });

  it("moves the weeks of Reports only for a chosen day", () => {
    expect(reportWeekStart("auto")).toBeUndefined();
    expect(reportWeekStart("sunday")).toBe("sunday");
  });

  it("offers the same text sizes in the editor as the account can save", () => {
    expect(CONTENT_EDITOR_TEXT_SIZES).toEqual(USER_EDITOR_TEXT_SIZES);
  });

  it("starts without editor tips seen when the bundle has none", () => {
    expect(
      parseUserPreferences({ theme: "light", locale: "en", timezone: "UTC", hourCycle: "h12" })
        ?.editorTipsSeen,
    ).toEqual([]);
    expect(buildDefaultUserPreferences("en").editorTipsSeen).toEqual([]);
  });

  it("keeps Comfortable rows for bundles saved before the editor settings", () => {
    expect(
      parseUserPreferences({
        theme: "light",
        locale: "en",
        timezone: "UTC",
        hourCycle: "h12",
      }),
    ).toMatchObject({ editorDensity: "comfortable", editorOneLine: false });
    expect(
      parseUserPreferences({
        theme: "light",
        locale: "en",
        timezone: "UTC",
        hourCycle: "h12",
        editorDensity: "dense",
        editorOneLine: "yes",
      }),
    ).toMatchObject({ editorDensity: "comfortable", editorOneLine: false });
  });

  it("rejects incomplete or invalid bundles", () => {
    expect(parseUserPreferences(null)).toBeNull();
    expect(
      parseUserPreferences({
        theme: "sepia",
        locale: "en",
        timezone: "UTC",
        hourCycle: "h12",
      }),
    ).toBeNull();
    expect(
      parseUserPreferences({
        theme: "light",
        locale: "sv-SE",
        timezone: "UTC",
        hourCycle: "h23",
      }),
    ).toBeNull();
  });

  it("defaults new rows to light theme and the current locale", () => {
    const preferences = buildDefaultUserPreferences("ja-JP");
    expect(preferences.theme).toBe("light");
    expect(preferences.locale).toBe("ja-JP");
    expect(preferences.timezone.length).toBeGreaterThan(0);
    expect(["h12", "h23"]).toContain(preferences.hourCycle);
  });

  it("starts new accounts on Compact rows without clipping", () => {
    const preferences = buildDefaultUserPreferences("en");
    expect(preferences.editorDensity).toBe("compact");
    expect(preferences.editorOneLine).toBe(false);
  });

  it("maps English to a 12-hour cycle and a Unicode formatting locale", () => {
    expect(defaultHourCycleForLocale("en")).toBe("h12");
    expect(formattingLocaleForHourCycle("fr-FR", "h23")).toBe("fr-FR-u-hc-h23");
  });
});
