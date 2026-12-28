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
/**
 * The canvas where people build a visual workflow: adding, connecting and setting up steps. To seed a
 * workflow, publish it over the API or read its runs, see visual-workflow-fixture.ts.
 */
import type { MessageDescriptor } from "react-intl";
import type { Page } from "playwright";

import { changingStepSettingsMessages as visualWorkflowEditorMessages } from "@/packages/workflows/changing-step-settings/changing-step-settings.messages";
import { arrangingStepsMessages } from "@/packages/workflows/arranging-steps/arranging-steps.messages";
import { editingWorkflowsMessages as messages } from "@/packages/workflows/editing-workflows/editing-workflows.messages";
import { automationBuildCardsMessages } from "@/packages/automations/starting-automations/automation-build-cards.messages";

import { openPage, waitForSettledPage } from "../fixtures/browser";
import { organizationPath } from "../constants";
import { optionalName, uiPattern, uiText } from "./ui-text";
import { stepCard } from "./visual-workflow-fixture";

/** Opens the page to start an automation from. */
export async function openNewAutomation(page: Page, organizationSlug: string) {
  await openPage(
    page,
    organizationPath(organizationSlug, "/automations/create"),
    "page-automations-create",
  );
  await waitForSettledPage(page);
}

/**
 * Creates a workflow from a card of the new automation page, by a text on the card, and waits for its
 * canvas. Returns its id. `workflowCard` starts with an empty canvas; the rest are templates.
 */
export async function createWorkflowFrom(page: Page, card: MessageDescriptor) {
  await page
    .getByRole("button", { name: uiPattern(card) })
    .first()
    .click();
  await page
    .getByTestId("page-visual-workflow-editor")
    .waitFor({ state: "visible", timeout: 60_000 });
  await waitForSettledPage(page);
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

export const EMPTY_WORKFLOW = automationBuildCardsMessages.workflowDescription;

/** The panel beside the canvas: the list of steps to add, or the settings of the selected step. */
export function stepPanel(page: Page) {
  return page.getByRole("complementary", { name: uiText(messages.stepPanel) });
}

/** Selects a step, which opens its settings. */
export async function selectStep(page: Page, stepId: string) {
  // The top edge of the card. Its middle can hold inputs and outputs.
  await stepCard(page, stepId).click({ position: { x: 40, y: 12 } });
  await stepPanel(page)
    .getByRole("tab", { name: uiText(visualWorkflowEditorMessages.configurationTab), exact: true })
    .waitFor({ state: "visible" });
}

/** Adds a step from the panel, after another step or, without one, connected to nothing. */
export async function addStep(page: Page, title: MessageDescriptor, afterStepId?: string) {
  const panel = stepPanel(page);
  if (afterStepId) {
    await stepCard(page, afterStepId)
      .getByRole("button", { name: uiText(arrangingStepsMessages.addNode), exact: true })
      .first()
      .click();
  } else {
    const back = panel.getByRole("button", {
      name: uiText(visualWorkflowEditorMessages.backToPicker),
      exact: true,
    });
    if (await back.isVisible()) await back.click();
  }
  await panel
    .getByRole("button")
    .filter({ hasText: uiText(title) })
    .first()
    .click();
  await panel.getByRole("heading", { name: uiText(title), exact: true }).waitFor();
}

/** A connection between two steps, as the canvas's hidden list of them has it. */
export function connection(page: Page, from: string, to: string, port = "success") {
  return page.getByTestId(`visual-workflow-edge-${from}-${to}-${port}`);
}

/** Brings every step into view. The button is the canvas library's own. */
export async function showWholeWorkflow(page: Page) {
  await page.getByRole("button", { name: "Fit View", exact: true }).click();
}

/** Draws a connection from a step's output to another step's input. */
export async function connectSteps(page: Page, from: string, to: string, port = "success") {
  await showWholeWorkflow(page);
  const source = stepCard(page, from).locator(`[data-handleid="${port}"]`);
  const target = stepCard(page, to).locator('[data-handleid="input"]');
  await source.dragTo(target);
}

/** Fills one of a step's text settings, which take fields of earlier steps too. */
export async function fillSetting(
  page: Page,
  label: MessageDescriptor,
  value: string,
  { optional = false } = {},
) {
  await stepPanel(page)
    .getByRole("textbox", { name: optional ? optionalName(label) : uiText(label), exact: true })
    .fill(value);
}

/** Chooses an option of one of a step's lists. */
export async function chooseSetting(page: Page, label: MessageDescriptor, option: string) {
  await stepPanel(page)
    .getByRole("combobox", { name: uiText(label), exact: true })
    .click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

export function workflowNameBox(page: Page) {
  return page.getByRole("textbox", { name: uiText(messages.workflowNameLabel), exact: true });
}

/** Presses Save, without waiting for the answer. */
export async function saveWorkflow(page: Page) {
  await page.getByRole("button", { name: uiText(messages.save), exact: true }).click();
}

/** What keeps the workflow from being published, as the panel says it. */
export function publishIssues(page: Page) {
  return page.getByTestId("visual-workflow-validation-issues");
}

/** A step's rows in the open run, one for each attempt. Other rows can name the step in their output. */
export function runStepRows(page: Page, step: string, status: string) {
  return page
    .getByRole("table")
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: step, exact: true }) })
    .filter({ hasText: status });
}
