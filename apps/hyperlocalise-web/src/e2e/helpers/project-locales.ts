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
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { projectSettingsPageContentMessages } from "@/packages/projects/editing-project-settings/project-settings.messages";
import { db, schema } from "@/lib/database/client";

import { waitForDone } from "./done-mark";
import { organizationPath } from "../constants";
import { openPage, waitForSettledPage } from "../fixtures/browser";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { propertyField, toggleProperties } from "./property-menu";
import { uiText } from "./ui-text";

/** Opens a project's locale settings. */
export async function openLocaleSettings(page: Page, project: NativeProjectFixture) {
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/settings?section=locales`,
    ),
    "page-project-settings",
  );
  // The buttons do nothing before the page hydrates.
  await waitForSettledPage(page);
}

const targetLocalesLabel = () => uiText(projectSettingsPageContentMessages.targetLocalesDetail);

/** The field of the open locale settings that opens the list of target languages. */
export function targetLocalesField(page: Page) {
  return propertyField(page.getByTestId("page-project-settings"), targetLocalesLabel());
}

/** Opens a project's locale settings and ticks a target language, which adds or removes it. */
export async function toggleTargetLocale(
  page: Page,
  project: NativeProjectFixture,
  locale: string,
) {
  await openLocaleSettings(page, project);
  await toggleProperties(page.getByTestId("page-project-settings"), targetLocalesLabel(), [locale]);
}

/** Adds a target language in a project's locale settings, and waits until it is saved. */
export async function addTargetLocale(page: Page, project: NativeProjectFixture, locale: string) {
  const before = (await readTargetLocales(project.projectId)) ?? [];
  await toggleTargetLocale(page, project, locale);
  await saveLocalesButton(page).click();
  await waitForLocalesSaved(page);
  expect(await readTargetLocales(project.projectId)).toEqual([...before, locale].toSorted());
}

/** The project's target languages, as the database has them. */
export async function readTargetLocales(projectId: string) {
  const [project] = await db
    .select({ targetLocales: schema.projects.targetLocales })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId));
  return project?.targetLocales;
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
  await waitForDone(page, doneMarkMessages.saved);
}
