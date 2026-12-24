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
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { projectDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/project-dialog.messages";
import { projectLocalePickerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/project-locale-picker.messages";
import { projectsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/projects-page-content.messages";
import { projectsTableMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/projects-table.messages";
import { saveAsTemplateDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/save-as-template-dialog.messages";
import { projectTemplateDialogMessages as templateMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/project-template-dialog.messages";
import { projectTemplatesPageContentMessages as pageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/project-templates-page-content.messages";
import { db, schema } from "@/lib/database/client";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { DEFAULT_QA_POLICY } from "@/lib/qa/qa-policy";
import { DEFAULT_QA_SCORING_POLICY } from "@/lib/qa/qa-scoring";

import { organizationPath, organizationProjectsPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openDialog,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { seedSourceFile, seedStringsTask, signInMember } from "../helpers/content-editor-fixture";
import {
  attachGlossary,
  callGoSvc,
  captureGoSvcAuth,
  goSvcOrgUrl,
  type GoSvcAuth,
} from "../helpers/glossary-access-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  attachMemory,
  chooseMenuItem,
  createTeam,
  localIds,
  seedGlossary,
  seedMemory,
  setProjectTeam,
} from "../helpers/library-fixture";
import {
  countProjectContent,
  readProjectSettings,
  readTemplates,
  readTemplateSettings,
} from "../helpers/project-template-fixture";
import { chooseProperty, propertyField, toggleProperties } from "../helpers/property-menu";
import { languageOptionText, uiPattern, uiText } from "../helpers/ui-text";
import { expectFailure } from "../helpers/failure-notice";

// The roles of a template's translation memories are in translation-memory-roles.e2e.ts.

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

// go-svc writes these texts.
const NAME_TAKEN = "A project template with this name already exists";
const GLOSSARY_MISMATCH = "Every glossary must use the project's source locale";

/** Signs in a new admin with a workspace of their own. */
async function signInNewAdmin() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const { organizationId } = await localIds(owner);
  return { page, owner, organizationId, slug: owner.organizationSlug };
}

function button(scope: Page | Locator, message: MessageDescriptor) {
  return scope.getByRole("button", { name: uiText(message), exact: true });
}

function textbox(scope: Page | Locator, message: MessageDescriptor) {
  return scope.getByRole("textbox", { name: uiText(message), exact: true });
}

function localeLabel(locale: string) {
  return formatLocaleOptionLabel({ formatMessage: (message) => uiText(message) }, locale);
}

/** Picks an option of a select. */
async function chooseOption(page: Page, select: Locator, name: string) {
  await select.click();
  const option = page.getByRole("option", { name, exact: true });
  await option.click();
  await option.waitFor({ state: "hidden" });
}

async function chooseSourceLocale(page: Page, dialog: Locator, locale: string) {
  await chooseOption(
    page,
    dialog.getByRole("combobox", { name: uiText(projectLocalePickerMessages.sourceLocaleLabel) }),
    languageOptionText(locale),
  );
}

/** Adds a target language, or removes one that is chosen. */
async function toggleTargetLocale(dialog: Locator, locale: string) {
  await dialog.getByRole("button", { name: localeLabel(locale), exact: true }).click();
}

/** Picks a source language in the project dialog. The template dialog has other fields. */
function chooseProjectSource(dialog: Locator, locale: string) {
  return chooseProperty(dialog, uiText(projectDialogMessages.sourceLocaleLabel), locale);
}

/** Adds target languages in the project dialog, or removes the ones that are chosen. */
function toggleProjectTargets(dialog: Locator, locales: readonly string[]) {
  return toggleProperties(dialog, uiText(projectDialogMessages.targetLocalesLabel), locales);
}

/** go-svc's answer to the request that this click sends to `/v1/orgs/{slug}/{resource}`. */
async function saveAnswer(
  page: Page,
  method: "POST" | "PATCH" | "DELETE",
  resource: "projects" | "project-templates",
  save: Locator,
) {
  const path = new RegExp(`/v1/orgs/[^/]+/${resource}(/[^/]+)?$`);
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.request().method() === method && path.test(new URL(candidate.url()).pathname),
      { timeout: UI_TIMEOUT_MS },
    ),
    save.click(),
  ]);
  const body =
    response.status() === 204 ? {} : ((await response.json()) as Record<string, unknown>);
  return { status: response.status(), body };
}

/** Waits for a message in the corner of the page. */
async function waitForToast(page: Page, text: string) {
  await page
    .locator("[data-sonner-toast]")
    .filter({ hasText: text })
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

async function openProjects(page: Page, slug: string) {
  await openPage(page, organizationProjectsPath(slug), "page-projects");
  // Buttons and menus do nothing before the page hydrates.
  await waitForSettledPage(page);
}

/** Opens Settings → Project templates, and returns what the page calls go-svc with. */
async function openTemplates(page: Page, slug: string) {
  const auth = await captureGoSvcAuth(page, /\/project-templates$/, () =>
    openPage(page, organizationPath(slug, "/settings/project-templates"), "page-project-templates"),
  );
  await waitForSettledPage(page);
  return auth;
}

function templateRow(page: Page, name: string) {
  return page
    .getByTestId("page-project-templates")
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) });
}

/** Opens a project's menu on the Projects page, which must be open, and saves it as a template. */
async function openSaveAsTemplate(page: Page, projectName: string) {
  await chooseMenuItem(
    page,
    page.getByRole("button", {
      name: uiText(projectsTableMessages.actionsForProject, { projectName }),
      exact: true,
    }),
    uiText(projectsTableMessages.saveAsTemplate),
  );
  const dialog = page.getByRole("dialog", { name: uiText(saveAsTemplateDialogMessages.title) });
  await dialog.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return dialog;
}

/** Opens the project dialog on the Projects page and picks a template in it. */
async function openProjectDialog(page: Page, slug: string, templateName: string) {
  await openProjects(page, slug);
  const dialog = await openDialog(
    page,
    button(page, projectsPageContentMessages.createProject),
    uiText(projectsPageContentMessages.createProjectTitle),
  );
  const label = uiText(projectDialogMessages.templateLabel);
  const picker = propertyField(dialog, label);
  await picker.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(await picker.innerText()).toContain(uiText(projectDialogMessages.blankProject));
  await chooseProperty(dialog, label, templateName);
  // The name, not the template's ID.
  await expect.poll(() => picker.innerText(), { timeout: UI_TIMEOUT_MS }).toContain(templateName);
  return dialog;
}

/** Saves the project dialog under this name and returns the new project's ID. */
async function saveNewProject(page: Page, dialog: Locator, name: string) {
  await textbox(dialog, projectDialogMessages.nameLabel).fill(name);
  const answer = await saveAnswer(
    page,
    "POST",
    "projects",
    button(dialog, projectDialogMessages.createProject),
  );
  expect(answer.status, JSON.stringify(answer.body)).toBe(201);
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
  return (answer.body.project as { id: string }).id;
}

async function createProjectFromTemplate(
  page: Page,
  slug: string,
  templateName: string,
  name: string,
) {
  return saveNewProject(page, await openProjectDialog(page, slug, templateName), name);
}

/** Calls go-svc as a signed-in person and parses the answer. */
async function request(
  auth: GoSvcAuth,
  slug: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  segments: string[],
  body?: unknown,
) {
  const { status, text } = await callGoSvc(
    auth,
    method,
    goSvcOrgUrl(auth, slug, ...segments),
    body,
  );
  return { status, body: (text ? JSON.parse(text) : {}) as Record<string, unknown> };
}

/** Creates a template from English to French, with these fields, and returns its ID. */
async function createTemplate(auth: GoSvcAuth, slug: string, fields: Record<string, unknown>) {
  const answer = await request(auth, slug, "POST", ["project-templates"], {
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
    ...fields,
  });
  expect(answer.status, JSON.stringify(answer.body)).toBe(201);
  return (answer.body.projectTemplate as { id: string }).id;
}

/** The names of a workspace's projects and translation memories, sorted. */
async function readWorkspaceNames(organizationId: string) {
  const projects = await db
    .select({ name: schema.projects.name })
    .from(schema.projects)
    .where(eq(schema.projects.organizationId, organizationId));
  const memories = await db
    .select({ name: schema.memories.name })
    .from(schema.memories)
    .where(eq(schema.memories.organizationId, organizationId));
  return {
    projects: projects.map(({ name }) => name).sort(),
    memories: memories.map(({ name }) => name).sort(),
  };
}

/** The translation memories of a project, by name, and whether it writes to them. */
async function readProjectMemories(projectId: string) {
  return db
    .select({ name: schema.memories.name, writable: schema.projectMemories.writable })
    .from(schema.projectMemories)
    .innerJoin(schema.memories, eq(schema.memories.id, schema.projectMemories.memoryId))
    .where(eq(schema.projectMemories.projectId, projectId));
}

describe("project templates", () => {
  useE2eBrowser();

  // @journey project.template
  it(
    "saves a project as a template and gives its settings, not its content, to a new project",
    async () => {
      const { page, owner, organizationId, slug } = await signInNewAdmin();
      const project = await provisionNativeProjectFixture(owner, "Template source E2E", {
        sourceLocale: "en-US",
        targetLocales: ["ja-JP", "fr-FR"],
      });
      const teamId = await createTeam(organizationId, "Template team");
      await setProjectTeam(project.projectId, teamId);
      const glossary = await seedGlossary(organizationId);
      await attachGlossary(project, glossary.id);
      const memory = await seedMemory(organizationId);
      await attachMemory(project, memory.id, { writable: true });
      // Every value differs from what a blank project starts with.
      const settings = {
        description: "Checkout and account pages",
        translationContext: "Formal tone. Never translate the brand name.",
        automaticallyGroupIdenticalStrings: true,
        sourceTextEditable: true,
        approvedTranslationsOnSourceChange: "stay_approved" as const,
        deliveryRequirement: "two_reviews" as const,
        pretranslationMemoryThreshold: 85,
        pretranslationConfirmExactMatches: true,
        pretranslationLockExactMatches: true,
        pretranslationAiFill: false,
        pretranslationStrictTerminology: true,
        qaCheckPolicy: {
          ...DEFAULT_QA_POLICY,
          numbers_mismatch: { enabled: true, severity: "error" as const, dismissible: false },
          spelling: { enabled: false, severity: "warning" as const },
        },
        qaScoringPolicy: { ...DEFAULT_QA_SCORING_POLICY, enabled: true, passThreshold: 88 },
        placeholderPatterns: ["%[a-z]+%", "\\[\\[\\w+\\]\\]"],
      };
      await db
        .update(schema.projects)
        .set(settings)
        .where(eq(schema.projects.id, project.projectId));
      const file = await seedSourceFile(project, "locales/app.json", [
        { key: "home.hello", sourceText: "Hello", text: "Bonjour" },
      ]);
      await seedStringsTask(project, {
        ownerUserId: project.userId,
        keyIds: Object.values(file.keyIds),
      });
      expect(await countProjectContent(project.projectId)).toEqual({
        files: 1,
        strings: 1,
        jobs: 1,
      });

      await openProjects(page, slug);
      const dialog = await openSaveAsTemplate(page, project.projectName);
      const nameField = textbox(dialog, saveAsTemplateDialogMessages.nameLabel);
      expect(await nameField.inputValue()).toBe(project.projectName);
      const templateName = `Storefront template ${Date.now()}`;
      await nameField.fill(templateName);
      const saved = await saveAnswer(
        page,
        "POST",
        "project-templates",
        button(dialog, saveAsTemplateDialogMessages.save),
      );
      expect(saved.status, JSON.stringify(saved.body)).toBe(201);
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await waitForToast(page, uiText(projectsPageContentMessages.templateSaved));

      const templates = await readTemplates(organizationId);
      expect(templates.map(({ name }) => name)).toEqual([templateName]);
      const template = await readTemplateSettings(templates[0]!.id);
      expect(template).toMatchObject({
        ...settings,
        sourceLocale: "en-US",
        targetLocales: ["ja-JP", "fr-FR"],
        teamId,
        memoryIds: [memory.id],
        glossaryIds: [glossary.id],
      });

      const createdId = await createProjectFromTemplate(
        page,
        slug,
        templateName,
        `From saved template ${Date.now()}`,
      );
      expect(await readProjectSettings(createdId)).toEqual(template);
      expect(await countProjectContent(createdId)).toEqual({ files: 0, strings: 0, jobs: 0 });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.copy > project.copy.people
  it(
    "copies a project's settings and people, not its content, and leaves people out when asked",
    async () => {
      const { page, owner, organizationId, slug } = await signInNewAdmin();
      const project = await provisionNativeProjectFixture(owner, "Copied E2E", {
        sourceLocale: "en-US",
        targetLocales: ["fr-FR", "de-DE"],
      });
      const teamId = await createTeam(organizationId, "Copy team");
      await setProjectTeam(project.projectId, teamId);
      const memory = await seedMemory(organizationId);
      await attachMemory(project, memory.id, { writable: true });
      await db
        .update(schema.projects)
        .set({
          description: "Checkout",
          deliveryRequirement: "approved",
          qaScanCadence: "daily",
          qaCheckPolicy: {
            ...DEFAULT_QA_POLICY,
            custom_check: {
              enabled: true,
              severity: "error",
              rules: [{ id: "names", name: "No rivals", kind: "forbidden", pattern: "globex" }],
            },
          },
          qaScoringPolicy: { ...DEFAULT_QA_SCORING_POLICY, passThreshold: 88 },
        })
        .where(eq(schema.projects.id, project.projectId));
      const guests = await createTeam(organizationId, "Copy guests");
      await db.insert(schema.projectAccessGrants).values({
        organizationId,
        projectId: project.projectId,
        teamId: guests,
        role: "reviewer",
        locales: ["fr-FR"],
      });
      await seedSourceFile(project, "locales/app.json", [
        { key: "home.hello", sourceText: "Hello", text: "Bonjour" },
      ]);

      const openCopy = async () => {
        await openProjects(page, slug);
        await chooseMenuItem(
          page,
          page.getByRole("button", {
            name: uiText(projectsTableMessages.actionsForProject, {
              projectName: project.projectName,
            }),
            exact: true,
          }),
          uiText(projectsTableMessages.copyProject),
        );
        const dialog = page.getByRole("dialog", {
          name: uiText(projectsPageContentMessages.copyProjectTitle),
        });
        await dialog.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        return dialog;
      };
      const people = (dialog: Locator) =>
        dialog.getByRole("checkbox", { name: uiText(projectDialogMessages.copyAccessLabel) });
      const readGrants = (projectId: string) =>
        db
          .select({
            teamId: schema.projectAccessGrants.teamId,
            role: schema.projectAccessGrants.role,
            locales: schema.projectAccessGrants.locales,
          })
          .from(schema.projectAccessGrants)
          .where(eq(schema.projectAccessGrants.projectId, projectId));

      let dialog = await openCopy();
      expect(await textbox(dialog, projectDialogMessages.nameLabel).inputValue()).toBe(
        uiText(projectsPageContentMessages.copyProjectName, { projectName: project.projectName }),
      );
      expect(await people(dialog).isChecked()).toBe(true);
      const copyId = await saveNewProject(page, dialog, `Copy with people ${Date.now()}`);
      await waitForToast(page, uiText(projectsPageContentMessages.projectCopied));

      const settings = await readProjectSettings(copyId);
      expect(settings).toEqual(await readProjectSettings(project.projectId));
      expect(settings).toMatchObject({ teamId, memoryIds: [memory.id], description: "Checkout" });
      const [copy] = await db
        .select({ qaScanCadence: schema.projects.qaScanCadence })
        .from(schema.projects)
        .where(eq(schema.projects.id, copyId));
      expect(copy!.qaScanCadence).toBe("daily");
      expect(await countProjectContent(copyId)).toEqual({ files: 0, strings: 0, jobs: 0 });
      expect(await readGrants(copyId)).toEqual([
        { teamId: guests, role: "reviewer", locales: ["fr-FR"] },
      ]);

      dialog = await openCopy();
      await people(dialog).click();
      await toggleProjectTargets(dialog, ["de-DE"]);
      const privateId = await saveNewProject(page, dialog, `Copy without people ${Date.now()}`);
      expect(await readGrants(privateId)).toEqual([]);
      expect(await readProjectSettings(privateId)).toMatchObject({ targetLocales: ["fr-FR"] });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.template.edit
  it(
    "creates, edits and deletes a template in settings without changing the projects made from it",
    async () => {
      const { page, owner, organizationId, slug } = await signInNewAdmin();
      // Holds the QA settings a project has when nothing else was chosen.
      const blank = await provisionNativeProjectFixture(owner, "Blank E2E");
      const { qaCheckPolicy, qaScoringPolicy } = await readProjectSettings(blank.projectId);
      const teamName = "Mobile team";
      const teamId = await createTeam(organizationId, teamName);
      const firstName = `Mobile template ${Date.now()}`;
      const editedName = `${firstName} edited`;

      await openTemplates(page, slug);
      let dialog = await openDialog(
        page,
        button(page, pageMessages.addButton),
        uiText(templateMessages.createTitle),
      );
      await textbox(dialog, templateMessages.nameLabel).fill(firstName);
      await chooseSourceLocale(page, dialog, "en-GB");
      await toggleTargetLocale(dialog, "it-IT");
      await textbox(dialog, templateMessages.projectDescriptionLabel).fill("Mobile app");
      await textbox(dialog, templateMessages.translationContextLabel).fill("Short labels");
      const created = await saveAnswer(
        page,
        "POST",
        "project-templates",
        button(dialog, templateMessages.save),
      );
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      const templateId = (await readTemplates(organizationId))[0]!.id;

      const editTemplate = async (name: string) =>
        openDialog(
          page,
          button(templateRow(page, name), pageMessages.edit),
          uiText(templateMessages.editTitle),
        );
      const saveEdit = async () => {
        const answer = await saveAnswer(
          page,
          "PATCH",
          "project-templates",
          button(dialog, templateMessages.save),
        );
        expect(answer.status, JSON.stringify(answer.body)).toBe(200);
        await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      };

      dialog = await editTemplate(firstName);
      await textbox(dialog, templateMessages.nameLabel).fill(editedName);
      await toggleTargetLocale(dialog, "de-DE");
      await chooseOption(
        page,
        dialog.getByRole("combobox", { name: uiText(templateMessages.teamLabel), exact: true }),
        teamName,
      );
      await textbox(dialog, templateMessages.translationContextLabel).fill("Informal tone");
      await dialog
        .getByRole("switch", { name: uiText(templateMessages.sourceTextEditableLabel) })
        .click();
      await textbox(dialog, templateMessages.placeholderPatternsLabel).fill("%[a-z]+%");
      await saveEdit();
      await templateRow(page, editedName).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await templateRow(page, firstName).count()).toBe(0);

      const template = await readTemplateSettings(templateId);
      expect(template).toMatchObject({
        description: "Mobile app",
        translationContext: "Informal tone",
        sourceLocale: "en-GB",
        targetLocales: ["de-DE", "it-IT"],
        teamId,
        sourceTextEditable: true,
        approvedTranslationsOnSourceChange: "needs_review",
        placeholderPatterns: ["%[a-z]+%"],
        qaCheckPolicy: null,
        qaScoringPolicy: null,
      });

      const projectName = `From edited template ${Date.now()}`;
      const projectId = await createProjectFromTemplate(page, slug, editedName, projectName);
      const project = await readProjectSettings(projectId);
      expect(project).toEqual({
        ...template,
        qaCheckPolicy,
        qaScoringPolicy,
        // The template has no memory, so the project got one of its own.
        memoryIds: [expect.any(String)],
      });
      expect(await readProjectMemories(projectId)).toEqual([{ name: projectName, writable: true }]);

      // Neither a later edit nor deleting the template reaches the project.
      await openTemplates(page, slug);
      dialog = await editTemplate(editedName);
      await toggleTargetLocale(dialog, "it-IT");
      await textbox(dialog, templateMessages.projectDescriptionLabel).fill("Changed later");
      await textbox(dialog, templateMessages.translationContextLabel).fill("Changed later");
      await saveEdit();
      expect(await readTemplateSettings(templateId)).toMatchObject({
        description: "Changed later",
        targetLocales: ["de-DE"],
      });
      expect(await readProjectSettings(projectId)).toEqual(project);

      await templateRow(page, editedName)
        .getByRole("button", { name: uiText(pageMessages.deleteLabel, { name: editedName }) })
        .click();
      const confirm = page.getByRole("alertdialog", { name: uiPattern(pageMessages.deleteTitle) });
      expect(
        await saveAnswer(
          page,
          "DELETE",
          "project-templates",
          button(confirm, pageMessages.deleteConfirm),
        ),
      ).toEqual({ status: 204, body: {} });
      await templateRow(page, editedName).waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await readTemplates(organizationId)).toEqual([]);
      expect(await readProjectSettings(projectId)).toEqual(project);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.template.edit
  it(
    "refuses a template name that is in use",
    async () => {
      const { page, owner, organizationId, slug } = await signInNewAdmin();
      const project = await provisionNativeProjectFixture(owner, "Same name E2E");
      const auth = await openTemplates(page, slug);
      const taken = `Taken template ${Date.now()}`;
      await createTemplate(auth, slug, { name: taken });
      const otherId = await createTemplate(auth, slug, { name: `${taken} 2` });

      await openProjects(page, slug);
      const dialog = await openSaveAsTemplate(page, project.projectName);
      await textbox(dialog, saveAsTemplateDialogMessages.nameLabel).fill(taken);
      expect(
        await saveAnswer(
          page,
          "POST",
          "project-templates",
          button(dialog, saveAsTemplateDialogMessages.save),
        ),
      ).toMatchObject({ status: 409, body: { error: "project_template_name_taken" } });
      await expectFailure(page, NAME_TAKEN);
      // The dialog stays open, so the person can pick another name.
      expect(await dialog.isVisible()).toBe(true);

      expect(
        await request(auth, slug, "PATCH", ["project-templates", otherId], { name: taken }),
      ).toMatchObject({ status: 409, body: { error: "project_template_name_taken" } });
      expect((await readTemplates(organizationId)).map(({ name }) => name)).toEqual([
        taken,
        `${taken} 2`,
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.template.values
  it(
    "uses the project dialog's values, and refuses a source language its glossary does not have",
    async () => {
      const { page, organizationId, slug } = await signInNewAdmin();
      const glossary = await seedGlossary(organizationId, { sourceLocale: "en-US" });
      const auth = await openTemplates(page, slug);
      const templateName = `Glossary template ${Date.now()}`;
      const templateId = await createTemplate(auth, slug, {
        name: templateName,
        projectDescription: "From the template",
        translationContext: "Formal tone",
        glossaryIds: [glossary.id],
      });
      const before = await readWorkspaceNames(organizationId);

      const dialog = await openProjectDialog(page, slug, templateName);
      const projectName = `Dialog values ${Date.now()}`;
      await textbox(dialog, projectDialogMessages.nameLabel).fill(projectName);
      await chooseProjectSource(dialog, "en-GB");
      expect(
        await saveAnswer(
          page,
          "POST",
          "projects",
          button(dialog, projectDialogMessages.createProject),
        ),
      ).toMatchObject({ status: 400, body: { error: "glossary_source_locale_mismatch" } });
      await dialog
        .getByRole("alert")
        .filter({ hasText: GLOSSARY_MISMATCH })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // No half-made project is left, nor the memory it would have had.
      expect(await readWorkspaceNames(organizationId)).toEqual(before);

      // The dialog is still open: with the first source language back, it saves.
      await chooseProjectSource(dialog, "en-US");
      await toggleProjectTargets(dialog, ["fr-FR", "es-ES"]);
      const description = textbox(dialog, projectDialogMessages.descriptionLabel);
      expect(await description.inputValue()).toBe("From the template");
      await description.fill("Typed in the dialog");
      const projectId = await saveNewProject(page, dialog, projectName);
      expect(await readProjectSettings(projectId)).toMatchObject({
        description: "Typed in the dialog",
        targetLocales: ["es-ES"],
        // What the dialog does not show still comes from the template.
        translationContext: "Formal tone",
        glossaryIds: [glossary.id],
      });
      expect(await readTemplateSettings(templateId)).toMatchObject({
        description: "From the template",
        targetLocales: ["fr-FR"],
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.template.gone
  it(
    "drops a deleted glossary and memory from the template",
    async () => {
      const { page, organizationId, slug } = await signInNewAdmin();
      const glossary = await seedGlossary(organizationId, { name: "Deleted glossary" });
      const memory = await seedMemory(organizationId, "Deleted memory");
      const auth = await openTemplates(page, slug);
      const templateName = `Lost resources ${Date.now()}`;
      const templateId = await createTemplate(auth, slug, {
        name: templateName,
        glossaryIds: [glossary.id],
        memoryIds: [memory.id],
      });

      const badge = (message: MessageDescriptor, name: string) =>
        templateRow(page, templateName).getByText(uiText(message, { name }), { exact: true });
      await openTemplates(page, slug);
      await badge(pageMessages.glossaryBadge, glossary.name).waitFor({ state: "visible" });
      await badge(pageMessages.memoryBadge, memory.name).waitFor({ state: "visible" });

      for (const segments of [
        ["glossaries", glossary.id],
        ["translation-memories", memory.id],
      ]) {
        expect(await request(auth, slug, "DELETE", segments)).toEqual({ status: 204, body: {} });
      }
      expect(await readTemplateSettings(templateId)).toMatchObject({
        glossaryIds: [],
        memoryIds: [],
      });
      // Settings lists the template without them.
      await openTemplates(page, slug);
      await templateRow(page, templateName).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await badge(pageMessages.glossaryBadge, glossary.name).count()).toBe(0);
      expect(await badge(pageMessages.memoryBadge, memory.name).count()).toBe(0);

      // A project still starts from it, with a memory of its own.
      const projectName = `After delete ${Date.now()}`;
      const projectId = await createProjectFromTemplate(page, slug, templateName, projectName);
      expect(await readProjectSettings(projectId)).toMatchObject({ glossaryIds: [] });
      expect(await readProjectMemories(projectId)).toEqual([{ name: projectName, writable: true }]);

      // A template editor opened before the delete still sends them: the answer says what is gone.
      for (const [fields, error] of [
        [{ glossaryIds: [glossary.id] }, "glossary_not_found"],
        [{ memoryIds: [memory.id] }, "translation_memory_not_found"],
      ] as const) {
        expect(
          await request(auth, slug, "PATCH", ["project-templates", templateId], fields),
        ).toMatchObject({ status: 400, body: { error } });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.template.roles
  it(
    "lets everyone who can create a project use a template, and only managers change one",
    async () => {
      const { page, owner, organizationId, slug } = await signInNewAdmin();
      const ownerAuth = await openTemplates(page, slug);
      const teamId = await createTeam(organizationId, "Team without the developer");
      const templateName = `Shared template ${Date.now()}`;
      const templateId = await createTemplate(ownerAuth, slug, {
        name: templateName,
        translationContext: "Shared context",
        teamId,
      });

      const expectReadOnly = async (auth: GoSvcAuth) => {
        await templateRow(page, templateName).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await button(page, pageMessages.addButton).count()).toBe(0);
        expect(await templateRow(page, templateName).getByRole("button").count()).toBe(0);
        const listed = await request(auth, slug, "GET", ["project-templates"]);
        expect(listed).toMatchObject({
          status: 200,
          body: { projectTemplates: [{ id: templateId }] },
        });
        for (const [method, segments, body] of [
          [
            "POST",
            ["project-templates"],
            { name: "Refused", sourceLocale: "en-US", targetLocales: ["fr-FR"] },
          ],
          ["PATCH", ["project-templates", templateId], { name: "Refused" }],
          ["DELETE", ["project-templates", templateId], undefined],
        ] as const) {
          expect(await request(auth, slug, method, [...segments], body), method).toMatchObject({
            status: 403,
            body: { error: "forbidden" },
          });
        }
        expect(await readTemplates(organizationId)).toEqual([
          { id: templateId, name: templateName },
        ]);
      };

      // A developer creates projects but does not manage templates.
      const developer = await signInMember(page, owner, "developer");
      await expectReadOnly(await openTemplates(page, slug));
      const projectId = await createProjectFromTemplate(
        page,
        slug,
        templateName,
        `By a developer ${Date.now()}`,
      );
      const [ownTeam] = await db
        .select({ teamId: schema.teamMemberships.teamId })
        .from(schema.teamMemberships)
        .where(eq(schema.teamMemberships.userId, developer.userId));
      // The developer is not in the template's team, so the project goes to their own.
      expect(ownTeam!.teamId).not.toBe(teamId);
      expect(await readProjectSettings(projectId)).toMatchObject({
        translationContext: "Shared context",
        teamId: ownTeam!.teamId,
      });

      // A translator sees templates, but creates no projects.
      await signInMember(page, owner, "translator");
      const translatorAuth = await openTemplates(page, slug);
      await expectReadOnly(translatorAuth);
      expect(
        await request(translatorAuth, slug, "POST", ["projects"], { name: "Refused", templateId }),
      ).toMatchObject({ status: 403, body: { error: "forbidden" } });

      // A localization manager changes and deletes templates like an admin.
      await signInMember(page, owner, "localization_manager");
      const managerAuth = await openTemplates(page, slug);
      await button(page, pageMessages.addButton).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      const madeId = await createTemplate(managerAuth, slug, { name: "Made by a manager" });
      expect(
        await request(managerAuth, slug, "PATCH", ["project-templates", madeId], {
          name: "Renamed by a manager",
        }),
      ).toMatchObject({
        status: 200,
        body: { projectTemplate: { name: "Renamed by a manager" } },
      });
      expect(await request(managerAuth, slug, "DELETE", ["project-templates", madeId])).toEqual({
        status: 204,
        body: {},
      });
    },
    TEST_TIMEOUT_MS,
  );
});
