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
/** What the tests of HubSpot, Braze and the other marketing services share. */
import { randomUUID } from "node:crypto";

import type { Locator, Page } from "playwright";
import { expect } from "vite-plus/test";

import { automationsNewPageContentMessages as newPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-new-page-content.messages";
import { choosingContentMessages } from "@/packages/automations/choosing-content/choosing-content.messages";
import { automationEditorMessages as formMessages } from "@/packages/automations/setting-up-automations/automation-editor.messages";
import { contentEditorQaSaveOverrideDialogMessages as overrideMessages } from "@/components/content-editor/project-file/content-editor-qa-save-override-dialog.messages";
import { translationActionsMessages } from "../../packages/content-editor/writing-translations/translation-actions.messages";
import { rowChecksMessages } from "../../packages/content-editor/showing-checks/row-checks.messages";
import type { WorkspaceAutomationToolConfig } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";
import type { PipesProviderSlug } from "@/lib/pipes/providers";

import { e2eUrl, organizationPath } from "../constants";
import { openPage, waitForSettledPage } from "../fixtures/browser";
import {
  addTool,
  changeToolSettings,
  chooseFormMenuItem,
  formButton,
  readAutomationRuns,
  waitForAutomationRuns,
} from "./automation-fixture";
import {
  chooseStringAction,
  openContentEditor,
  readTranslations,
  typeTranslation,
} from "./content-editor-fixture";
import { readSegments, showView } from "./document-fixture";
import { getEmulatorBaseUrl } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { uiText } from "./ui-text";

const UI_TIMEOUT_MS = 30_000;

/** Connects this person to a service with a token of the test's, without the sign-in window. */
export async function connectWithToken(
  identity: EmulatorIdentity,
  provider: PipesProviderSlug,
  token = `e2e${randomUUID()}`,
) {
  const response = await fetch(
    new URL(`/data-integrations/${provider}/api-key`, getEmulatorBaseUrl()),
    {
      method: "PUT",
      headers: {
        authorization: `Bearer ${process.env.WORKOS_API_KEY?.trim() || "sk_test_default"}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        user_id: identity.workosUserId,
        organization_id: identity.workosOrganizationId,
        secret: token,
      }),
    },
  );
  expect(response.ok, await response.text()).toBe(true);
  return token;
}

/** Adds an active automation, started by hand, with these tools. */
export async function seedServiceAutomation(
  project: NativeProjectFixture,
  toolConfig: WorkspaceAutomationToolConfig,
) {
  const [automation] = await db
    .insert(schema.workspaceAutomations)
    .values({
      organizationId: project.organizationId,
      authorUserId: project.userId,
      projectId: project.projectId,
      name: "Translate emails",
      instructions: "Import the emails.",
      triggerConfig: { mode: "manual" },
      repositoryTarget: { kind: "none" },
      toolConfig,
    })
    .returning({ id: schema.workspaceAutomations.id });
  return automation!.id;
}

/**
 * Starts a run as the signed-in person and waits until it is over. With `push`, it is the run that the
 * editor's push button starts, for these files.
 */
export async function runServiceAutomation(
  page: Page,
  project: NativeProjectFixture,
  automationId: string,
  push?: { sourcePaths: string[] },
) {
  const { length } = await readAutomationRuns(automationId);
  const response = await page.request.post(
    e2eUrl(`/api/orgs/${project.organizationSlug}/automations/${automationId}/runs`),
    {
      data: {
        idempotencyKey: `e2e:${randomUUID()}`,
        ...(push ? { inputSnapshot: { operation: "push_approved", ...push } } : {}),
      },
    },
  );
  expect(response.ok(), await response.text()).toBe(true);
  return waitForAutomationRuns(automationId, length + 1);
}

/** The project's translations in one language, by source text instead of by key. */
export async function readTranslationsBySource(projectId: string, targetLocale = "fr-FR") {
  const [segments, translations] = await Promise.all([
    readSegments(projectId),
    readTranslations(projectId, targetLocale),
  ]);
  return Object.fromEntries(
    segments.flatMap(({ key, sourceText }) => {
      const translation = translations[key];
      return translation ? [[sourceText, translation]] : [];
    }),
  );
}

/** Writes approved translations, by source text, over what the project has. */
export async function writeApprovedTranslations(
  { organizationId, projectId }: NativeProjectFixture,
  targetLocale: string,
  texts: Record<string, string>,
) {
  const segments = new Map(
    (await readSegments(projectId)).map(({ id, sourceText }) => [sourceText, id]),
  );
  for (const [source, text] of Object.entries(texts)) {
    const translationKeyId = segments.get(source);
    if (!translationKeyId) {
      throw new Error(
        `The project has no text ${source}, only ${[...segments.keys()].join(" | ")}`,
      );
    }
    const translation = { text, status: "approved" as const, provenance: "manual" as const };
    await db
      .insert(schema.projectTranslations)
      .values({ organizationId, projectId, translationKeyId, targetLocale, ...translation })
      .onConflictDoUpdate({
        target: [
          schema.projectTranslations.translationKeyId,
          schema.projectTranslations.targetLocale,
        ],
        set: translation,
      });
  }
}

/** Opens an email in the editor as a list of strings. HTML opens as a document. */
export async function openEmail(page: Page, project: NativeProjectFixture, sourcePath: string) {
  await openContentEditor(page, project, sourcePath);
  await showView(page, "grid");
  await page.locator("[data-segment-row]").first().waitFor({ timeout: UI_TIMEOUT_MS });
}

/** Types a translation that loses a personalisation tag, and checks that the editor asks about it. */
export async function expectLostTagIsFlagged(page: Page, row: Locator, text: string, tag: string) {
  await typeTranslation(page, row, text);
  await row
    .getByRole("button", { name: uiText(rowChecksMessages.formatCheckFail, { count: 1 }) })
    .waitFor({ timeout: UI_TIMEOUT_MS });
  await chooseStringAction(page, row, translationActionsMessages.draftAction);
  const dialog = page.getByRole("alertdialog").filter({ hasText: uiText(overrideMessages.title) });
  await dialog.waitFor({ timeout: UI_TIMEOUT_MS });
  expect(await dialog.textContent()).toContain(tag);
  await dialog.getByRole("button", { name: uiText(overrideMessages.cancel) }).click();
  await dialog.waitFor({ state: "hidden" });
}

/**
 * Makes an automation in the app that imports one item, picked by its name, and returns its id. `list` is
 * the label of a list that opens in a menu.
 */
export async function createServiceAutomation(
  page: Page,
  project: NativeProjectFixture,
  { tool, item, list }: { tool: string; item: string; list?: string },
) {
  await openPage(
    page,
    organizationPath(project.organizationSlug, "/automations/new"),
    "page-automation-new",
  );
  await waitForSettledPage(page);
  await chooseFormMenuItem(page, uiText(formMessages.selectProject), project.projectName);
  await page
    .getByRole("textbox", { name: uiText(formMessages.automationNameLabel) })
    .fill("Translate emails");
  await page
    .getByPlaceholder(uiText(formMessages.instructionsPlaceholder))
    .fill("Import the emails.");
  await addTool(page, tool);
  await changeToolSettings(page, tool, async () => {
    if (list) {
      await page.getByLabel(list).click({ timeout: UI_TIMEOUT_MS });
      await page.getByRole("option", { name: item, exact: true }).click({ timeout: UI_TIMEOUT_MS });
      await page.keyboard.press("Escape");
    } else {
      // Some lists name the checkbox after the item only.
      const checkbox = (name: string) => page.getByRole("checkbox", { name, exact: true });
      await checkbox(uiText(choosingContentMessages.selectItem, { name: item }))
        .or(checkbox(item))
        .click({ timeout: UI_TIMEOUT_MS });
    }
  });
  await formButton(page, uiText(newPageMessages.createAutomation)).click();
  await page.waitForURL(/\/automations\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  return new URL(page.url()).pathname.split("/").at(-1)!;
}
