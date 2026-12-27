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
 * The workspace's own fields: a manager adds them in the settings, people fill them in on a job, in
 * the table of jobs and when they create a job or a project. A translator reads them only.
 */
import { asc, eq, inArray } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { propertyMenuMessages } from "@/components/ui/property-menu.messages";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { db, schema } from "@/lib/database/client";
import { definingFieldsMessages } from "@/packages/custom-fields/defining-fields/defining-fields.messages";
import { fillingInFieldsMessages } from "@/packages/custom-fields/filling-in-fields/filling-in-fields.messages";
import { tableColumnsMessages } from "@/components/ui/table-columns.messages";
import { listingByFieldsMessages } from "@/packages/custom-fields/listing-by-fields/listing-by-fields.messages";
import { jobsViewSwitchMessages } from "@/packages/jobs/tracking-jobs/jobs-view-switch.messages";
import { projectDialogMessages } from "@/packages/projects/editing-projects/project-dialog.messages";
import { projectsPageViewMessages } from "@/packages/projects/tracking-projects/projects-page-view.messages";

import { organizationPath, organizationProjectsPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openDialog,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { seedSourceFile } from "../helpers/content-editor-fixture";
import { fillTitle, pickLocales } from "../helpers/create-job-dialog";
import { deleteDialog } from "../helpers/delete-dialog";
import { waitForDone } from "../helpers/done-mark";
import { toggleFilter } from "../helpers/filter-menu";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  openJobPage,
  openJobPageWithAuthorization,
  seedJobChain,
} from "../helpers/job-page-fixture";
import {
  addTeammate,
  openCreateJobDialog,
  readJobs,
  submitCreateJob,
  switchTo,
} from "../helpers/job-template-fixture";
import { provisionJobsListFixture } from "../helpers/jobs-list-fixture";
import { localIds } from "../helpers/library-fixture";
import { orgRequest } from "../helpers/members";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;
const SAVED = { timeout: 30_000, interval: 500 };

function button(scope: Page | Locator, message: Parameters<typeof uiText>[0]) {
  return scope.getByRole("button", { name: uiText(message), exact: true });
}

/** Adds fields to a workspace, for tests that are about using them. */
async function seedFields(
  organizationId: string,
  fields: readonly {
    name: string;
    type: "text" | "number" | "single_select";
    required?: boolean;
    usedOn: "job" | "project" | "both";
    choices?: readonly string[];
  }[],
) {
  const seeded = [];
  for (const [position, field] of fields.entries()) {
    const [row] = await db
      .insert(schema.customFields)
      .values({
        organizationId,
        key: field.name.toLowerCase().replaceAll(" ", "_"),
        name: field.name,
        type: field.type,
        required: field.required ?? false,
        usedOnJobs: field.usedOn !== "project",
        usedOnProjects: field.usedOn !== "job",
        position,
      })
      .returning();
    const options = field.choices
      ? await db
          .insert(schema.customFieldOptions)
          .values(
            field.choices.map((value, index) => ({ fieldId: row!.id, value, position: index })),
          )
          .returning()
      : [];
    seeded.push({
      id: row!.id,
      name: field.name,
      option: (value: string) => options.find((option) => option.value === value)!.id,
    });
  }
  return seeded;
}

async function readJobValues(jobIds: readonly string[]) {
  const rows = await db
    .select()
    .from(schema.jobCustomFieldValues)
    .where(inArray(schema.jobCustomFieldValues.jobId, [...jobIds]));
  return rows.map(({ jobId, fieldId, value }) => ({ jobId, fieldId, value }));
}

async function openTable(page: Page, scope: Page | Locator, label: string) {
  const view = scope.getByRole("radio", { name: label, exact: true });
  await view.click({ timeout: UI_TIMEOUT_MS });
}

/** The row of a job or project in the table, by the name people read. */
function tableRow(page: Page, name: string) {
  return page
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader").filter({ hasText: name }) });
}

async function chooseFromColumn(page: Page, field: string, action: Parameters<typeof uiText>[0]) {
  await page
    .getByRole("columnheader", { name: field })
    .getByRole("button", {
      name: uiText(tableColumnsMessages.columnMenu, { name: field }),
      exact: true,
    })
    .click();
  await page.getByRole("menuitem", { name: uiText(action), exact: true }).click();
}

/** Picks a choice in a form that asks for the fields, such as New job. */
async function chooseInForm(page: Page, dialog: Locator, field: string, choice: string) {
  await dialog.getByRole("button", { name: `${field}:` }).click();
  await page.getByRole("option", { name: choice, exact: true }).click();
}

describe("the workspace's own fields", () => {
  useE2eBrowser();

  // @journey manage.fields > manage.fields.fill > manage.fields.refused
  it(
    "adds a field with choices, fills it in on a job, deletes it, and shows it to a translator to read",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Own fields E2E");
      const translator = await addTeammate(admin, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Translator",
      });
      const file = await seedSourceFile(project, "app.json", [
        { key: "fields.title", sourceText: "Fields title" },
      ]);
      const [jobId] = await seedJobChain(project, {
        createdByUserId: project.userId,
        keyIds: Object.values(file.keyIds),
        steps: [
          {
            kind: "task",
            status: "waiting_for_review",
            ownerUserId: translator.userId,
            title: "Launch strings",
          },
        ],
      });

      // A field with two choices, asked for on every job.
      const settings = organizationPath(admin.organizationSlug, "/settings/custom-fields");
      await openPage(page, settings, "page-custom-fields");
      await waitForSettledPage(page);
      await button(page, definingFieldsMessages.addField).first().click();
      const dialog = page.getByRole("dialog", { name: uiText(definingFieldsMessages.newTitle) });
      await dialog
        .getByRole("textbox", { name: uiText(definingFieldsMessages.name), exact: true })
        .fill("Client");
      await dialog
        .getByRole("combobox", { name: uiText(definingFieldsMessages.type), exact: true })
        .click();
      await page
        .getByRole("option", { name: uiText(definingFieldsMessages.typeOneChoice), exact: true })
        .click();
      const choice = (position: number) =>
        dialog.getByRole("textbox", {
          name: uiText(definingFieldsMessages.choiceNumber, { position }),
          exact: true,
        });
      await choice(1).fill("Northwind");
      await choice(1).press("Enter");
      await choice(2).fill("Bluebird Travel");
      await dialog
        .getByRole("checkbox", { name: uiText(definingFieldsMessages.requiredHelp) })
        .check();
      await button(dialog, definingFieldsMessages.addField).click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await waitForDone(page, doneMarkMessages.added);

      const [field] = await db
        .select()
        .from(schema.customFields)
        .where(eq(schema.customFields.organizationId, project.organizationId));
      expect(field).toMatchObject({
        key: "client",
        name: "Client",
        type: "single_select",
        required: true,
        usedOnJobs: true,
      });
      const options = await db
        .select({ id: schema.customFieldOptions.id, value: schema.customFieldOptions.value })
        .from(schema.customFieldOptions)
        .where(eq(schema.customFieldOptions.fieldId, field!.id))
        .orderBy(asc(schema.customFieldOptions.position));
      expect(options.map(({ value }) => value)).toEqual(["Northwind", "Bluebird Travel"]);

      // The job says that it is missing, until the manager fills it in.
      await openJobPage(page, project, jobId!);
      const missing = page.getByText(
        uiText(fillingInFieldsMessages.oneMissing, { name: "Client" }),
      );
      await missing.waitFor({ timeout: UI_TIMEOUT_MS });
      const details = page.locator("section").filter({
        has: page.getByRole("heading", {
          name: uiText(fillingInFieldsMessages.jobDetails),
          exact: true,
        }),
      });
      await button(details, fillingInFieldsMessages.edit).click();
      const form = page.getByRole("dialog", { name: uiText(fillingInFieldsMessages.editJob) });
      await button(form, fillingInFieldsMessages.save).click();
      await form.getByText(uiText(fillingInFieldsMessages.chooseOne)).waitFor();
      await chooseInForm(page, form, "Client", "Northwind");
      await button(form, fillingInFieldsMessages.save).click();
      await form.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await details.getByText("Northwind", { exact: true }).waitFor();
      await missing.waitFor({ state: "hidden" });
      const northwind = { jobId, fieldId: field!.id, value: options[0]!.id };
      expect(await readJobValues([jobId!])).toEqual([northwind]);

      // The translator reads it. Neither the page nor go-svc lets them change it.
      await switchTo(page, translator);
      const authorization = await openJobPageWithAuthorization(page, project, jobId!);
      await details.getByText("Northwind", { exact: true }).waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await button(details, fillingInFieldsMessages.edit).count()).toBe(0);
      const refusals = [
        ["POST", "/custom-fields", { name: "Mine", type: "text", usedOn: ["job"] }],
        [
          "PUT",
          "/custom-field-values",
          { target: "job", ids: [jobId], customFields: { [field!.id]: options[1]!.id } },
        ],
      ] as const;
      for (const [method, path, body] of refusals) {
        const answer = await orgRequest(authorization, admin.organizationSlug, method, path, body);
        expect(answer.status, path).toBe(403);
      }
      expect(await readJobValues([jobId!])).toEqual([northwind]);

      // Deleting it says how many jobs lose a value, and takes the values with it.
      await loginAsIdentity(page, admin);
      await openPage(page, settings, "page-custom-fields");
      await waitForSettledPage(page);
      await page
        .getByRole("button", {
          name: uiText(definingFieldsMessages.deleteNamed, { name: "Client" }),
          exact: true,
        })
        .click();
      const question = deleteDialog(page, {
        title: uiText(definingFieldsMessages.deleteTitle, { name: "Client" }),
        confirm: uiText(definingFieldsMessages.deleteField),
      });
      await question.dialog
        .getByText(uiText(definingFieldsMessages.deleteFromJobs, { jobs: 1 }))
        .waitFor({ timeout: UI_TIMEOUT_MS });
      await question.confirm.click();
      await question.dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await readJobValues([jobId!])).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.fields.table
  it(
    "fills in, sorts, groups and filters the table of jobs by a field, and sets several jobs at once",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const world = await provisionJobsListFixture(admin);
      const { organizationId } = await localIds(admin);
      const [client, budget] = await seedFields(organizationId, [
        {
          name: "Client",
          type: "single_select",
          usedOn: "job",
          choices: ["Northwind", "Bluebird Travel"],
        },
        { name: "Budget", type: "number", usedOn: "job" },
      ]);
      const [first, second, third] = world.jobs;
      const jobsPath = organizationPath(admin.organizationSlug, "/jobs");
      await openPage(page, jobsPath, "page-jobs");
      await waitForSettledPage(page);
      await openTable(page, page, uiText(jobsViewSwitchMessages.viewModeTable));

      // A number in the cell: Enter saves it.
      for (const [job, amount] of [
        [first!, "250"],
        [second!, "1,200"],
      ] as const) {
        const row = tableRow(page, job.title);
        await row.getByRole("button", { name: "Budget:" }).click({ timeout: UI_TIMEOUT_MS });
        const input = row.getByRole("textbox", { name: "Budget", exact: true });
        await input.fill(amount);
        await input.press("Enter");
        await row.getByRole("button", { name: `Budget: ${amount}` }).waitFor();
      }

      // Three rows get the same client from the bar of selected rows.
      for (const job of [first!, second!, third!]) {
        await tableRow(page, job.title).getByRole("checkbox").click();
      }
      await button(page, listingByFieldsMessages.setField).click();
      await page.getByRole("menuitem", { name: "Client", exact: true }).click();
      await page.getByRole("menuitem", { name: "Northwind", exact: true }).click();
      await vi.waitFor(async () => {
        const values = await readJobValues([first!.id, second!.id, third!.id]);
        expect(values).toHaveLength(5);
        expect(values).toContainEqual({ jobId: second!.id, fieldId: budget!.id, value: 1200 });
        expect(
          values
            .filter(({ value }) => value === client!.option("Northwind"))
            .map(({ jobId }) => jobId),
        ).toEqual(expect.arrayContaining([first!.id, second!.id, third!.id]));
      }, SAVED);

      // The largest budget comes first, and jobs without one last. A reload keeps it.
      await page.getByRole("button", { name: "Budget", exact: true }).click();
      const names = page.getByRole("rowheader");
      const firstNames = async () => (await names.allTextContents()).slice(0, 2);
      const sorted = [
        expect.stringContaining(second!.title),
        expect.stringContaining(first!.title),
      ];
      await expect.poll(firstNames, { timeout: UI_TIMEOUT_MS }).toEqual(sorted);
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect.poll(firstNames, { timeout: UI_TIMEOUT_MS }).toEqual(sorted);

      // Groups by client, then only the jobs without one.
      await chooseFromColumn(page, "Client", listingByFieldsMessages.groupByThis);
      await page
        .getByRole("row")
        .filter({ hasText: uiText(listingByFieldsMessages.noGroupValue, { name: "Client" }) })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      await toggleFilter(page, "Client", uiText(listingByFieldsMessages.noValue));
      await tableRow(page, first!.title).waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await expect.poll(() => names.count()).toBe(world.jobs.length - 3);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.fields > project.create.fields
  it(
    "asks for the required fields of a new project and a new job, which starts with the project's values",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const { organizationId } = await localIds(admin);
      const [client, order] = await seedFields(organizationId, [
        {
          name: "Client",
          type: "single_select",
          required: true,
          usedOn: "both",
          choices: ["Northwind", "Bluebird Travel"],
        },
        { name: "PO number", type: "text", required: true, usedOn: "job" },
      ]);

      // A project is not created without its client. PO numbers are for jobs only.
      await openPage(page, organizationProjectsPath(admin.organizationSlug), "page-projects");
      await waitForSettledPage(page);
      const dialog = await openDialog(
        page,
        page.getByRole("button", {
          name: uiText(projectsPageViewMessages.createProject),
          exact: true,
        }),
        uiText(projectsPageViewMessages.createProjectTitle),
      );
      await dialog
        .getByRole("textbox", { name: uiText(projectDialogMessages.nameLabel) })
        .fill("Spring launch");
      await button(dialog, projectDialogMessages.createProject).click();
      await dialog.getByText(uiText(fillingInFieldsMessages.chooseOne)).waitFor();
      expect(await dialog.getByText("PO number").count()).toBe(0);
      await chooseInForm(page, dialog, "Client", "Bluebird Travel");
      await button(dialog, projectDialogMessages.createProject).click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });

      const [created] = await db
        .select({ id: schema.projects.id })
        .from(schema.projects)
        .where(eq(schema.projects.organizationId, organizationId));
      const projectId = created!.id;
      const projectValues = await db
        .select()
        .from(schema.projectCustomFieldValues)
        .where(eq(schema.projectCustomFieldValues.projectId, projectId));
      expect(projectValues.map(({ fieldId, value }) => ({ fieldId, value }))).toEqual([
        { fieldId: client!.id, value: client!.option("Bluebird Travel") },
      ]);

      // A new job has the project's client already, and still needs its own PO number.
      const { userId } = await localIds(admin);
      const project = {
        organizationId,
        organizationSlug: admin.organizationSlug,
        projectId,
        userId,
      } as NativeProjectFixture;
      await seedSourceFile(project, "app.json", [{ key: "a.title", sourceText: "Title" }]);
      const newJob = await openCreateJobDialog(page, project, ["app.json"]);
      await fillTitle(newJob, "Spring texts");
      await pickLocales(page, newJob, ["fr-FR"]);
      await submitCreateJob(newJob);
      await newJob.getByText(uiText(fillingInFieldsMessages.fillIn)).waitFor();
      expect(await readJobs(projectId)).toEqual([]);
      await newJob.getByRole("textbox", { name: "PO number", exact: true }).fill("PO-7");
      await submitCreateJob(newJob);
      await newJob.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      const jobs = await readJobs(projectId);
      expect(jobs).toHaveLength(1);
      await vi.waitFor(async () => {
        const values = await readJobValues(jobs.map(({ id }) => id));
        expect(values).toHaveLength(2);
        expect(values).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              fieldId: client!.id,
              value: client!.option("Bluebird Travel"),
            }),
            expect.objectContaining({ fieldId: order!.id, value: "PO-7" }),
          ]),
        );
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.edit.fields.table
  it(
    "fills in a choice in the table of projects, and adds one that is missing",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Own fields table E2E");
      const [client] = await seedFields(project.organizationId, [
        { name: "Client", type: "single_select", usedOn: "project", choices: ["Northwind"] },
      ]);
      await openPage(page, organizationProjectsPath(admin.organizationSlug), "page-projects");
      await waitForSettledPage(page);
      await openTable(page, page, uiText(projectsPageViewMessages.viewTable));

      const [row] = await db
        .select({ name: schema.projects.name })
        .from(schema.projects)
        .where(eq(schema.projects.id, project.projectId));
      await tableRow(page, row!.name)
        .getByRole("button", { name: uiText(propertyMenuMessages.name, { name: "Client" }) })
        .click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByPlaceholder(uiText(fillingInFieldsMessages.searchOrAdd))
        .fill("Kestrel Bikes");
      await page
        .getByRole("option", {
          name: uiText(fillingInFieldsMessages.addChoice, { choice: "Kestrel Bikes" }),
        })
        .click();
      await tableRow(page, row!.name)
        .getByText("Kestrel Bikes")
        .waitFor({ timeout: UI_TIMEOUT_MS });
      await vi.waitFor(async () => {
        const [added] = await db
          .select()
          .from(schema.customFieldOptions)
          .where(eq(schema.customFieldOptions.value, "Kestrel Bikes"));
        const [value] = await db
          .select()
          .from(schema.projectCustomFieldValues)
          .where(eq(schema.projectCustomFieldValues.projectId, project.projectId));
        expect(added?.fieldId).toBe(client!.id);
        expect(value?.value).toBe(added?.id);
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );
});
