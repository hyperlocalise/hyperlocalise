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
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { preferencesFormMessages as messages } from "@/packages/workspace/setting-preferences/app-preferences-form.messages";
import { formatAutomationTimeZoneLabel } from "@/lib/agents/automation-time-zones";
import { DEFAULT_APP_LOCALE, type AppLocale } from "@/lib/app-i18n/locales";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { openPage, waitForSettledPage } from "../fixtures/browser";
import { chooseOption } from "./job-template-fixture";
import { uiText } from "./ui-text";

const UI_TIMEOUT_MS = 30_000;

/** The appearance settings a person has saved. */
export type SavedPreferences = {
  theme: string;
  locale: string;
  timezone: string;
  hourCycle: string;
  weekStart: string;
  editorDensity: string;
  editorOneLine: boolean;
  editorTextSize: number;
};

type SelectSetting =
  | "themeLabel"
  | "clockLabel"
  | "weekStartLabel"
  | "densityLabel"
  | "textSizeLabel";

/** What a person has saved in Settings → Preferences, or null before the app first saves it. */
export async function readPreferences(userId: string): Promise<SavedPreferences | null> {
  const [saved] = await db
    .select({
      theme: schema.userPreferences.theme,
      locale: schema.userPreferences.locale,
      timezone: schema.userPreferences.timezone,
      hourCycle: schema.userPreferences.hourCycle,
      weekStart: schema.userPreferences.weekStart,
      editorDensity: schema.userPreferences.editorDensity,
      editorOneLine: schema.userPreferences.editorOneLine,
      editorTextSize: schema.userPreferences.editorTextSize,
    })
    .from(schema.userPreferences)
    .where(eq(schema.userPreferences.userId, userId))
    .limit(1);
  return saved ?? null;
}

/** Waits until these settings of the person are saved, and returns all of them. */
export async function waitForPreferences(userId: string, expected: Partial<SavedPreferences>) {
  return vi.waitFor(
    async () => {
      const saved = await readPreferences(userId);
      expect(saved).toMatchObject(expected);
      return saved!;
    },
    { timeout: UI_TIMEOUT_MS, interval: 250 },
  );
}

/** Opens Settings → Preferences and waits until the person's settings show. */
export async function openPreferences(page: Page, organizationSlug: string) {
  await openPage(
    page,
    organizationPath(organizationSlug, "/settings/preferences"),
    "page-settings-preferences",
  );
  await waitForPreferencesForm(page);
}

/** Waits until the open Preferences page, in this language, shows the person's settings. */
export async function waitForPreferencesForm(page: Page, locale: AppLocale = DEFAULT_APP_LOCALE) {
  await page
    .getByRole("combobox", { name: uiText(messages.themeLabel, undefined, locale), exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await waitForSettledPage(page);
}

/** A setting of the open Preferences page that is chosen from a short list. */
export function preferenceSelect(page: Page, setting: SelectSetting) {
  return page.getByRole("combobox", { name: uiText(messages[setting]), exact: true });
}

export async function choosePreference(page: Page, setting: SelectSetting, option: string) {
  await chooseOption(page, preferenceSelect(page, setting), option);
}

export function timeZoneField(page: Page) {
  return page.getByRole("combobox", { name: uiText(messages.timezoneLabel), exact: true });
}

/** Finds a time zone by its IANA name on the open Preferences page, and picks it. */
export async function chooseTimeZone(page: Page, timeZone: string) {
  await timeZoneField(page).fill(timeZone);
  // An option goes on with the zone's distance from UTC, which may change in summer.
  const option = page
    .getByRole("option")
    .filter({ hasText: `${formatAutomationTimeZoneLabel(timeZone)} (` });
  await option.click({ timeout: UI_TIMEOUT_MS });
  await option.waitFor({ state: "hidden" });
}
