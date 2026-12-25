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
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";

import { propertyMenuMessages } from "@/components/ui/property-menu.messages";
import { jobPropertiesMessages } from "@/packages/jobs/creating-jobs/job-properties.messages";
import { createJobDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/create-job-dialog.messages";

import type { Teammate } from "./job-template-fixture";
import { uiText } from "./ui-text";

/** Opens one of the dialog's pickers; its choices show outside the dialog. */
async function openPicker(page: Page, dialog: Locator, label: MessageDescriptor) {
  const name = uiText(label);
  // The button also names the current choice.
  await dialog.getByRole("button", { name: `${name}:` }).click();
  const list = page.getByRole("listbox", { name, exact: true });
  await list.waitFor({ state: "visible" });
  return list;
}

/** A picker's option, found by text it shows, such as a locale code or a person's name. */
function pickerOption(list: Locator, text: string) {
  return list.getByRole("option").filter({ hasText: text });
}

async function closePicker(page: Page, list: Locator) {
  await page.keyboard.press("Escape");
  await list.waitFor({ state: "hidden" });
}

/** Leaves only these of the project's languages ticked. */
export async function pickLocales(page: Page, dialog: Locator, locales: string[]) {
  const list = await openPicker(page, dialog, createJobDialogMessages.targetLocalesLabel);
  // Clear is offered only while something is ticked.
  const clear = list.getByRole("option", {
    name: uiText(propertyMenuMessages.clear),
    exact: true,
  });
  if ((await clear.count()) > 0) {
    await clear.click();
  }
  for (const locale of locales) {
    await pickerOption(list, locale).click();
  }
  await closePicker(page, list);
}

/** Gives the job to one person instead of the agent. Again with someone else, they share it. */
export async function pickTranslator(page: Page, dialog: Locator, person: Teammate) {
  const list = await openPicker(page, dialog, createJobDialogMessages.assigneesLabel);
  await pickerOption(list, person.displayName).click();
  await closePicker(page, list);
}

/** Adds the review step and gives it to a person or a team. */
export async function pickProofreader(page: Page, dialog: Locator, optionText: string) {
  const list = await openPicker(page, dialog, jobPropertiesMessages.reviewerLabel);
  // One choice: picking it closes the list.
  await pickerOption(list, optionText).click();
  await list.waitFor({ state: "hidden" });
}

/** Lets the people who share the job split the strings by words, not whole files. */
export async function splitByWords(page: Page, dialog: Locator) {
  await chooseSelectOption(
    page,
    dialog,
    jobPropertiesMessages.splitLabel,
    jobPropertiesMessages.splitByWordsLabel,
  );
}

export async function fillTitle(dialog: Locator, title: string) {
  await dialog
    .getByRole("textbox", { name: uiText(createJobDialogMessages.titleLabel), exact: true })
    .fill(title);
}

export function submitButton(dialog: Locator) {
  return dialog.getByRole("button", { name: uiText(createJobDialogMessages.submit), exact: true });
}

/** Sets which strings the job takes: all, untranslated only, or not approved yet. */
export async function pickStrings(page: Page, dialog: Locator, option: MessageDescriptor) {
  await chooseSelectOption(page, dialog, jobPropertiesMessages.scopeLabel, option);
}

/** Sets whether the job is a translation or a proofread. */
export async function pickTaskType(page: Page, dialog: Locator, option: MessageDescriptor) {
  await chooseSelectOption(page, dialog, jobPropertiesMessages.taskTypeLabel, option);
}

async function chooseSelectOption(
  page: Page,
  dialog: Locator,
  label: MessageDescriptor,
  option: MessageDescriptor,
) {
  const list = await openPicker(page, dialog, label);
  await pickerOption(list, uiText(option)).click();
  await list.waitFor({ state: "hidden" });
}

/** Sets the due date, as `YYYY-MM-DD`. */
export async function pickDueDate(page: Page, dialog: Locator, day: string) {
  await dialog
    .getByRole("button", { name: uiText(createJobDialogMessages.noDueDate), exact: true })
    .click();
  const typedDate = page.getByRole("textbox", {
    name: uiText(createJobDialogMessages.dueDateLabel),
    exact: true,
  });
  await typedDate.fill(day);
  await typedDate.press("Enter");
  await typedDate.waitFor({ state: "hidden" });
}

/** A file's row in the dialog, with its count of strings and its **In a job** badge. */
export function dialogFileRow(dialog: Locator, path: string) {
  return dialog
    .locator("label")
    .filter({ has: dialog.page().getByRole("checkbox", { name: path, exact: true }) });
}

/** Waits until the foot of the dialog says this, such as how many jobs it is about to create. */
export async function expectSummary(dialog: Locator, text: string) {
  await dialog.getByText(text, { exact: true }).waitFor({ state: "visible", timeout: 30_000 });
}

/** What the foot of the dialog says before it creates these jobs. */
export function summaryOf(input: { jobs: number; strings: number; scoped: boolean }) {
  return [
    uiText(createJobDialogMessages.summaryJobs, { count: input.jobs }),
    // With only some of the strings, the dialog gives the least a job can hold.
    uiText(
      input.scoped
        ? createJobDialogMessages.summaryStringsAtLeast
        : createJobDialogMessages.summaryStrings,
      { count: input.strings },
    ),
  ].join(" · ");
}
