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
 * Runs a project from its first day to its last with an API key only, as a build pipeline or an
 * agency's own tool does: from a project template, through changes, the archive and back, to its
 * removal. The app must show each step. Downloads use the customer's own language codes.
 */
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { projectsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/projects-page-content.messages";
import { projectsTableMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/projects-table.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath, organizationProjectsPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { seedTranslations, signInMember } from "../helpers/content-editor-fixture";
import { attachGlossary } from "../helpers/glossary-access-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { attachMemory, localIds, seedGlossary, seedMemory } from "../helpers/library-fixture";
import {
  countProjectContent,
  readProjectSettings,
  readTemplates,
  readTemplateSettings,
} from "../helpers/project-template-fixture";
import {
  createApiKey,
  createOtherWorkspaceKey,
  downloadBuild,
  expectRefused,
  jsonRequest,
  publicApiDelete,
  publicApiJson,
  runBuild,
  uploadSourceFile,
  waitForStrings,
} from "../helpers/public-api";
import { createJob, keyJob, provisionProjectWithStrings } from "../helpers/public-jobs-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const SOURCE = { greeting: "Hello", farewell: "Goodbye" };
const FRENCH = { greeting: "Bonjour", farewell: "Au revoir" };
const GERMAN = { greeting: "Hallo", farewell: "Tschüss" };

type ApiProject = {
  id: string;
  name: string;
  description: string;
  sourceLocale: string;
  targetLocales: string[];
  active: boolean;
  localeCodeMapping: Record<string, string>;
};
type ApiTemplate = {
  id: string;
  name: string;
  sourceLocale: string;
  targetLocales: string[];
  translationContext: string;
  memoryIds: string[];
  glossaryIds: string[];
};
type Request = [path: string, init?: RequestInit];

const uniqueName = (name: string) => `${name} ${randomUUID().slice(0, 8)}`;

/** Signs in a new admin and returns a key of theirs with every scope. */
async function signInWithKey() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId } = await localIds(identity);
  const { secret } = await createApiKey(page, identity);
  return { page, identity, organizationId, slug: identity.organizationSlug, secret };
}

async function changeProject(secret: string, projectId: string, change: object) {
  const { project } = await publicApiJson<{ project: ApiProject }>(
    secret,
    `/v1/projects/${projectId}`,
    200,
    jsonRequest("PATCH", change),
  );
  return project;
}

async function createTemplate(secret: string, body: object) {
  const { projectTemplate } = await publicApiJson<{ projectTemplate: ApiTemplate }>(
    secret,
    "/v1/project-templates",
    201,
    jsonRequest("POST", body),
  );
  return projectTemplate;
}

async function readProject(projectId: string) {
  const [project] = await db
    .select()
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId));
  return project;
}

async function stringId(projectId: string, key: string) {
  const [string] = await db
    .select({ id: schema.projectTranslationKeys.id })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.projectId, projectId),
        eq(schema.projectTranslationKeys.key, key),
      ),
    );
  return string!.id;
}

/** A project's row on the Projects page, which must be open. */
function projectRow(page: Page, name: string) {
  return page
    .getByRole("table", { name: uiText(projectsPageContentMessages.pageTitle) })
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name, exact: true }) });
}

/** Opens the Projects page and returns a project's row on it. */
async function openProjectRow(page: Page, slug: string, name: string) {
  await openPage(page, organizationProjectsPath(slug), "page-projects");
  return projectRow(page, name);
}

const inactiveBadge = uiText(projectsTableMessages.inactiveBadge);

describe("projects through the public API", () => {
  useE2eBrowser();

  // @journey project.archive > dev.project
  it(
    "is made from a template, changed, archived, restored and deleted, and the app follows",
    async () => {
      const { page, identity, organizationId, slug, secret } = await signInWithKey();
      const kept = await provisionNativeProjectFixture(identity, "Kept shop");
      const memory = await seedMemory(organizationId);
      const glossary = await seedGlossary(organizationId, {
        concepts: { cart: { "en-US": "cart", "fr-FR": "panier" } },
      });
      const template = await createTemplate(secret, {
        name: uniqueName("Storefront"),
        sourceLocale: "en-US",
        targetLocales: ["fr-FR", "de-DE"],
        projectDescription: "Shop pages",
        translationContext: "Friendly, short sentences",
        sourceTextEditable: true,
        pretranslation: { memoryThreshold: 85, aiFill: false },
        memoryIds: [memory.id],
        glossaryIds: [glossary.id],
      });

      const name = uniqueName("Spring shop");
      const { project } = await publicApiJson<{ project: ApiProject }>(
        secret,
        "/v1/projects",
        201,
        jsonRequest("POST", { name, templateId: template.id }),
      );
      expect(project).toMatchObject({
        name,
        description: "Shop pages",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR", "de-DE"],
        active: true,
      });
      const {
        qaCheckPolicy: _checks,
        qaScoringPolicy: _scoring,
        ...settings
      } = await readTemplateSettings(template.id);
      expect(settings).toMatchObject({ memoryIds: [memory.id], glossaryIds: [glossary.id] });
      // A template without a team gives its projects the workspace's default team.
      expect(await readProjectSettings(project.id)).toMatchObject({
        ...settings,
        teamId: expect.any(String),
      });
      await (await openProjectRow(page, slug, name)).waitFor({ state: "visible" });

      const renamed = uniqueName("Summer shop");
      expect(
        await changeProject(secret, project.id, {
          name: renamed,
          description: "Summer sale",
          targetLocales: ["fr-FR", "it-IT"],
        }),
      ).toMatchObject({
        name: renamed,
        description: "Summer sale",
        targetLocales: ["fr-FR", "it-IT"],
      });
      expect(await readProject(project.id)).toMatchObject({
        name: renamed,
        description: "Summer sale",
        targetLocales: ["fr-FR", "it-IT"],
        translationContext: "Friendly, short sentences",
      });

      const sourcePath = "locales/shop.json";
      await uploadSourceFile(secret, project.id, sourcePath, JSON.stringify(SOURCE));
      await waitForStrings(secret, project.id, sourcePath, 2);
      await seedTranslations({ organizationId, projectId: project.id }, "fr-FR", {
        greeting: { text: FRENCH.greeting, status: "approved" },
      });
      const job = await createJob(secret, keyJob(project.id, Object.keys(SOURCE)));
      const content = await countProjectContent(project.id);
      expect(content).toEqual({ files: 1, strings: 2, jobs: 1 });

      expect(await changeProject(secret, project.id, { active: false })).toMatchObject({
        active: false,
      });
      expect(await readProject(project.id)).toMatchObject({ isActive: false });
      let row = await openProjectRow(page, slug, renamed);
      await row.getByText(inactiveBadge, { exact: true }).waitFor({ state: "visible" });

      // While archived it takes no uploads and no new jobs, and keeps what it has.
      const upload = () => {
        const form = new FormData();
        form.set("projectId", project.id);
        form.set("sourcePath", "locales/late.json");
        form.set(
          "file",
          new Blob([JSON.stringify({ late: "Late" })], { type: "application/json" }),
          "late.json",
        );
        return { method: "POST", body: form } satisfies RequestInit;
      };
      const newJob = jsonRequest("POST", keyJob(project.id, ["greeting"], ["it-IT"]));
      await expectRefused(secret, "/v1/files", upload(), 409, "project_archived");
      await expectRefused(secret, "/v1/jobs", newJob, 409, "project_archived");
      expect(await countProjectContent(project.id)).toEqual(content);

      expect(await changeProject(secret, project.id, { active: true })).toMatchObject({
        active: true,
        name: renamed,
        targetLocales: ["fr-FR", "it-IT"],
      });
      expect(await countProjectContent(project.id)).toEqual(content);
      const { translation } = await publicApiJson<{ translation: { text: string } }>(
        secret,
        `/v1/projects/${project.id}/strings/${await stringId(project.id, "greeting")}/translations/fr-FR`,
      );
      expect(translation.text).toBe(FRENCH.greeting);
      row = await openProjectRow(page, slug, renamed);
      await row.waitFor({ state: "visible" });
      expect(await row.getByText(inactiveBadge, { exact: true }).count()).toBe(0);
      await publicApiJson(secret, "/v1/files", 201, upload());
      await waitForStrings(secret, project.id, "locales/late.json", 1);
      await publicApiJson(secret, "/v1/jobs", 201, newJob);

      await publicApiDelete(secret, `/v1/projects/${project.id}`);
      expect(await readProject(project.id)).toBeUndefined();
      expect(await countProjectContent(project.id)).toEqual({ files: 0, strings: 0, jobs: 0 });
      await expectRefused(
        secret,
        `/v1/projects/${project.id}`,
        undefined,
        404,
        "project_not_found",
      );
      // The job stays in the workspace, without a project.
      const { job: orphan } = await publicApiJson<{ job: { projectId: string | null } }>(
        secret,
        `/v1/jobs/${job.id}`,
      );
      expect(orphan.projectId).toBeNull();
      // What the project only used stays in the workspace.
      expect(await readTemplates(organizationId)).toEqual([
        { id: template.id, name: template.name },
      ]);
      expect(await readTemplateSettings(template.id)).toMatchObject({
        memoryIds: [memory.id],
        glossaryIds: [glossary.id],
      });
      // The list is there once it shows the other project.
      await (await openProjectRow(page, slug, kept.projectName)).waitFor({ state: "visible" });
      expect(await projectRow(page, renamed).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.project
  it(
    "names downloaded files after the customer's own language codes",
    async () => {
      const { project, writer } = await provisionProjectWithStrings(SOURCE, {
        targetLocales: ["fr-FR", "de-DE", "pt-BR"],
        sourcePath: "locales/app.json",
      });
      const projectPath = `/v1/projects/${project.projectId}`;
      const approved = (texts: Record<string, string>) =>
        Object.fromEntries(
          Object.entries(texts).map(([key, text]) => [key, { text, status: "approved" as const }]),
        );
      await seedTranslations(project, "fr-FR", approved(FRENCH));
      await seedTranslations(project, "de-DE", approved(GERMAN));

      const mapping = { "fr-FR": "fr", "de-DE": "de_DE" };
      const changed = await changeProject(writer, project.projectId, {
        localeCodeMapping: mapping,
      });
      expect(changed.localeCodeMapping).toEqual(mapping);
      const locales = ["fr-FR", "de-DE"];
      const mapped = await runBuild(writer, projectPath, { locales });
      expect(mapped).toMatchObject({ status: "finished", locales, fileCount: 2 });
      expect(await downloadBuild(writer, projectPath, mapped.id)).toEqual({
        "fr/locales/app.json": FRENCH,
        "de_DE/locales/app.json": GERMAN,
      });

      // Two languages under one code would write over each other's file.
      for (const clash of [
        { "fr-FR": "eu", "de-DE": "eu" },
        // The same code to a file system that ignores case.
        { "fr-FR": "eu", "de-DE": "EU" },
        // German would go where Portuguese, which has no code of its own, already goes.
        { "de-DE": "pt_BR" },
      ]) {
        await expectRefused(
          writer,
          projectPath,
          jsonRequest("PATCH", { localeCodeMapping: clash }),
          400,
          "invalid_locale_code_mapping",
        );
      }
      expect((await readProject(project.projectId))?.localeCodeMapping).toEqual(mapping);

      await changeProject(writer, project.projectId, { localeCodeMapping: {} });
      expect((await readProject(project.projectId))?.localeCodeMapping).toEqual({});
      const plain = await runBuild(writer, projectPath, { locales });
      expect(Object.keys(await downloadBuild(writer, projectPath, plain.id)).toSorted()).toEqual([
        "de-DE/locales/app.json",
        "fr-FR/locales/app.json",
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.project.template
  it(
    "saves a project as a template, changes the template and deletes it, and keeps its projects",
    async () => {
      const { page, identity, organizationId, slug, secret } = await signInWithKey();
      const model = await provisionNativeProjectFixture(identity, "Model project", {
        targetLocales: ["fr-FR", "ja-JP"],
      });
      const memory = await seedMemory(organizationId);
      await attachMemory(model, memory.id);
      const glossary = await seedGlossary(organizationId);
      await attachGlossary(model, glossary.id);
      await db
        .update(schema.projects)
        .set({ translationContext: "Formal", pretranslationMemoryThreshold: 90 })
        .where(eq(schema.projects.id, model.projectId));

      const name = uniqueName("Model template");
      const template = await createTemplate(secret, { name, fromProjectId: model.projectId });
      const expected = {
        name,
        sourceLocale: "en-US",
        targetLocales: ["fr-FR", "ja-JP"],
        translationContext: "Formal",
        memoryIds: [memory.id],
        glossaryIds: [glossary.id],
      };
      expect(template).toMatchObject(expected);
      expect(await readTemplateSettings(template.id)).toMatchObject({
        targetLocales: expected.targetLocales,
        translationContext: "Formal",
        pretranslationMemoryThreshold: 90,
        memoryIds: [memory.id],
        glossaryIds: [glossary.id],
      });
      const templatePath = `/v1/project-templates/${template.id}`;
      const read = await publicApiJson<{ projectTemplate: ApiTemplate }>(secret, templatePath);
      expect(read.projectTemplate).toMatchObject(expected);

      const { project } = await publicApiJson<{ project: ApiProject }>(
        secret,
        "/v1/projects",
        201,
        jsonRequest("POST", { name: uniqueName("From model"), templateId: template.id }),
      );

      const newName = uniqueName("Changed template");
      await publicApiJson(
        secret,
        templatePath,
        200,
        jsonRequest("PATCH", {
          name: newName,
          targetLocales: ["es-ES"],
          translationContext: "Casual",
        }),
      );
      expect(await readTemplates(organizationId)).toEqual([{ id: template.id, name: newName }]);
      expect(await readTemplateSettings(template.id)).toMatchObject({
        targetLocales: ["es-ES"],
        translationContext: "Casual",
        // Not named in the change, so kept.
        memoryIds: [memory.id],
        glossaryIds: [glossary.id],
      });
      // A template is copied when a project is made. Changing it later changes no project.
      expect(await readProjectSettings(project.id)).toMatchObject({
        targetLocales: ["fr-FR", "ja-JP"],
        translationContext: "Formal",
      });
      await expectRefused(
        secret,
        "/v1/project-templates",
        jsonRequest("POST", { name: newName, sourceLocale: "en-US", targetLocales: ["fr-FR"] }),
        409,
        "project_template_name_taken",
      );
      await openPage(
        page,
        organizationPath(slug, "/settings/project-templates"),
        "page-project-templates",
      );
      await page
        .getByTestId("page-project-templates")
        .getByText(newName, { exact: true })
        .waitFor({ state: "visible" });

      await publicApiDelete(secret, templatePath);
      expect(await readTemplates(organizationId)).toEqual([]);
      const { projectTemplates } = await publicApiJson<{ projectTemplates: ApiTemplate[] }>(
        secret,
        "/v1/project-templates",
      );
      expect(projectTemplates).toEqual([]);
      expect(await readProjectSettings(project.id)).toMatchObject({
        targetLocales: ["fr-FR", "ja-JP"],
      });
      await expectRefused(
        secret,
        "/v1/projects",
        jsonRequest("POST", { name: "Too late", templateId: template.id }),
        404,
        "project_template_not_found",
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.project.refused
  it(
    "refuses keys that may not change projects or templates, and changes nothing",
    async () => {
      const page = getE2ePage();
      const otherKey = await createOtherWorkspaceKey(page);
      const { identity, organizationId, secret } = await signInWithKey();
      const project = await provisionNativeProjectFixture(identity, "Refusals E2E", {
        targetLocales: ["fr-FR"],
      });
      const template = await createTemplate(secret, {
        name: uniqueName("Refusals"),
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      });
      const { secret: readOnly } = await createApiKey(page, identity, ["files:read"]);
      const { secret: jobsOnly } = await createApiKey(page, identity, ["jobs:read"]);
      const { identity: developer } = await signInMember(page, identity, "developer");
      const { secret: developerKey } = await createApiKey(page, developer);

      const readState = async () => ({
        projects: await db
          .select()
          .from(schema.projects)
          .where(eq(schema.projects.organizationId, organizationId)),
        templates: await db
          .select()
          .from(schema.projectTemplates)
          .where(eq(schema.projectTemplates.organizationId, organizationId)),
      });
      const before = await readState();

      const projectPath = `/v1/projects/${project.projectId}`;
      const templatePath = `/v1/project-templates/${template.id}`;
      const newTemplate = { name: "No", sourceLocale: "en-US", targetLocales: ["fr-FR"] };
      const projectWrites: Request[] = [
        [projectPath, jsonRequest("PATCH", { active: false })],
        [projectPath, { method: "DELETE" }],
      ];
      const createProject: Request = ["/v1/projects", jsonRequest("POST", { name: "No" })];
      const templateChanges: Request[] = [
        [templatePath, jsonRequest("PATCH", { name: "No" })],
        [templatePath, { method: "DELETE" }],
      ];
      const createsTemplate: Request = ["/v1/project-templates", jsonRequest("POST", newTemplate)];

      for (const [path, init] of [
        createProject,
        ...projectWrites,
        createsTemplate,
        ...templateChanges,
      ]) {
        await expectRefused(readOnly, path, init, 403, "forbidden");
      }
      for (const path of ["/v1/projects", projectPath, "/v1/project-templates", templatePath]) {
        await publicApiJson(readOnly, path);
        await expectRefused(jobsOnly, path, undefined, 403, "forbidden");
      }
      // A developer runs projects, but only admins and managers keep templates.
      for (const [path, init] of [createsTemplate, ...templateChanges]) {
        await expectRefused(developerKey, path, init, 403, "forbidden");
      }

      for (const [path, init] of [[projectPath] as Request, ...projectWrites]) {
        await expectRefused(otherKey, path, init, 404, "project_not_found");
      }
      for (const [path, init] of [
        [templatePath] as Request,
        ...templateChanges,
        ["/v1/projects", jsonRequest("POST", { name: "No", templateId: template.id })] as Request,
      ]) {
        await expectRefused(otherKey, path, init, 404, "project_template_not_found");
      }

      expect(await readState()).toEqual(before);

      await changeProject(developerKey, project.projectId, { description: "By a developer" });
      expect(await readProject(project.projectId)).toMatchObject({
        description: "By a developer",
        isActive: true,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.project
  it(
    "lists every project once, page by page, and misses none that was there while others are added",
    async () => {
      const { identity, secret } = await signInWithKey();
      const seeded: string[] = [];
      for (let index = 0; index < 7; index += 1) {
        const { projectId } = await provisionNativeProjectFixture(identity, `Paged ${index}`);
        seeded.push(projectId);
      }
      type ProjectPage = {
        projects: ApiProject[];
        pagination: { offset: number; limit: number; total: number };
      };
      const readPages = async (betweenPages?: () => Promise<unknown>) => {
        const ids: string[] = [];
        for (let offset = 0; ; offset += 3) {
          const { projects, pagination } = await publicApiJson<ProjectPage>(
            secret,
            `/v1/projects?limit=3&offset=${offset}`,
          );
          expect(pagination).toMatchObject({ limit: 3, offset });
          ids.push(...projects.map(({ id }) => id));
          if (offset + 3 >= pagination.total) return { ids, total: pagination.total };
          await betweenPages?.();
        }
      };

      const quiet = await readPages();
      expect(quiet).toEqual({ ids: seeded.toReversed(), total: 7 });

      // The newest come first, so a project added meanwhile moves the rest one place down. A reader
      // may meet one again, never miss one.
      const added: string[] = [];
      const busy = await readPages(async () => {
        if (added.length < 2) {
          added.push((await provisionNativeProjectFixture(identity, "Added")).projectId);
        }
      });
      expect(added).toHaveLength(2);
      expect(busy.ids).toEqual(expect.arrayContaining(seeded));
      expect(busy.total).toBe(9);

      for (const query of ["limit=0", "limit=101", "offset=-1", "limit=many"]) {
        await expectRefused(secret, `/v1/projects?${query}`, undefined, 400, "invalid_query");
      }
    },
    TEST_TIMEOUT_MS,
  );
});
