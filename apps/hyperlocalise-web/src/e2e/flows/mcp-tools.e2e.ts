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
 * The work an agent does through the MCP tools, with the rights of the person it signed in as.
 *
 * Some tools read the database themselves and others call go-svc (HL-1450). So these tests
 * check what a tool answers and what the database holds, not how the tool gets there.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import JSZip from "jszip";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { issueDetailPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-detail-panel.messages";
import { db, schema } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { IssueSheetService } from "@/lib/projects/issue-sheet/issue-sheet-service";
import { ooxmlFixture } from "@/lib/translation/ooxml/ooxml.fixture";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  provisionEditorFixture,
  readTranslations,
  seedSourceFile,
  seedStringsTask,
  seedTaskForFile,
} from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { attachGlossary } from "../helpers/glossary-access-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { readJob } from "../helpers/job-page-fixture";
import { addTeammate } from "../helpers/job-template-fixture";
import {
  attachMemory,
  createTeam,
  seedGlossary,
  seedMemory,
  seedMemoryEntries,
  setProjectTeam,
} from "../helpers/library-fixture";
import { callMcpTool, mcpToolJson, signInMcpClient } from "../helpers/mcp-client";
import { joinTeam, seedPersonTasks } from "../helpers/person-task-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";

type ListedTranslation = {
  id: string;
  key: string;
  sourceText: string;
  targetText: string | null;
  status: string | null;
};
type Download = { content: string; contentEncoding: string; contentType: string };

/** Signs an agent in as this person, and returns its access token. */
async function signInAgent(page: Page, person: EmulatorIdentity) {
  await page.context().clearCookies();
  const { tokens } = await signInMcpClient(page, person);
  return tokens.accessToken;
}

/** A new workspace with a project, and an agent signed in as its admin. */
async function provisionAdminAgent() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(admin, "MCP tools E2E");
  const agent = await signInAgent(page, admin);
  return { page, admin, project, agent };
}

/** Lists a file's strings in French as the agent does, until the import has written them all. */
async function waitForListedStrings(
  agent: string,
  projectId: string,
  sourcePath: string,
  sourceTexts: readonly string[],
) {
  return vi.waitFor(async () => {
    const { translations } = await mcpToolJson<{ translations: ListedTranslation[] }>(
      agent,
      "list_translations",
      { projectId, sourcePath, targetLocale: FRENCH, limit: 50 },
    );
    expect(translations.map(({ sourceText }) => sourceText)).toEqual(
      expect.arrayContaining([...sourceTexts]),
    );
    return Object.fromEntries(translations.map((row) => [row.sourceText, row]));
  }, BACKGROUND_WORK);
}

async function countRows(
  table:
    | typeof schema.jobs
    | typeof schema.issueSheetIssues
    | typeof schema.issueSheetComments
    | typeof schema.projectTranslationComments
    | typeof schema.repositorySourceFiles,
  projectId: string,
) {
  return db.$count(table, eq(table.projectId, projectId));
}

describe("MCP tools", () => {
  useE2eBrowser();

  // @journey dev.assistant-file
  it(
    "translates a file from upload to download, and refuses a dropped placeholder",
    async () => {
      const { project, agent } = await provisionAdminAgent();
      const { projectId } = project;
      const sourcePath = `locales/mcp-${randomUUID().slice(0, 8)}.json`;
      const source = { welcome: "Welcome back, {name}", signOut: "Sign out" };

      const { file } = await mcpToolJson<{ file: { id: string } }>(agent, "upload_sources", {
        projectId,
        sourcePath,
        content: JSON.stringify(source),
      });
      const [stored] = await db
        .select({ projectId: schema.storedFiles.projectId })
        .from(schema.storedFiles)
        .where(eq(schema.storedFiles.id, file.id));
      expect(stored).toEqual({ projectId });

      const strings = await waitForListedStrings(
        agent,
        projectId,
        sourcePath,
        Object.values(source),
      );
      const welcome = strings[source.welcome]!;
      expect(welcome).toMatchObject({ key: "welcome", targetText: null, status: null });
      const translation = { projectId, translationKeyId: welcome.id, targetLocale: FRENCH };

      expect(
        await callMcpTool(agent, "update_translation", {
          ...translation,
          targetText: "Bon retour",
        }),
      ).toMatchObject({ isError: true, body: { error: "invalid_translation" } });
      expect(await readTranslations(projectId)).toEqual({});

      const text = "Bon retour, {name}";
      expect(
        await mcpToolJson(agent, "update_translation", { ...translation, targetText: text }),
      ).toMatchObject({ id: welcome.id, targetText: text, status: "draft" });
      expect(await readTranslations(projectId)).toEqual({ welcome: { text, status: "draft" } });

      expect(
        await mcpToolJson(agent, "set_translation_status", { ...translation, status: "approved" }),
      ).toMatchObject({ id: welcome.id, targetText: text, status: "approved" });
      expect(await readTranslations(projectId)).toEqual({ welcome: { text, status: "approved" } });

      const status = await mcpToolJson<{ locales: unknown[] }>(agent, "get_project_status", {
        projectId,
      });
      expect(status.locales).toEqual([
        expect.objectContaining({
          locale: FRENCH,
          total: 2,
          translated: 1,
          untranslated: 1,
          approved: 1,
        }),
      ]);

      const download = await mcpToolJson<Download>(agent, "download_translations", {
        projectId,
        sourcePath,
        locale: FRENCH,
      });
      expect(download.contentEncoding).toBe("utf8");
      // A string with no translation keeps its source text.
      expect(JSON.parse(download.content)).toEqual({ welcome: text, signOut: source.signOut });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-file
  it(
    "downloads a translated Word file that opens",
    async () => {
      const { project, agent } = await provisionAdminAgent();
      const { projectId } = project;
      const sourcePath = `guide-${randomUUID().slice(0, 8)}.docx`;
      const sourceText = "Quarterly report";
      const targetText = "Rapport trimestriel";

      await mcpToolJson(agent, "upload_sources", {
        projectId,
        sourcePath,
        contentBase64: Buffer.from(await ooxmlFixture("docx-basic")).toString("base64"),
      });
      const strings = await waitForListedStrings(agent, projectId, sourcePath, [sourceText]);
      const heading = strings[sourceText]!;
      await mcpToolJson(agent, "update_translation", {
        projectId,
        translationKeyId: heading.id,
        targetLocale: FRENCH,
        targetText,
        approve: true,
      });
      expect(await readTranslations(projectId)).toEqual({
        [heading.key]: { text: targetText, status: "approved" },
      });

      const download = await mcpToolJson<Download>(agent, "download_translations", {
        projectId,
        sourcePath,
        locale: FRENCH,
      });
      expect(download).toMatchObject({
        contentEncoding: "base64",
        contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      const zip = await JSZip.loadAsync(Buffer.from(download.content, "base64"));
      expect(zip.file("[Content_Types].xml")).not.toBeNull();
      const document = await zip.file("word/document.xml")?.async("string");
      expect(document).toContain(`>${targetText}<`);
      expect(document).not.toContain(`>${sourceText}<`);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-library
  it(
    "finds the project's glossary term and translation memory entry",
    async () => {
      const { project, agent } = await provisionAdminAgent();
      const { organizationId, projectId } = project;
      const glossary = await seedGlossary(organizationId, {
        concepts: { Checkout: { "en-US": "Checkout", [FRENCH]: "Paiement" } },
      });
      await attachGlossary(project, glossary.id);
      const memory = await seedMemory(organizationId);
      await seedMemoryEntries(memory.id, { "Save changes": "Enregistrer les modifications" });
      await attachMemory(project, memory.id);
      const locales = { sourceLocale: "en-US", targetLocale: FRENCH };

      const { terms } = await mcpToolJson<{ terms: unknown[] }>(agent, "query_glossary", {
        ...locales,
        projectId,
        sourceText: "Go to Checkout",
      });
      expect(terms).toEqual([
        expect.objectContaining({
          glossaryId: glossary.id,
          sourceTerm: "Checkout",
          targetTerm: "Paiement",
          forbidden: false,
        }),
      ]);

      const { matches } = await mcpToolJson<{ matches: unknown[] }>(
        agent,
        "query_translation_memory",
        { ...locales, projectId, sourceText: "Save changes" },
      );
      expect(matches).toEqual([
        expect.objectContaining({
          memoryId: memory.id,
          sourceText: "Save changes",
          targetText: "Enregistrer les modifications",
          locale: FRENCH,
        }),
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-query
  it(
    "raises a query, comments on it and updates it, and the app shows it",
    async () => {
      const { page, project, agent } = await provisionAdminAgent();
      const { projectId } = project;
      const suffix = randomUUID().slice(0, 8);

      const created = await mcpToolJson<{ id: string; identifier: string }>(agent, "create_issue", {
        projectId,
        title: `Is this a button? ${suffix}`,
        issueType: "context_request",
        targetLocale: FRENCH,
      });
      const comment = `It is on the checkout page ${suffix}`;
      const { id: commentId } = await mcpToolJson<{ id: string }>(agent, "create_issue_comment", {
        projectId,
        issueId: created.identifier,
        body: comment,
      });
      const title = `Is "Pay" a button? ${suffix}`;
      expect(
        await mcpToolJson(agent, "update_issue", {
          projectId,
          issueId: created.identifier,
          title,
          status: "in_progress",
        }),
      ).toMatchObject({ outcome: "updated", issue: { id: created.id, title } });

      const issues = await db
        .select()
        .from(schema.issueSheetIssues)
        .where(eq(schema.issueSheetIssues.projectId, projectId));
      expect(issues).toEqual([
        expect.objectContaining({
          id: created.id,
          identifier: created.identifier,
          title,
          status: "in_progress",
          issueType: "context_request",
          targetLocale: FRENCH,
        }),
      ]);
      const comments = await db
        .select()
        .from(schema.issueSheetComments)
        .where(eq(schema.issueSheetComments.issueId, created.id));
      expect(comments).toEqual([
        expect.objectContaining({ id: commentId, body: comment, authorUserId: project.userId }),
      ]);

      // Signing the agent in signed the browser in too.
      await page.goto(
        e2eUrl(
          organizationPath(
            project.organizationSlug,
            `/projects/${projectId}/issue-sheet/${created.id}`,
          ),
        ),
        { waitUntil: "domcontentloaded", timeout: 60_000 },
      );
      const titleField = page.getByRole("textbox", {
        name: uiText(issueDetailPanelMessages.fieldTitle),
      });
      await titleField.waitFor({ state: "visible", timeout: 30_000 });
      expect(await titleField.inputValue()).toBe(title);
      await page
        .getByTestId("issue-comment")
        .filter({ hasText: comment })
        .waitFor({ state: "visible", timeout: 30_000 });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.claim.back
  // @journey dev.assistant-task
  it(
    "lists, claims and releases a team's task, for one person at a time",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "MCP tasks E2E");
      const { organizationId, projectId } = project;
      const ana = await addTeammate(admin, organizationId, "translator", {
        firstName: "Ana",
        lastName: "French",
      });
      const ben = await addTeammate(admin, organizationId, "translator", {
        firstName: "Ben",
        lastName: "French",
      });
      const teamId = await createTeam(organizationId, "French team");
      await joinTeam(teamId, [ana, ben]);
      const [task] = await seedPersonTasks(project, project.userId, [
        { title: `Post-edit ${randomUUID().slice(0, 8)}`, claimTeamId: teamId },
      ]);
      const jobId = task!.id;
      const anaAgent = await signInAgent(page, ana.identity);
      const benAgent = await signInAgent(page, ben.identity);
      const openJobs = async (agent: string, owner: "me" | "unassigned") => {
        const { jobs } = await mcpToolJson<{ jobs: Array<{ id: string; title: string }> }>(
          agent,
          "list_open_jobs",
          { projectId, owner },
        );
        return jobs.map(({ id, title }) => ({ id, title }));
      };

      expect(await openJobs(anaAgent, "unassigned")).toEqual([task]);
      expect(await openJobs(anaAgent, "me")).toEqual([]);

      expect(await mcpToolJson(anaAgent, "claim_task", { jobId })).toEqual({
        id: jobId,
        claimed: true,
      });
      expect((await readJob(jobId)).ownerUserId).toBe(ana.userId);
      expect(await openJobs(anaAgent, "me")).toEqual([task]);

      // Ben can neither take Ana's task nor give it back for her.
      expect(await callMcpTool(benAgent, "claim_task", { jobId })).toMatchObject({
        isError: true,
        body: { error: "task_already_claimed" },
      });
      expect((await callMcpTool(benAgent, "release_task", { jobId })).isError).toBe(true);
      expect((await readJob(jobId)).ownerUserId).toBe(ana.userId);

      expect(await mcpToolJson(anaAgent, "release_task", { jobId })).toEqual({
        id: jobId,
        claimed: false,
      });
      expect((await readJob(jobId)).ownerUserId).toBeNull();
      expect(await openJobs(benAgent, "unassigned")).toEqual([task]);
      await mcpToolJson(benAgent, "claim_task", { jobId });
      expect((await readJob(jobId)).ownerUserId).toBe(ben.userId);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-workflow
  it(
    "runs a translation workflow to the end, once per idempotency key",
    async () => {
      const { project, agent } = await provisionAdminAgent();
      const { projectId } = project;
      const input = {
        type: "string",
        projectId,
        sourceText: "Save changes",
        sourceLocale: "en-US",
        targetLocales: [FRENCH],
        idempotencyKey: randomUUID(),
      };

      const { jobId } = await mcpToolJson<{ jobId: string }>(agent, "run_workflow", input);
      await vi.waitFor(async () => {
        const { job } = await mcpToolJson<{ job: { id: string; status: string } }>(
          agent,
          "get_job",
          { jobId },
        );
        expect(job).toMatchObject({ id: jobId, status: "succeeded" });
      }, BACKGROUND_WORK);

      // The agent did not hear the answer and asks again.
      expect(await mcpToolJson(agent, "run_workflow", input)).toMatchObject({ jobId });
      const jobs = await db
        .select({
          id: schema.jobs.id,
          status: schema.jobs.status,
          outcome: schema.jobs.outcomePayload,
        })
        .from(schema.jobs)
        .where(eq(schema.jobs.projectId, projectId));
      expect(jobs).toEqual([
        {
          id: jobId,
          status: "succeeded",
          outcome: expect.objectContaining({
            translations: [
              expect.objectContaining({ locale: FRENCH, text: "[fr-FR] Save changes" }),
            ],
          }),
        },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-strings
  it(
    "lets a translator draft in their language, but not approve or write in another",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(
        admin,
        [{ key: "home.title", sourceText: "Welcome home", text: "Bienvenue" }],
        { targetLocales: [FRENCH, GERMAN] },
      );
      const { organizationId, projectId } = project;
      // Their team works on the project in French only.
      const translator = await addTeammate(admin, organizationId, "translator", {
        firstName: "Ana",
        lastName: "French",
      });
      await db
        .update(schema.projects)
        .set({ owningTeamLocales: [FRENCH] })
        .where(eq(schema.projects.id, projectId));
      await seedTaskForFile(project, translator.userId, file, [FRENCH]);
      const agent = await signInAgent(page, translator.identity);
      const translationKeyId = file.keyIds["home.title"]!;
      const french = { translationKeyId, targetLocale: FRENCH };
      const german = { translationKeyId, targetLocale: GERMAN };
      const targetText = "Bienvenue à la maison";

      const refusals: Array<[tool: string, args: Record<string, unknown>, error: string]> = [
        ["update_translation", { ...french, targetText, approve: true }, "forbidden"],
        [
          "update_translations",
          { updates: [{ ...french, targetText, approve: true }] },
          "forbidden",
        ],
        ["set_translation_status", { ...french, status: "approved" }, "forbidden"],
        ["set_translation_status", { ...french, status: "rejected" }, "forbidden"],
        ["update_translation", { ...german, targetText }, "locale_forbidden"],
        ["add_translation_comment", { ...german, text: "Hallo" }, "locale_forbidden"],
        ["list_translations", { targetLocale: GERMAN }, "locale_forbidden"],
        [
          "download_translations",
          { sourcePath: file.sourcePath, locale: GERMAN },
          "locale_forbidden",
        ],
      ];
      for (const [tool, args, error] of refusals) {
        expect(
          await callMcpTool(agent, tool, { projectId, ...args }),
          `${tool} ${JSON.stringify(args)}`,
        ).toMatchObject({ isError: true, body: { error } });
      }
      expect(await readTranslations(projectId)).toEqual({
        "home.title": { text: "Bienvenue", status: "needs_review" },
      });
      expect(await readTranslations(projectId, GERMAN)).toEqual({});
      expect(await countRows(schema.projectTranslationComments, projectId)).toBe(0);

      await mcpToolJson(agent, "update_translation", { projectId, ...french, targetText });
      expect(await readTranslations(projectId)).toEqual({
        "home.title": { text: targetText, status: "draft" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-strings
  it(
    "refuses a translator's write to a string outside their open task",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(
        admin,
        [
          { key: "inside", sourceText: "Basket", text: "Corbeille" },
          { key: "outside", sourceText: "Delivery", text: "Livraison" },
        ],
        { targetLocales: [FRENCH, GERMAN] },
      );
      const { organizationId, projectId } = project;
      // On the project's team, so only their task limits what they may write.
      const translator = await addTeammate(admin, organizationId, "translator", {
        firstName: "Ana",
        lastName: "French",
      });
      const inside = { translationKeyId: file.keyIds.inside!, targetLocale: FRENCH };
      const outside = { translationKeyId: file.keyIds.outside!, targetLocale: FRENCH };
      const taskId = await seedStringsTask(project, {
        ownerUserId: translator.userId,
        keyIds: [inside.translationKeyId],
        targetLocales: [FRENCH],
      });
      const agent = await signInAgent(page, translator.identity);

      const refusals: Array<[tool: string, args: Record<string, unknown>]> = [
        ["update_translation", { ...outside, targetText: "Expédition" }],
        ["set_translation_status", { ...outside, status: "needs_review" }],
        // The task is in French only.
        ["update_translation", { ...inside, targetLocale: GERMAN, targetText: "Warenkorb" }],
      ];
      for (const [tool, args] of refusals) {
        expect(
          await callMcpTool(agent, tool, { projectId, ...args }),
          `${tool} ${JSON.stringify(args)}`,
        ).toMatchObject({ isError: true, body: { error: "outside_assigned_task" } });
      }
      // Source files are for the roles that manage projects.
      const filesBefore = await countRows(schema.repositorySourceFiles, projectId);
      expect(
        await callMcpTool(agent, "upload_sources", {
          projectId,
          sourcePath: "locales/translator.json",
          content: '{"added":"Added"}',
        }),
      ).toMatchObject({ isError: true, body: { error: "forbidden" } });
      expect(await countRows(schema.repositorySourceFiles, projectId)).toBe(filesBefore);

      // In a bulk save, only the row outside the task is refused.
      expect(
        await mcpToolJson(agent, "update_translations", {
          projectId,
          updates: [
            { ...outside, targetText: "Expédition" },
            { ...inside, targetText: "Panier" },
          ],
        }),
      ).toMatchObject({
        saved: 1,
        failed: 1,
        results: [{ ok: false, error: "outside_assigned_task" }, { ok: true }],
      });
      const saved = {
        inside: { text: "Panier", status: "draft" },
        outside: { text: "Livraison", status: "needs_review" },
      };
      expect(await readTranslations(projectId)).toEqual(saved);
      expect(await readTranslations(projectId, GERMAN)).toEqual({});

      // Once the task is done, its strings are outside too.
      await updateJobs(db, {
        set: { status: "succeeded" },
        where: eq(schema.jobs.id, taskId),
      });
      expect(
        await callMcpTool(agent, "update_translation", {
          projectId,
          ...inside,
          targetText: "Corbeille",
        }),
      ).toMatchObject({ isError: true, body: { error: "outside_assigned_task" } });
      expect(await readTranslations(projectId)).toEqual(saved);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-access
  it(
    "gives the costs report only to someone with billing access",
    async () => {
      const { page, admin, agent } = await provisionAdminAgent();
      const costs = await mcpToolJson(agent, "get_report", { report: "costs" });
      expect(costs).toMatchObject({
        kind: "costs",
        costs: { totals: { totalUsd: expect.any(String) } },
      });

      for (const role of ["translator", "developer"] as const) {
        const memberAgent = await signInAgent(page, await provisionWorkspaceMember(admin, role));
        expect(await callMcpTool(memberAgent, "get_report", { report: "costs" }), role).toEqual({
          isError: true,
          body: { error: "report_forbidden", message: expect.any(String) },
        });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-access
  it(
    "keeps another team's project out of every tool that takes a project",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "MCP other team E2E");
      const { organizationId, projectId } = project;
      await setProjectTeam(projectId, await createTeam(organizationId, "Other team"));
      const sourcePath = "locales/other-team.json";
      const file = await seedSourceFile(project, sourcePath, [
        { key: "home.title", sourceText: "Welcome home", text: "Bienvenue" },
      ]);
      const issue = await new IssueSheetService(db).createIssue({
        organizationId,
        projectId,
        actorUserId: project.userId,
        body: { title: "Other team's query" },
      });
      // Linked, so that only the project's team keeps their content from the agent.
      const glossary = await seedGlossary(organizationId, {
        concepts: { Welcome: { "en-US": "Welcome", [FRENCH]: "Bienvenue" } },
      });
      await attachGlossary(project, glossary.id);
      // A developer may write in their own projects, so a refusal is about this one.
      const { identity: developer } = await addTeammate(admin, organizationId, "developer", {
        firstName: "Dev",
        lastName: "Eloper",
      });
      const agent = await signInAgent(page, developer);

      const locales = { sourceLocale: "en-US", targetLocale: FRENCH };
      const string = { translationKeyId: file.keyIds["home.title"]!, targetLocale: FRENCH };
      const issueId = issue.id;
      const text = "Bonjour";
      // A tool for one string or query answers that it is not there. `get_knowledge_memory` and
      // `check_guidelines` are not here: they need the workspace-knowledge flag, which the
      // emulator does not have.
      const refusals: Array<[tool: string, args: Record<string, unknown>, error: string]> = [
        ["list_files", {}, "project_not_found"],
        ["list_translations", {}, "project_not_found"],
        ["get_project_status", {}, "project_not_found"],
        ["list_jobs", {}, "project_not_found"],
        ["list_open_jobs", {}, "project_not_found"],
        ["list_project_members", {}, "project_not_found"],
        ["query_translation_memory", { ...locales, sourceText: "Welcome" }, "project_not_found"],
        ["download_translations", { sourcePath, locale: FRENCH }, "project_not_found"],
        ["upload_sources", { sourcePath: "locales/new.json", content: "{}" }, "project_not_found"],
        [
          "run_workflow",
          {
            type: "string",
            sourceText: "Welcome",
            sourceLocale: "en-US",
            targetLocales: [FRENCH],
          },
          "project_not_found",
        ],
        ["create_issue", { title: "From outside" }, "project_not_found"],
        ["list_translation_comments", string, "project_not_found"],
        ["add_translation_comment", { ...string, text }, "project_not_found"],
        ["set_translation_status", { ...string, status: "needs_review" }, "project_not_found"],
        [
          "update_translations",
          { updates: [{ ...string, targetText: text }] },
          "project_not_found",
        ],
        ["get_translation", string, "translation_not_found"],
        ["update_translation", { ...string, targetText: text }, "translation_not_found"],
        ["get_issue", { issueId }, "issue_not_found"],
        ["list_issue_comments", { issueId }, "issue_not_found"],
        ["create_issue_comment", { issueId, body: text }, "issue_not_found"],
        ["update_issue", { issueId, title: "From outside" }, "issue_not_found"],
      ];
      for (const [tool, args, error] of refusals) {
        expect(await callMcpTool(agent, tool, { projectId, ...args }), tool).toMatchObject({
          isError: true,
          body: { error },
        });
      }
      // These answer as they do when there is nothing to find.
      expect(await mcpToolJson(agent, "get_project", { projectId })).toEqual({ project: null });
      expect(
        await mcpToolJson(agent, "query_glossary", {
          ...locales,
          projectId,
          sourceText: "Welcome",
        }),
      ).toEqual({ terms: [] });
      expect(await mcpToolJson(agent, "list_issues", { projectId })).toMatchObject({
        total: 0,
        issues: [],
      });

      expect(await readTranslations(projectId)).toEqual({
        "home.title": { text: "Bienvenue", status: "needs_review" },
      });
      const issues = await db
        .select({ title: schema.issueSheetIssues.title })
        .from(schema.issueSheetIssues)
        .where(eq(schema.issueSheetIssues.projectId, projectId));
      expect(issues).toEqual([{ title: "Other team's query" }]);
      expect(await countRows(schema.issueSheetComments, projectId)).toBe(0);
      expect(await countRows(schema.projectTranslationComments, projectId)).toBe(0);
      expect(await countRows(schema.jobs, projectId)).toBe(0);
      expect(await countRows(schema.repositorySourceFiles, projectId)).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );
});
