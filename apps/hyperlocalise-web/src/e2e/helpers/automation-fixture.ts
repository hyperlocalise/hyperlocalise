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
import { and, asc, desc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { automationsNewPageContentMessages as newPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-new-page-content.messages";
import { automationEditorMessages as formMessages } from "@/packages/automations/setting-up-automations/automation-editor.messages";
import { automationToolsMessages as toolsMessages } from "@/packages/automations/setting-up-automations/automation-tools.messages";
import { saveFormMessages } from "@/components/ui/save-form.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { openPage, waitForSettledPage } from "../fixtures/browser";
import { SAVED } from "./content-editor-fixture";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { BACKGROUND_WORK } from "./public-api";
import { uiText } from "./ui-text";

const FINISHED_STATUSES = ["succeeded", "failed", "cancelled", "skipped"];

/**
 * Adds an active automation that has the agent translate every file uploaded to the project, with
 * the settings the form gives the "A source file is uploaded" trigger.
 */
export async function seedUploadAutomation(project: NativeProjectFixture, name: string) {
  const [automation] = await db
    .insert(schema.workspaceAutomations)
    .values({
      organizationId: project.organizationId,
      authorUserId: project.userId,
      projectId: project.projectId,
      name,
      instructions: "Translate every new source file.",
      triggerConfig: { mode: "source_upload" },
      repositoryTarget: { kind: "none" },
      toolConfig: {
        createNativeTmsJob: { enabled: true, useProjectTargetLocales: true, targetLocales: [] },
        assignTranslateWithAgent: { enabled: true },
      },
    })
    .returning({ id: schema.workspaceAutomations.id });
  return automation!.id;
}

export async function readAutomation(automationId: string) {
  const [automation] = await db
    .select()
    .from(schema.workspaceAutomations)
    .where(eq(schema.workspaceAutomations.id, automationId));
  return automation!;
}

/**
 * Waits until the newest upload of a file has started everything it starts. The app does that after
 * the file's strings are stored, and marks the upload last.
 */
export async function waitForUploadTriggers(projectId: string, sourcePath: string) {
  const versions = schema.repositorySourceFileVersions;
  await vi.waitFor(async () => {
    const [newest] = await db
      .select({ dispatchedAt: versions.automationBatchDispatchedAt })
      .from(versions)
      .where(and(eq(versions.projectId, projectId), eq(versions.sourcePath, sourcePath)))
      .orderBy(desc(versions.createdAt))
      .limit(1);
    expect(newest?.dispatchedAt).toBeInstanceOf(Date);
  }, BACKGROUND_WORK);
}

/** Every run of an automation, oldest first. */
export async function readAutomationRuns(automationId: string) {
  return db
    .select({
      id: schema.workspaceAutomationRuns.id,
      status: schema.workspaceAutomationRuns.status,
      triggerSource: schema.workspaceAutomationRuns.triggerSource,
      input: schema.workspaceAutomationRuns.inputSnapshot,
      output: schema.workspaceAutomationRuns.outputSummary,
      error: schema.workspaceAutomationRuns.error,
    })
    .from(schema.workspaceAutomationRuns)
    .where(eq(schema.workspaceAutomationRuns.automationId, automationId))
    .orderBy(asc(schema.workspaceAutomationRuns.createdAt));
}

/** Waits until the automation has exactly `count` runs, all finished, and returns the last. */
export async function waitForAutomationRuns(automationId: string, count: number) {
  return vi.waitFor(async () => {
    const runs = await readAutomationRuns(automationId);
    expect(runs).toHaveLength(count);
    for (const run of runs) {
      expect(FINISHED_STATUSES).toContain(run.status);
    }
    return runs.at(-1)!;
  }, BACKGROUND_WORK);
}

export const INSTRUCTIONS = "Do the planned work and nothing else.";

/** Fills in a new automation's name, project and instructions on its page. */
export async function startNewAutomation(page: Page, project: NativeProjectFixture, name: string) {
  await openPage(
    page,
    organizationPath(project.organizationSlug, "/automations/new"),
    "page-automation-new",
  );
  await waitForSettledPage(page);
  await nameField(page).fill(name);
  await chooseFormMenuItem(page, uiText(formMessages.selectProject), project.projectName);
  // The instructions have no label.
  await page.getByPlaceholder(uiText(formMessages.instructionsPlaceholder)).fill(INSTRUCTIONS);
}

/**
 * Opens a ready-made automation from the list of all of them, and chooses its project. `card` is its
 * name in the list, and `name` the one that it gives the new automation.
 */
export async function startFromTemplate(
  page: Page,
  project: NativeProjectFixture,
  { card, name }: { card: string; name: string },
) {
  await openPage(
    page,
    organizationPath(project.organizationSlug, "/automations/create"),
    "page-automations-create",
  );
  await waitForSettledPage(page);
  // The tab holds every ready-made automation that can be used. The first few show at once.
  await page.getByRole("tab", { name: "Popular", exact: true }).click();
  await page.getByRole("button", { name: /^Show all \d+ templates$/ }).click();
  await page
    .getByRole("link")
    .filter({ has: page.getByText(card, { exact: true }) })
    .click();
  await page.getByTestId("page-automation-new").waitFor({ state: "visible", timeout: 30_000 });
  await waitForSettledPage(page);
  expect(await nameField(page).inputValue()).toBe(name);
  await chooseFormMenuItem(page, uiText(formMessages.selectProject), project.projectName);
}

/** Creates the filled-in automation and returns its id, from the page the app then opens. */
export async function createAutomation(page: Page) {
  await formButton(page, uiText(newPageMessages.createAutomation)).click();
  await page.waitForURL(/\/automations\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await page.getByTestId("page-automation").waitFor({ state: "visible", timeout: 30_000 });
  await waitForSettledPage(page);
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

export function nameField(page: Page) {
  return page.getByRole("textbox", { name: uiText(formMessages.automationNameLabel) });
}

/** Opens an automation's page and waits for it to hydrate. */
export async function openAutomation(page: Page, organizationSlug: string, automationId: string) {
  await openPage(
    page,
    organizationPath(organizationSlug, `/automations/${automationId}`),
    "page-automation",
  );
  await waitForSettledPage(page);
}

/** The automation form's button with this text. */
export function formButton(page: Page, name: string): Locator {
  return page.getByRole("button", { name, exact: true });
}

/** Ticks or clears the automation's Active checkbox on its page, which must be open, and saves. */
export async function switchAndSaveAutomation(page: Page, active: boolean) {
  await page
    .getByRole("checkbox", { name: uiText(formMessages.statusActive), exact: true })
    .setChecked(active);
  await formButton(page, uiText(saveFormMessages.saveChanges)).click();
}

/** Turns an automation on or off, saves, and waits until that is stored. */
export async function setAutomationActive(
  page: Page,
  organizationSlug: string,
  automationId: string,
  active: boolean,
) {
  await openAutomation(page, organizationSlug, automationId);
  await switchAndSaveAutomation(page, active);
  await vi.waitFor(async () => {
    expect((await readAutomation(automationId)).status).toBe(active ? "active" : "paused");
  }, SAVED);
}

/**
 * Opens a menu of the automation form and picks an item: the last one named. The ones before it are
 * the submenus it is in.
 */
export async function chooseFormMenuItem(page: Page, trigger: string, ...path: string[]) {
  await formButton(page, trigger).click();
  const items = path.map((name) => page.getByRole("menuitem", { name, exact: true }));
  const last = items.pop()!;
  for (const submenu of items) {
    // The keyboard opens a submenu at once; the pointer opens it after a delay.
    await submenu.press("ArrowRight");
  }
  await last.click();
}

/** Adds a tool to the open form. */
export async function addTool(page: Page, name: string) {
  await formButton(page, uiText(formMessages.addTool)).click();
  // The option also says what the tool does.
  await page
    .getByRole("option")
    .filter({ has: page.getByText(name, { exact: true }) })
    .click({ timeout: 30_000 });
}

/** Opens the settings of a tool beside the list, changes something in there, and closes them. */
export async function changeToolSettings<T>(page: Page, tool: string, change: () => Promise<T>) {
  await formButton(page, uiText(toolsMessages.settingsOf, { tool })).click();
  const result = await change();
  await formButton(page, uiText(toolsMessages.done)).click();
  await page.getByRole("dialog", { name: tool }).waitFor({ state: "hidden" });
  return result;
}

/** Changes a value of a tool in its row, such as its connection. */
export async function chooseToolValue(page: Page, value: string, option: string) {
  await page.getByRole("button", { name: new RegExp(`^${value}:`) }).click();
  await page
    .getByRole("option")
    .filter({ has: page.getByText(option, { exact: true }) })
    .click({ timeout: 30_000 });
}

/** Ticks something in a list of a tool's settings, such as a folder, and closes the list. */
export async function tickToolContent(page: Page, list: string, item: string) {
  // The tool's row behind the settings has a button with the same name.
  const settings = page.getByRole("dialog");
  await settings.getByRole("button", { name: new RegExp(`^${list}:`) }).click({ timeout: 30_000 });
  await page
    .getByRole("option")
    .filter({ has: page.getByText(item, { exact: true }) })
    .click({ timeout: 30_000 });
  await page.keyboard.press("Escape");
}

/** The history row of the automation's newest run with this status, on the Run History tab. */
export async function openRunHistoryRow(
  page: Page,
  labels: { status: string; trigger: string },
): Promise<Locator> {
  await page.getByRole("tab", { name: uiText(formMessages.runHistoryTab), exact: true }).click();
  const row = page
    .getByRole("row")
    .filter({ hasText: labels.status })
    .filter({ hasText: labels.trigger })
    .first();
  await row.waitFor({ state: "visible", timeout: 30_000 });
  return row;
}
