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
/** A project's target languages as a person changes them in its locale settings. */
import type { Page } from "playwright";

import { projectSettingsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-settings-page-content.messages";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

import { organizationPath } from "../constants";
import { openPage, waitForSettledPage } from "../fixtures/browser";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { uiText } from "./ui-text";

const UI_TIMEOUT_MS = 30_000;

/** Opens a project's locale settings and clicks a target language, which adds or removes it. */
export async function toggleTargetLocale(
  page: Page,
  project: NativeProjectFixture,
  locale: string,
) {
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/settings?section=locales`,
    ),
    "page-project-settings",
  );
  // The button does nothing before the page hydrates.
  await waitForSettledPage(page);
  await page
    .getByRole("button", {
      name: formatLocaleOptionLabel({ formatMessage: (message) => uiText(message) }, locale),
      exact: true,
    })
    .click({ timeout: UI_TIMEOUT_MS });
}

/** The button that saves the locale settings. */
export function saveLocalesButton(page: Page) {
  return page.getByRole("button", {
    name: uiText(projectSettingsPageContentMessages.saveLocalesSettings),
    exact: true,
  });
}

/** Waits for the message that the locales are saved. Until then, leaving the page asks first. */
export async function waitForLocalesSaved(page: Page) {
  await page
    .locator("[data-sonner-toast]")
    .filter({ hasText: uiText(projectSettingsPageContentMessages.localesSaved) })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}
