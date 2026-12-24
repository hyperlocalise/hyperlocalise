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
 * What an agent does with projects, files and branches through the MCP tools: each write is read
 * back from the database, and one effect of it is looked up in the app. The last tests go through
 * the same tools as people who may not use them.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { projectsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/projects-page-content.messages";
import { db, schema } from "@/lib/database/client";

import { organizationProjectsPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  readTranslations,
  seedSourceFile,
  waitForMergedRow,
} from "../helpers/content-editor-fixture";
import { attachGlossary } from "../helpers/glossary-access-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { openJobPage, readJob } from "../helpers/job-page-fixture";
import {
  attachMemory,
  createTeam,
  seedGlossary,
  seedMemory,
  setProjectTeam,
} from "../helpers/library-fixture";
import {
  addAgentTeammate,
  expectRefusals,
  signInAgent,
  uploadJsonSource,
  type Refusal,
} from "../helpers/mcp-agent";
import { callMcpTool, mcpToolJson } from "../helpers/mcp-client";
import {
  branchRow,
  openBranchesPage,
  readBranchContent,
  readBranches,
  readStrings,
} from "../helpers/project-branches";
import { fileRow, openFilesPage, readSourceFiles } from "../helpers/project-files";
import { languageRow, openOverview } from "../helpers/project-overview";
import { readProjectSettings, readTemplates } from "../helpers/project-template-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const SPANISH = "es-ES";

type AnsweredProject = { project: { id: string; name: string; active: boolean } };

/** A new workspace with a project in French and German, and an agent signed in as its admin. */
async function provisionAdminAgent() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(admin, "MCP projects E2E", {
    targetLocales: [FRENCH, GERMAN],
  });
  const agent = await signInAgent(page, admin);
  return { page, admin, project, agent };
}

/** The projects of a workspace, by name. */
async function readProjects(organizationId: string) {
  const rows = await db
    .select({
      id: schema.projects.id,
      name: schema.projects.name,
      isActive: schema.projects.isActive,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(eq(schema.projects.organizationId, organizationId));
  return Object.fromEntries(rows.map(({ name, ...project }) => [name, project]));
}

/** Opens the Projects page, waits until it lists `listed`, and returns the link to `name`. */
async function openProjectsPage(
  page: Page,
  organizationSlug: string,
  { listed, name }: { listed: string; name: string },
) {
  await openPage(page, organizationProjectsPath(organizationSlug), "page-projects");
  const table = page.getByRole("table", { name: uiText(projectsPageContentMessages.pageTitle) });
  const link = (projectName: string) => table.getByRole("link", { name: projectName, exact: true });
  await link(listed).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return link(name);
}

describe("MCP tools for projects, files and branches", () => {
  useE2eBrowser();

  // @journey dev.assistant-project
  it(
    "creates a project from a template, changes it, archives it and restores it",
    async () => {
      const { page, project, agent } = await provisionAdminAgent();
      const { organizationId, organizationSlug } = project;
      const glossary = await seedGlossary(organizationId);
      await attachGlossary(project, glossary.id);
      const memory = await seedMemory(organizationId);
      await attachMemory(project, memory.id);

      const { template } = await mcpToolJson<{ template: { id: string } }>(
        agent,
        "create_project_template",
        { name: "Website", fromProject: project.projectId },
      );
      expect(await readTemplates(organizationId)).toEqual([{ id: template.id, name: "Website" }]);
      expect(await mcpToolJson(agent, "project_templates")).toMatchObject({
        templates: [
          {
            id: template.id,
            name: "Website",
            sourceLocale: "en-US",
            targetLocales: [FRENCH, GERMAN],
          },
        ],
      });

      // An agent that loses its connection sends the same call again.
      const createSite = () =>
        mcpToolJson<AnsweredProject & { alreadyCreated: boolean }>(agent, "create_project", {
          name: "Autumn site",
          template: template.id,
        });
      const answers = await Promise.all([createSite(), createSite()]);
      expect(answers.map(({ alreadyCreated }) => alreadyCreated).sort()).toEqual([false, true]);
      const created = answers[0].project;
      expect(answers[1].project.id).toBe(created.id);
      expect(
        await db.$count(schema.projects, eq(schema.projects.organizationId, organizationId)),
      ).toBe(2);
      expect(await readProjectSettings(created.id)).toMatchObject({
        glossaryIds: [glossary.id],
        memoryIds: [memory.id],
      });
      expect((await readProjects(organizationId))["Autumn site"]).toEqual({
        id: created.id,
        isActive: true,
        targetLocales: [FRENCH, GERMAN],
      });

      await mcpToolJson(agent, "update_project", {
        id: created.id,
        name: "Winter site",
        addLocales: [SPANISH],
        removeLocales: [GERMAN],
      });
      const changed = { id: created.id, targetLocales: [FRENCH, SPANISH] };
      expect((await readProjects(organizationId))["Winter site"]).toEqual({
        ...changed,
        isActive: true,
      });
      // The overview lists languages once the project has a string.
      await seedSourceFile({ organizationId, projectId: created.id }, "locales/home.json", [
        { key: "home.title", sourceText: "Welcome home" },
      ]);
      const createdProject = { ...project, projectId: created.id, projectName: "Winter site" };
      await openOverview(page, createdProject);
      for (const locale of [FRENCH, SPANISH]) {
        await languageRow(page, locale).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
      expect(await languageRow(page, GERMAN).count()).toBe(0);

      await mcpToolJson(agent, "update_project", { id: created.id, active: false });
      expect((await readProjects(organizationId))["Winter site"]).toEqual({
        ...changed,
        isActive: false,
      });
      const other = { listed: project.projectName, name: "Winter site" };
      const archived = await openProjectsPage(page, organizationSlug, other);
      expect(await archived.count()).toBe(0);

      await mcpToolJson(agent, "update_project", { id: created.id, active: true });
      expect((await readProjects(organizationId))["Winter site"]).toEqual({
        ...changed,
        isActive: true,
      });
      const restored = await openProjectsPage(page, organizationSlug, other);
      await restored.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await expectRefusals(agent, "admin", [
        ["create_project", { name: "No languages" }, "invalid_input"],
        [
          "create_project",
          { name: "Same language", sourceLocale: "en-US", targetLocales: ["en-US"] },
          "invalid_input",
        ],
        ["update_project", { id: created.id }, "invalid_input"],
      ]);
      expect(Object.keys(await readProjects(organizationId)).sort()).toEqual(
        [project.projectName, "Winter site"].sort(),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-project
  it(
    "turns an editor rule on",
    async () => {
      const { page, project, agent } = await provisionAdminAgent();
      const { projectId } = project;
      const { sourcePath } = await seedSourceFile(project, "locales/buttons.json", [
        { key: "cart.save", sourceText: "Save changes" },
        { key: "profile.save", sourceText: "Save changes" },
      ]);

      await mcpToolJson(agent, "update_editor_behavior", {
        project: projectId,
        mergeIdenticalStrings: true,
      });
      expect(await mcpToolJson(agent, "editor_behavior", { project: projectId })).toMatchObject({
        behavior: { mergeIdenticalStrings: true, sourceTextEditable: false },
      });
      expect(await readProjectSettings(projectId)).toMatchObject({
        automaticallyGroupIdenticalStrings: true,
        sourceTextEditable: false,
      });

      await openContentEditor(page, project, sourcePath);
      await waitForMergedRow(page, 2);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-file
  it(
    "changes file settings, translates a file, imports another language and sends it on",
    async () => {
      const { page, admin, project, agent } = await provisionAdminAgent();
      const { projectId } = project;
      const sourcePath = `locales/${randomUUID().slice(0, 8)}.json`;
      const file = { project: projectId, sourcePath };
      await uploadJsonSource(agent, projectId, sourcePath, {
        welcome: "Welcome back",
        signOut: "Sign out",
      });

      await mcpToolJson(agent, "file_settings", {
        ...file,
        kind: "placeholder",
        settings: JSON.stringify({ messageFormat: "i18next", placeholderPatterns: [] }),
      });
      expect(
        await mcpToolJson(agent, "file_settings", { ...file, kind: "placeholder" }),
      ).toMatchObject({ settings: { messageFormat: "i18next" } });
      const [stored] = await db
        .select({ messageFormat: schema.repositorySourceFiles.messageFormat })
        .from(schema.repositorySourceFiles)
        .where(eq(schema.repositorySourceFiles.projectId, projectId));
      expect(stored).toEqual({ messageFormat: "i18next" });

      const translate = () =>
        mcpToolJson<{ jobId: string; alreadyQueued: boolean }>(agent, "translate_file", {
          ...file,
          locales: [FRENCH],
        });
      const [first, second] = await Promise.all([translate(), translate()]);
      const { jobId } = first;
      expect(second.jobId).toBe(jobId);
      expect([first.alreadyQueued, second.alreadyQueued].sort()).toEqual([false, true]);
      expect(await db.$count(schema.jobs, eq(schema.jobs.projectId, projectId))).toBe(1);
      const french = {
        welcome: { text: "[fr-FR] Welcome back", status: "needs_review" },
        signOut: { text: "[fr-FR] Sign out", status: "needs_review" },
      };
      await vi.waitFor(async () => {
        expect(await readJob(jobId)).toMatchObject({ status: "succeeded" });
        expect(await readTranslations(projectId)).toEqual(french);
      }, BACKGROUND_WORK);

      await mcpToolJson(agent, "import_translations", {
        ...file,
        locale: GERMAN,
        filename: "de.json",
        content: JSON.stringify({ welcome: "Willkommen zurück", signOut: "Abmelden" }),
      });
      await vi.waitFor(async () => {
        expect(await readTranslations(projectId, GERMAN)).toEqual({
          welcome: { text: "Willkommen zurück", status: "needs_review" },
          signOut: { text: "Abmelden", status: "needs_review" },
        });
      }, BACKGROUND_WORK);
      expect(await readTranslations(projectId)).toEqual(french);

      await openJobPage(page, project, jobId);
      await openContentEditor(page, project, sourcePath, undefined, GERMAN);
      await editorRow(page, "Abmelden").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // The German translations become the source of a project that translates from German.
      const german = await provisionNativeProjectFixture(admin, "From German E2E", {
        sourceLocale: GERMAN,
        targetLocales: ["it-IT"],
      });
      for (const { id } of await listStrings(agent, projectId, sourcePath)) {
        await mcpToolJson(agent, "set_translation_status", {
          projectId,
          translationKeyId: id,
          targetLocale: GERMAN,
          status: "approved",
        });
      }
      await mcpToolJson(agent, "use_translation_as_source", {
        ...file,
        locale: GERMAN,
        destination: german.projectId,
      });
      await vi.waitFor(async () => {
        const strings = await readStrings(german.projectId, "main");
        expect(strings).toMatchObject({
          welcome: { sourceText: "Willkommen zurück" },
          signOut: { sourceText: "Abmelden" },
        });
      }, BACKGROUND_WORK);
      const [sent] = await readSourceFiles(german.projectId);
      await openFilesPage(page, german, sent!.sourcePath);
      await fileRow(page, sent!.sourcePath).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await expectRefusals(agent, "admin", [
        ["file_settings", { ...file, kind: "placeholder", settings: "{bad" }, "invalid_input"],
        ["translate_file", { ...file, locales: ["it-IT"] }, "job_target_locale_not_in_project"],
        [
          "import_translations",
          { ...file, locale: "it-IT", filename: "it.json", content: "{}" },
          "invalid_target_locale",
        ],
        [
          "import_translations",
          {
            ...file,
            sourcePath: "locales/missing.json",
            locale: GERMAN,
            filename: "de.json",
            content: "{}",
          },
          "source_file_not_found",
        ],
        [
          "use_translation_as_source",
          { ...file, locale: FRENCH, destination: german.projectId },
          "destination_source_locale_mismatch",
        ],
      ]);
      expect(await db.$count(schema.jobs, eq(schema.jobs.projectId, projectId))).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-branch
  it(
    "takes a change from a branch to main, and deletes another branch without touching main",
    async () => {
      const { page, project, agent } = await provisionAdminAgent();
      const { projectId } = project;
      const sourcePath = "locales/checkout.json";
      const before = { pay: "Pay now", total: "Total" };
      await uploadJsonSource(agent, projectId, sourcePath, before);
      const feature = { project: projectId, branch: "autumn-sale" };

      await mcpToolJson(agent, "create_branch", {
        project: projectId,
        name: feature.branch,
        title: "Autumn sale",
      });
      await mcpToolJson(agent, "create_branch", { project: projectId, name: "abandoned" });
      await mcpToolJson(agent, "update_branch", { ...feature, title: "Autumn sale 2027" });
      expect(await readBranches(projectId)).toMatchObject({
        main: { isDefault: true, status: "active" },
        "autumn-sale": { title: "Autumn sale 2027", parent: "main", status: "active" },
        abandoned: { title: null, parent: "main", status: "active" },
      });

      await uploadJsonSource(
        agent,
        projectId,
        sourcePath,
        { pay: "Pay today", total: "Total", coupon: "Coupon" },
        feature.branch,
      );
      expect(await mcpToolJson(agent, "branch_changes", feature)).toMatchObject({
        added: 1,
        changed: 1,
        conflicted: 0,
      });
      expect(Object.keys(await readStrings(projectId, "main")).sort()).toEqual(["pay", "total"]);

      // Main moves on meanwhile, and the branch takes that in.
      await uploadJsonSource(agent, projectId, sourcePath, { ...before, total: "Total to pay" });
      await mcpToolJson(agent, "sync_branch", feature);
      expect(await readStrings(projectId, feature.branch)).toMatchObject({
        pay: { sourceText: "Pay today" },
        total: { sourceText: "Total to pay" },
        coupon: { sourceText: "Coupon" },
      });

      await expectRefusals(agent, "admin", [
        ["create_branch", { project: projectId, name: feature.branch }, "branch_name_taken"],
      ]);
      const mainBefore = await readBranchContent(projectId, "main");
      await mcpToolJson(agent, "delete_branch", { project: projectId, branch: "abandoned" });
      expect(Object.keys(await readBranches(projectId)).sort()).toEqual(["autumn-sale", "main"]);
      expect(await readBranchContent(projectId, "main")).toEqual(mainBefore);

      await mcpToolJson(agent, "merge_branch", { ...feature, strategy: "use_branch" });
      expect(await readStrings(projectId, "main")).toMatchObject({
        pay: { sourceText: "Pay today" },
        total: { sourceText: "Total to pay" },
        coupon: { sourceText: "Coupon" },
      });
      expect((await readBranches(projectId))[feature.branch]).toMatchObject({ status: "merged" });

      const branchesPage = await openBranchesPage(page, project);
      await branchRow(branchesPage, "main").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await branchRow(branchesPage, "abandoned").count()).toBe(0);
      await openContentEditor(page, project, sourcePath);
      await editorRow(page, "Coupon").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await expectRefusals(agent, "admin", [
        ["merge_branch", { ...feature, strategy: "use_branch" }, "cannot_merge_merged_branch"],
        ["delete_branch", { project: projectId, branch: "main" }, "cannot_delete_default"],
        ["delete_branch", { project: projectId, branch: "abandoned" }, "branch_not_found"],
      ]);

      await mcpToolJson(agent, "update_branch", {
        project: projectId,
        branch: "main",
        isProtected: true,
      });
      const file = { project: projectId, sourcePath };
      await expectRefusals(agent, "admin on a protected branch", [
        ["translate_file", { ...file, locales: [FRENCH] }, "protected_branch"],
        [
          "import_translations",
          { ...file, locale: FRENCH, filename: "fr.json", content: '{"total":"Total"}' },
          "protected_branch",
        ],
      ]);
      expect(await readTranslations(projectId)).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-branch
  it.each([
    { strategy: "use_base", kept: "Pay at once" },
    { strategy: "use_branch", kept: "Pay today" },
  ])(
    "reports a conflict and changes nothing until told to merge with $strategy",
    async ({ strategy, kept }) => {
      const { project, agent } = await provisionAdminAgent();
      const { projectId } = project;
      const sourcePath = "locales/checkout.json";
      const branch = "wording";
      const target = { project: projectId, branch };
      await uploadJsonSource(agent, projectId, sourcePath, { pay: "Pay now" });
      await mcpToolJson(agent, "create_branch", { project: projectId, name: branch });
      await uploadJsonSource(agent, projectId, sourcePath, { pay: "Pay today" }, branch);
      await uploadJsonSource(agent, projectId, sourcePath, { pay: "Pay at once" });

      const main = await readBranchContent(projectId, "main");
      const wording = await readBranchContent(projectId, branch);
      expect(await mcpToolJson(agent, "branch_changes", target)).toMatchObject({ conflicted: 1 });
      // The tool cannot merge before the agent has said whose text wins.
      await expect(callMcpTool(agent, "merge_branch", target)).rejects.toThrow(/strategy/);
      expect(await readBranchContent(projectId, "main")).toEqual(main);
      expect(await readBranchContent(projectId, branch)).toEqual(wording);

      await mcpToolJson(agent, "merge_branch", { ...target, strategy });
      expect(await readStrings(projectId, "main")).toMatchObject({ pay: { sourceText: kept } });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-access
  it(
    "gives a translator, a reviewer and a developer what the app gives them",
    async () => {
      const { page, admin, project, agent } = await provisionAdminAgent();
      const { organizationId, projectId } = project;
      const sourcePath = "locales/roles.json";
      const file = { project: projectId, sourcePath };
      await uploadJsonSource(agent, projectId, sourcePath, { pay: "Pay now" });
      const french = await provisionNativeProjectFixture(admin, "From French E2E", {
        sourceLocale: FRENCH,
        targetLocales: ["it-IT"],
      });
      await mcpToolJson(agent, "create_branch", { project: projectId, name: "kept" });
      const kept = { project: projectId, branch: "kept" };
      const projectsBefore = await readProjects(organizationId);
      const branchesBefore = await readBranches(projectId);
      const settingsBefore = await readProjectSettings(projectId);

      const newProject = { name: "By an agent", sourceLocale: "en-US", targetLocales: [FRENCH] };
      const importFrench = {
        ...file,
        locale: FRENCH,
        filename: "fr.json",
        content: JSON.stringify({ pay: "Payer" }),
      };
      const managerOnly: Refusal[] = [
        ["create_project_template", newProject, "forbidden"],
        [
          "update_editor_behavior",
          { project: projectId, mergeIdenticalStrings: true },
          "forbidden",
        ],
      ];
      const developerWrites: Refusal[] = [
        ["create_project", newProject, "forbidden"],
        ["update_project", { id: projectId, description: "Changed" }, "forbidden"],
        [
          "file_settings",
          {
            ...file,
            kind: "placeholder",
            settings: JSON.stringify({ messageFormat: "icu", placeholderPatterns: [] }),
          },
          "forbidden",
        ],
        [
          "use_translation_as_source",
          { ...file, locale: FRENCH, destination: french.projectId },
          "forbidden",
        ],
        ["create_branch", { project: projectId, name: "by-an-agent" }, "forbidden"],
        ["update_branch", { ...kept, title: "Changed" }, "forbidden"],
        ["sync_branch", kept, "forbidden"],
        ["merge_branch", { ...kept, strategy: "use_branch" }, "forbidden"],
        ["delete_branch", kept, "forbidden"],
      ];

      const translator = await addAgentTeammate(page, admin, organizationId, "translator");
      await expectRefusals(translator.agent, "translator", [
        ...managerOnly,
        ...developerWrites,
        // A translator imports no translation file at all, also not for a language of theirs.
        ["import_translations", importFrench, "forbidden"],
      ]);
      const reviewer = await addAgentTeammate(page, admin, organizationId, "reviewer");
      await expectRefusals(reviewer.agent, "reviewer", [...managerOnly, ...developerWrites]);

      expect(await readProjects(organizationId)).toEqual(projectsBefore);
      expect(await readBranches(projectId)).toEqual(branchesBefore);
      expect(await readProjectSettings(projectId)).toEqual(settingsBefore);
      expect(await readTranslations(projectId)).toEqual({});
      expect(await readSourceFiles(french.projectId)).toEqual([]);
      // Both may look.
      for (const { agent: reader } of [translator, reviewer]) {
        expect(await mcpToolJson(reader, "branches", { project: projectId })).toMatchObject({
          canManage: false,
          branches: expect.arrayContaining([expect.objectContaining({ name: "kept" })]),
        });
        expect(await mcpToolJson(reader, "editor_behavior", { project: projectId })).toMatchObject({
          behavior: { canManage: false },
        });
      }

      await mcpToolJson(reviewer.agent, "import_translations", importFrench);
      await vi.waitFor(async () => {
        expect(await readTranslations(projectId)).toMatchObject({ pay: { text: "Payer" } });
      }, BACKGROUND_WORK);

      const { agent: developer } = await addAgentTeammate(page, admin, organizationId, "developer");
      await expectRefusals(developer, "developer", managerOnly);
      await mcpToolJson(developer, "create_project", newProject);
      await mcpToolJson(developer, "update_project", { id: projectId, name: "By a developer" });
      expect(Object.keys(await readProjects(organizationId))).toEqual(
        expect.arrayContaining([newProject.name, "By a developer"]),
      );
      await mcpToolJson(developer, "create_branch", { project: projectId, name: "by-an-agent" });
      await mcpToolJson(developer, "delete_branch", kept);
      expect(Object.keys(await readBranches(projectId)).sort()).toEqual(["by-an-agent", "main"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-access
  it(
    "answers that another team's or another workspace's project is not there",
    async () => {
      const elsewhere = await provisionAdminAgent();
      const { page, admin, project, agent } = await provisionAdminAgent();
      const { organizationId, projectId } = project;
      const sourcePath = "locales/hidden.json";
      await uploadJsonSource(agent, projectId, sourcePath, { pay: "Pay now" });
      await mcpToolJson(agent, "create_branch", { project: projectId, name: "kept" });
      await setProjectTeam(projectId, await createTeam(organizationId, "Other team"));
      const before = {
        projects: await readProjects(organizationId),
        branches: await readBranches(projectId),
        strings: await readBranchContent(projectId, "main"),
      };
      // A developer may do most of this in their own projects, so a refusal is about this one.
      const { agent: developer } = await addAgentTeammate(page, admin, organizationId, "developer");

      const target = { project: projectId };
      const file = { ...target, sourcePath };
      const kept = { ...target, branch: "kept" };
      const calls: Array<[tool: string, args: Record<string, unknown>]> = [
        ["update_project", { id: projectId, name: "Taken" }],
        ["editor_behavior", target],
        ["file_settings", { ...file, kind: "placeholder" }],
        ["translate_file", { ...file, locales: [FRENCH] }],
        [
          "import_translations",
          { ...file, locale: FRENCH, filename: "fr.json", content: '{"pay":"Payer"}' },
        ],
        ["branches", target],
        ["create_branch", { ...target, name: "taken" }],
        ["update_branch", { ...kept, title: "Taken" }],
        ["branch_changes", kept],
        ["sync_branch", kept],
        ["merge_branch", { ...kept, strategy: "use_branch" }],
        ["delete_branch", kept],
      ];
      const refusals = calls.map(([tool, args]): Refusal => [tool, args, "project_not_found"]);
      await expectRefusals(developer, "developer of another team", refusals);
      await expectRefusals(elsewhere.agent, "admin of another workspace", refusals);

      expect(await readProjects(organizationId)).toEqual(before.projects);
      expect(await readBranches(projectId)).toEqual(before.branches);
      expect(await readBranchContent(projectId, "main")).toEqual(before.strings);
      expect(await readTranslations(projectId)).toEqual({});
      expect(await db.$count(schema.jobs, eq(schema.jobs.projectId, projectId))).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-access
  it(
    "keeps a person who works in French out of German",
    async () => {
      const { page, admin, project, agent } = await provisionAdminAgent();
      const { organizationId, projectId } = project;
      const sourcePath = "locales/french-only.json";
      const file = { project: projectId, sourcePath };
      const ids = await uploadJsonSource(agent, projectId, sourcePath, { pay: "Pay now" });
      // Their team works on the project in French only.
      await db
        .update(schema.projects)
        .set({ owningTeamLocales: [FRENCH] })
        .where(eq(schema.projects.id, projectId));
      // A reviewer may import and translate, so a refusal is about their languages. Both change the
      // project, and need all of its languages, so they are off for French too.
      const { agent: reviewer } = await addAgentTeammate(page, admin, organizationId, "reviewer");
      const content = JSON.stringify({ pay: "Translated" });
      await expectRefusals(
        reviewer,
        "reviewer in French",
        [GERMAN, FRENCH].flatMap((locale): Refusal[] => [
          [
            "import_translations",
            { ...file, locale, filename: `${locale}.json`, content },
            "project_grant_forbidden",
          ],
          ["translate_file", { ...file, locales: [locale] }, "project_grant_forbidden"],
        ]),
      );
      const string = { projectId, translationKeyId: ids.pay };
      await expectRefusals(reviewer, "reviewer in French", [
        [
          "update_translation",
          { ...string, targetLocale: GERMAN, targetText: "Zahlen" },
          "locale_forbidden",
        ],
      ]);
      expect(await db.$count(schema.jobs, eq(schema.jobs.projectId, projectId))).toBe(0);
      expect(await readTranslations(projectId, GERMAN)).toEqual({});

      await mcpToolJson(reviewer, "update_translation", {
        ...string,
        targetLocale: FRENCH,
        targetText: "Payer",
      });
      expect(await readTranslations(projectId)).toEqual({
        pay: { text: "Payer", status: "draft" },
      });
    },
    TEST_TIMEOUT_MS,
  );
});

async function listStrings(agent: string, projectId: string, sourcePath: string) {
  const { translations } = await mcpToolJson<{ translations: Array<{ id: string }> }>(
    agent,
    "list_translations",
    { projectId, sourcePath, targetLocale: GERMAN, limit: 50 },
  );
  return translations;
}
