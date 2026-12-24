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
 *
 * Queries from a CSV file, the columns a project adds to its queries, and the template and person a
 * new query starts with: what is saved, what is refused, and who may do it.
 */
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { issueAssigneePickerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-assignee-picker.messages";
import { issueSheetCreateIssueDialogMessages as createMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/issue-sheet-create-issue-dialog.messages";
import { issueSheetImportDialogMessages as importMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/issue-sheet-import-dialog.messages";
import { issueSheetImportMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/issue-sheet-import-menu.messages";
import { issueSheetPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/issue-sheet-page-content.messages";
import { projectIssueColumnsSettingsMessages as columnMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-issue-columns-settings.messages";
import { projectIssueTemplatesPanelMessages as templateMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-issue-templates-panel.messages";
import { issueSheetTemplateMessages } from "@/lib/projects/issue-sheet/issue-sheet-templates.messages";

import { waitForDone } from "../helpers/done-mark";
import { organizationPath } from "../constants";
import { openPage, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { chooseOption, switchTo } from "../helpers/job-template-fixture";
import { chooseMenuItem, createTeam, csvFile, moveToTeam } from "../helpers/library-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import {
  addQuery,
  assigneeOption,
  openProjectQueries,
  openQuery,
  readColumns,
  readProjectQueries,
  saveQuery,
  signInWithProject,
} from "../helpers/query-fixture";
import { chooseProperty, propertyField } from "../helpers/property-menu";
import { uiText } from "../helpers/ui-text";
import { expectFailure } from "../helpers/failure-notice";

const UI_TIMEOUT_MS = 30_000;
/** Several people sign in in turn. */
const TEST_TIMEOUT_MS = 300_000;

const NO_EXTERNAL_ID_CSV = ["Title", "Footer link is wrong"].join("\n");

type ImportAnswer = {
  import: {
    totalRows: number;
    created: number;
    skippedDuplicates: number;
    skippedInvalid: number;
    warnings: { row: number; message: string }[];
    errors: { row: number; message: string }[];
    columnsCreated: { key: string; label: string }[];
  };
};

function button(scope: Page | Locator, message: MessageDescriptor) {
  return scope.getByRole("button", { name: uiText(message), exact: true });
}

function queriesApi(project: NativeProjectFixture, path = "") {
  return `/projects/${project.projectId}/issue-sheet${path}`;
}

/** What the import route takes for a file whose only column is the title. */
function titleImport(content: string) {
  return {
    content,
    dryRun: false,
    mapping: [{ csvHeader: "Title", target: { kind: "system", field: "title" } }],
    options: { skipInvalidRows: true },
  };
}

/** Everything an import can change in a project. */
async function readBoard(projectId: string) {
  return { queries: await readProjectQueries(projectId), columns: await readColumns(projectId) };
}

/** Opens the import dialog from the project's queries and gives it a CSV file. */
async function chooseCsv(page: Page, project: NativeProjectFixture, rows: readonly string[]) {
  const queries = await openProjectQueries(page, project);
  await chooseMenuItem(
    page,
    button(queries, issueSheetImportMenuMessages.import),
    uiText(issueSheetImportMenuMessages.importCsv),
  );
  const dialog = page.getByRole("dialog", { name: uiText(importMessages.title), exact: true });
  await dialog.locator('input[type="file"]').setInputFiles(csvFile("queries.csv", rows));
  return dialog;
}

/** The menu that says what a column of the file becomes. */
const mappingName = (column: string) => uiText(importMessages.mappingFor, { column });

async function expectMapping(dialog: Locator, header: string, label: string) {
  await propertyField(dialog, mappingName(header))
    .getByText(label, { exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

async function preview(page: Page, dialog: Locator) {
  const response = await saveQuery(page, () =>
    button(dialog, importMessages.previewImport).click(),
  );
  expect(response.status()).toBe(200);
  return ((await response.json()) as ImportAnswer).import;
}

async function expectPreview(
  dialog: Locator,
  counts: { created: number; duplicates: number; invalid: number },
) {
  for (const [message, count] of [
    [importMessages.toImportBadge, counts.created],
    [importMessages.duplicatesSkippedBadge, counts.duplicates],
    [importMessages.invalidSkippedBadge, counts.invalid],
  ] as const) {
    const line = dialog.getByText(uiText(message, { count }), { exact: true });
    // Only what happened has a line, but nothing to import is worth saying.
    if (count > 0 || message === importMessages.toImportBadge) {
      await line.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    } else {
      expect(await line.count()).toBe(0);
    }
  }
}

/** Imports what the open preview shows. */
async function runImport(page: Page, dialog: Locator, count: number) {
  const response = await saveQuery(page, () =>
    dialog
      .getByRole("button", { name: uiText(importMessages.importIssues, { count }), exact: true })
      .click(),
  );
  expect(response.status()).toBe(201);
  await dialog
    .getByText(uiText(importMessages.importSuccess, { count }), { exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return ((await response.json()) as ImportAnswer).import;
}

/** Waits until the page has taken in the last save, and would not ask before leaving. */
async function waitUntilFreeToLeave(page: Page) {
  await page.waitForFunction(
    () => window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    undefined,
    { timeout: UI_TIMEOUT_MS },
  );
}

async function openSettings(
  page: Page,
  project: NativeProjectFixture,
  section: "issue-columns" | "issue-templates",
) {
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/settings?section=${section}`,
    ),
    "page-project-settings",
  );
  await waitForSettledPage(page);
  return page.getByTestId("page-project-settings");
}

/**
 * The innermost box of a settings page that has both this text and this button: the row of a
 * column or of a template.
 */
function settingsRow(settings: Locator, text: string, action: Locator) {
  return settings
    .locator("div")
    .filter({ has: settings.page().getByText(text, { exact: true }) })
    .filter({ has: action })
    .last();
}

function columnRow(settings: Locator, label: string) {
  // The built-in fields are listed too, without a way to rename them.
  return settings
    .getByRole("listitem")
    .filter({ has: settings.page().getByText(label, { exact: true }) })
    .filter({ has: button(settings.page(), columnMessages.rename) });
}

/** The assignee picker of a template. It is an icon whose name also says who is chosen. */
function templateAssignee(settings: Locator, template: MessageDescriptor) {
  const picker = settings.page().getByRole("button", {
    name: new RegExp(`^${uiText(issueAssigneePickerMessages.triggerAria)}:`),
  });
  return settingsRow(settings, uiText(template), picker).getByRole("button");
}

async function addColumn(
  page: Page,
  settings: Locator,
  column: { label: string; key: string; type: MessageDescriptor; options?: string },
) {
  await button(settings, columnMessages.addColumn).click();
  const dialog = page.getByRole("dialog", {
    name: uiText(columnMessages.createTitle),
    exact: true,
  });
  const field = (message: MessageDescriptor) =>
    dialog.getByRole("textbox", { name: uiText(message), exact: true });
  await field(columnMessages.labelField).fill(column.label);
  await field(columnMessages.keyField).fill(column.key);
  await chooseOption(page, dialog.getByRole("combobox"), uiText(column.type));
  if (column.options) {
    await field(columnMessages.optionsField).fill(column.options);
  }
  const response = await saveQuery(page, () => button(dialog, columnMessages.create).click());
  return { dialog, response };
}

/** The field of a custom column on the open query's page. */
function customField(page: Page, label: string) {
  return page
    .getByTestId("page-issue-detail")
    .locator("div")
    .filter({ has: page.locator("dt").getByText(label, { exact: true }) })
    .last()
    .locator("dd");
}

/** The names of these columns in the order the open query's page shows them. */
async function shownColumns(page: Page, labels: readonly string[]) {
  const names = await page.getByTestId("page-issue-detail").locator("dt").allInnerTexts();
  return names.map((name) => name.trim()).filter((name) => labels.includes(name));
}

/** Opens "New query" on the project's queries and waits until the project's template is chosen. */
async function openNewQuery(
  page: Page,
  project: NativeProjectFixture,
  template: MessageDescriptor,
) {
  const queries = await openProjectQueries(page, project);
  await button(queries, issueSheetPageContentMessages.issue).click();
  const dialog = page.getByRole("dialog", { name: uiText(createMessages.title), exact: true });
  await dialog
    .getByRole("combobox", { name: uiText(createMessages.setTemplate), exact: true })
    .filter({ hasText: uiText(template) })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await waitForSettledPage(page);
  return dialog;
}

/** Waits until the new query's assignee button, whose name ends with who is chosen, says this. */
async function expectAssignee(dialog: Locator, name: string) {
  await dialog
    .getByRole("button", { name: uiText(issueAssigneePickerMessages.triggerAria) })
    .filter({ hasText: name })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

async function submitNewQuery(dialog: Locator, title: string) {
  await dialog
    .getByRole("textbox", { name: uiText(createMessages.titleLabel), exact: true })
    .fill(title);
  await dialog.getByRole("button", { name: uiText(createMessages.submit) }).click();
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

describe("query import, columns and templates", () => {
  useE2eBrowser();

  // @journey query.raise.import
  it(
    "imports a CSV as its preview says, with a new column, and names the rows it leaves out",
    async () => {
      const { page, project, add } = await signInWithProject();
      const translator = await add("translator", "Ines");
      // Adds the built-in columns, which every project gets with its first query.
      await addQuery(project, { title: "Asked before the import" });
      const before = await readBoard(project.projectId);

      const dialog = await chooseCsv(page, project, [
        "Summary,Status,Type,External ID,Where it happens,Area,Assignee",
        `Price label is cut off,In progress,Source mistake,QX-1,"On small screens, in the cart",Checkout,${translator.identity.email}`,
        ",Open,,QX-2,No title here,Checkout,",
        // A blank row still counts: the numbers below are the ones a spreadsheet shows.
        "",
        "Date format is unclear,Parked,,QX-3,,Account,",
        "Greeting is too formal,Open,Riddle,QX-4,,Account,",
        "Price label once more,Open,,QX-1,,Checkout,",
      ]);
      await expectMapping(dialog, "Summary", uiText(importMessages.systemFieldTitle));
      await expectMapping(dialog, "External ID", uiText(importMessages.systemFieldExternalId));
      await expectMapping(dialog, "Area", uiText(importMessages.createMapping, { label: "Area" }));
      await expectMapping(
        dialog,
        "Where it happens",
        uiText(importMessages.createMapping, { label: "Where it happens" }),
      );
      await chooseProperty(
        dialog,
        mappingName("Where it happens"),
        uiText(importMessages.systemFieldDescription),
      );
      await expectMapping(
        dialog,
        "Where it happens",
        uiText(importMessages.systemFieldDescription),
      );

      const previewed = await preview(page, dialog);
      await expectPreview(dialog, { created: 2, duplicates: 1, invalid: 2 });
      for (const [row, message] of [
        [3, "Title is required"],
        [5, "Unknown status: Parked"],
        [6, 'Unknown issue type "Riddle", defaulted to general question'],
      ] as const) {
        await dialog
          .getByText(uiText(importMessages.rowMessage, { row, message }), { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
      await dialog
        .getByText(uiText(importMessages.newColumns, { columns: "Area" }), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readBoard(project.projectId)).toEqual(before);

      const imported = await runImport(page, dialog, 2);
      expect(imported).toEqual({ ...previewed, dryRun: false });

      const columns = await readColumns(project.projectId);
      expect(columns).toHaveLength(before.columns.length + 1);
      expect(columns.at(-1)).toMatchObject({
        key: "area",
        label: "Area",
        type: "select",
        options: [{ label: "Checkout" }, { label: "Account" }],
      });
      const [checkout, account] = columns.at(-1)!.options;
      const queries = await readProjectQueries(project.projectId);
      expect(queries).toHaveLength(3);
      expect(queries.slice(1)).toMatchObject([
        {
          title: "Price label is cut off",
          description: "On small screens, in the cart",
          status: "in_progress",
          issueType: "source_mistake",
          externalRef: "QX-1",
          assigneeUserId: translator.userId,
          values: { area: checkout!.id },
        },
        {
          title: "Greeting is too formal",
          description: "",
          status: "open",
          issueType: "general_question",
          externalRef: "QX-4",
          assigneeUserId: null,
          values: { area: account!.id },
        },
      ]);

      await button(dialog, importMessages.done).click();
      for (const { title } of queries) {
        await page
          .getByTestId("page-project-queries")
          .getByRole("link")
          .filter({ hasText: title })
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.raise.import
  it(
    "skips and counts what it already has when the same file comes again",
    async () => {
      const { page, project } = await signInWithProject();
      const rows = ["Title,External ID", "Menu label is vague,QX-10", "Tooltip is missing,QX-11"];
      let dialog = await chooseCsv(page, project, rows);
      await preview(page, dialog);
      await runImport(page, dialog, 2);
      const first = await readBoard(project.projectId);
      expect(first.queries).toHaveLength(2);

      dialog = await chooseCsv(page, project, rows);
      await preview(page, dialog);
      await expectPreview(dialog, { created: 0, duplicates: 2, invalid: 0 });
      const nothing = uiText(importMessages.importIssues, { count: 0 });
      expect(await dialog.getByRole("button", { name: nothing, exact: true }).isDisabled()).toBe(
        true,
      );
      expect(await readBoard(project.projectId)).toEqual(first);

      dialog = await chooseCsv(page, project, [...rows, "Banner is empty,QX-12"]);
      await preview(page, dialog);
      await expectPreview(dialog, { created: 1, duplicates: 2, invalid: 0 });
      expect(await runImport(page, dialog, 1)).toMatchObject({ created: 1, skippedDuplicates: 2 });
      const second = await readBoard(project.projectId);
      expect(second.queries.slice(0, 2)).toEqual(first.queries);
      expect(second.queries.map(({ externalRef }) => externalRef)).toEqual([
        "QX-10",
        "QX-11",
        "QX-12",
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.raise.import.refused
  it(
    "refuses a broken CSV, in the app and the API, and creates nothing",
    async () => {
      const { page, admin, project } = await signInWithProject();
      await addQuery(project, { title: "Asked before the import" });
      const before = await readBoard(project.projectId);

      const broken = ["Title", "Footer link is wrong", '"Header link is wrong', "Icon is missing"];
      const dialog = await chooseCsv(page, project, broken);
      await dialog
        .getByText(uiText(importMessages.parseFileFailed), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await button(dialog, importMessages.previewImport).isDisabled()).toBe(true);

      for (const content of [broken.join("\n"), "\n\n"]) {
        const answer = await requestAs(
          admin,
          "POST",
          queriesApi(project, "/import"),
          titleImport(content),
        );
        expect(answer.status, JSON.stringify(content)).toBe(400);
      }
      expect(await readBoard(project.projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.columns
  it(
    "adds columns that hold values, keep their order, and leave the built-in ones alone",
    async () => {
      const { page, admin, project } = await signInWithProject();
      const query = await addQuery(project, { title: "Button label wraps" });
      const builtIn = await readColumns(project.projectId);

      const settings = await openSettings(page, project, "issue-columns");
      const area = await addColumn(page, settings, {
        label: "Product area",
        key: "product_area",
        type: columnMessages.typeSelect,
        options: "Checkout, Account",
      });
      expect(area.response.status()).toBe(201);
      await area.dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      const contact = await addColumn(page, settings, {
        label: "Contact",
        key: "contact",
        type: columnMessages.typeText,
      });
      expect(contact.response.status()).toBe(201);
      await contact.dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });

      // A key names one column, so a second one is refused and says why.
      const again = await addColumn(page, settings, {
        label: "Other contact",
        key: "contact",
        type: columnMessages.typeText,
      });
      expect(again.response.status()).toBe(409);
      await expectFailure(page, "Another column already uses this key");
      await page.keyboard.press("Escape");
      await again.dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });

      const labels = ["Product area", "Contact"];
      await openQuery(page, project, query);
      expect(await shownColumns(page, labels)).toEqual(labels);
      const chosen = await saveQuery(page, () =>
        chooseOption(page, customField(page, "Product area").getByRole("combobox"), "Account"),
      );
      expect(chosen.ok()).toBe(true);
      const typed = await saveQuery(page, async () => {
        await customField(page, "Contact").getByRole("textbox").fill("Design team");
        await page.keyboard.press("Tab");
      });
      expect(typed.ok()).toBe(true);
      await waitUntilFreeToLeave(page);

      const reordering = await openSettings(page, project, "issue-columns");
      const moved = await saveQuery(page, () =>
        button(columnRow(reordering, "Contact"), columnMessages.moveUp).click(),
      );
      expect(moved.ok()).toBe(true);
      await waitForDone(page, doneMarkMessages.saved);

      const columns = await readColumns(project.projectId);
      expect(columns.map(({ key }) => key)).toEqual([
        ...builtIn.map(({ key }) => key),
        "contact",
        "product_area",
      ]);
      const account = columns.at(-1)!.options.find(({ label }) => label === "Account");
      const values = { product_area: account!.id, contact: "Design team" };
      expect(await readProjectQueries(project.projectId)).toMatchObject([{ values }]);

      await openQuery(page, project, query);
      expect(await shownColumns(page, labels)).toEqual(["Contact", "Product area"]);
      await customField(page, "Product area")
        .getByRole("combobox")
        .getByText("Account", { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await customField(page, "Contact").getByRole("textbox").inputValue()).toBe(
        "Design team",
      );

      const columnSettings = await openSettings(page, project, "issue-columns");
      // The button is there for a column of the project's own, so its absence means something.
      expect(
        await button(columnRow(columnSettings, "Contact"), columnMessages.delete).count(),
      ).toBe(1);
      for (const { id, key, label } of builtIn) {
        const row = columnRow(columnSettings, label);
        expect(await row.count(), key).toBe(1);
        expect(await button(row, columnMessages.delete).count(), key).toBe(0);
        const refused = await requestAs(admin, "DELETE", queriesApi(project, `/columns/${id}`));
        expect(refused.status, key).toBe(400);
      }
      expect(await readColumns(project.projectId)).toEqual(columns);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.raise.template
  it(
    "starts a new query from the project's template and person, until they lose access",
    async () => {
      const { page, project, add } = await signInWithProject();
      const translator = await add("translator", "Tomas");
      const template = issueSheetTemplateMessages.sourceMistakeLabel;

      const settings = await openSettings(page, project, "issue-templates");
      await chooseOption(
        page,
        settings.getByRole("combobox", {
          name: uiText(templateMessages.defaultTemplateLabel),
          exact: true,
        }),
        uiText(template),
      );
      await templateAssignee(settings, template).click();
      await assigneeOption(page, translator).click();
      const saved = await saveQuery(page, () =>
        button(settings, templateMessages.saveButton).click(),
      );
      expect(saved.status()).toBe(200);
      await waitForDone(page, doneMarkMessages.saved);

      const dialog = await openNewQuery(page, project, template);
      await expectAssignee(dialog, translator.displayName);
      await submitNewQuery(dialog, "Source has a typo");
      expect(await readProjectQueries(project.projectId)).toMatchObject([
        {
          title: "Source has a typo",
          templateKey: "tpl_source_mistake",
          issueType: "source_mistake",
          assigneeUserId: translator.userId,
          values: { priority: "P1" },
        },
      ]);

      // They now belong to a team that does not have this project.
      await moveToTeam(translator.userId, await createTeam(project.organizationId, "Elsewhere"));
      const stale = await openSettings(page, project, "issue-templates");
      await stale
        .getByText(uiText(templateMessages.staleAssigneeBadge), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const next = await openNewQuery(page, project, template);
      await expectAssignee(next, uiText(issueAssigneePickerMessages.unassigned));
      await submitNewQuery(next, "Source has two typos");
      expect((await readProjectQueries(project.projectId))[1]).toMatchObject({
        title: "Source has two typos",
        templateKey: "tpl_source_mistake",
        assigneeUserId: null,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.roles
  it(
    "keeps imports, columns and templates from people whose role does not include them",
    async () => {
      const { page, project, add } = await signInWithProject();
      const member = await add("member", "Mara");
      const translator = await add("translator", "Timo");
      await addQuery(project, { title: "Label is unclear" });
      const before = await readBoard(project.projectId);
      const custom = before.columns[0]!;

      const changes = [
        ["POST", "/columns", { key: "area", label: "Area", type: "text" }],
        ["PATCH", `/columns/${custom.id}`, { label: "Renamed" }],
        ["PUT", "/columns/order", { columnIds: before.columns.map(({ id }) => id).toReversed() }],
        ["DELETE", `/columns/${custom.id}`, undefined],
        [
          "PUT",
          "/template-config",
          { defaultTemplateKey: "tpl_source_mistake", assigneeByTemplate: {} },
        ],
      ] as const;
      for (const person of [member, translator]) {
        await switchTo(page, person);
        for (const section of ["issue-columns", "issue-templates"] as const) {
          const settings = await openSettings(page, project, section);
          for (const message of [
            columnMessages.addColumn,
            columnMessages.rename,
            templateMessages.saveButton,
          ]) {
            expect(await button(settings, message).count(), uiText(message)).toBe(0);
          }
        }
        for (const [method, path, body] of changes) {
          const answer = await requestAs(person, method, queriesApi(project, path), body);
          expect(answer.status, `${person.displayName} ${method} ${path}`).toBe(403);
        }
      }

      await switchTo(page, member);
      const queries = await openProjectQueries(page, project);
      await queries
        .getByRole("link")
        .filter({ hasText: "Label is unclear" })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await button(queries, issueSheetImportMenuMessages.import).count()).toBe(0);
      const refused = await requestAs(
        member,
        "POST",
        queriesApi(project, "/import"),
        titleImport(NO_EXTERNAL_ID_CSV),
      );
      expect(refused.status).toBe(403);
      expect(await readBoard(project.projectId)).toEqual(before);
      const config = await requestAs(member, "GET", queriesApi(project, "/template-config"));
      expect(config.body).toEqual({
        templateConfig: { defaultTemplateKey: null, assigneeByTemplate: [] },
      });

      // Translators may add queries, so they may import them.
      const accepted = await requestAs(
        translator,
        "POST",
        queriesApi(project, "/import"),
        titleImport(NO_EXTERNAL_ID_CSV),
      );
      expect(accepted.status).toBe(201);
      expect(await readProjectQueries(project.projectId)).toHaveLength(2);
    },
    TEST_TIMEOUT_MS,
  );
});
