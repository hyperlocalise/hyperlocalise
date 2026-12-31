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
 * AI switched off for a workspace, a team or a project. Off wins, so each test checks that the
 * server refuses AI there, whatever the page shows, and that a project outside it goes on. An agent
 * that connected through MCP before the switch must lose what was closed to AI, and nothing else.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { describe, expect, it, vi } from "vite-plus/test";

import { projectFileTreeContextMenuMessages } from "@/packages/files/browsing-files/project-file-tree-context-menu.messages";
import { aiSwitchMessages } from "@/packages/ai/switching-ai/ai-switch.messages";
import { chatDockMessages } from "@/components/app-shell/chat-dock/chat-dock.messages";
import { db, schema } from "@/lib/database/client";

import { waitForDone } from "../helpers/done-mark";
import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { readTranslations, SAVED, seedSourceFile } from "../helpers/content-editor-fixture";
import { readDictionaries, seedDictionary } from "../helpers/dictionary-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { attachGlossary } from "../helpers/glossary-access-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  attachMemory,
  createTeam,
  readGlossary,
  readMemoryEntries,
  seedGlossary,
  seedMemory,
  seedMemoryEntries,
  setProjectTeam,
} from "../helpers/library-fixture";
import { expectRefusals, signInAgent } from "../helpers/mcp-agent";
import { callMcpTool, listMcpProjects, mcpToolJson } from "../helpers/mcp-client";
import { readBranches, readStringRows } from "../helpers/project-branches";
import {
  fileMenuItem,
  gotoFilesPage,
  openFileMenu,
  readSourceFiles,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { createApiKey, publicApiRequest } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { openGeneralSettings } from "../helpers/workspace-settings";

const TEST_TIMEOUT_MS = 180_000;
const FILE = "messages.json";
const ENGLISH = "en-US";
const FRENCH = "fr-FR";

type Scope = "workspace" | "team" | "project";

function aiSwitch(page: Page, scope: Scope) {
  return page
    .getByTestId(`ai-switch-${scope}`)
    .getByRole("switch", { name: uiText(aiSwitchMessages.label), exact: true });
}

async function switchAiOff(page: Page, scope: Scope) {
  const control = aiSwitch(page, scope);
  await waitForSettledPage(page);
  await control.click();
  await vi.waitFor(async () => expect(await control.isChecked()).toBe(false), SAVED);
  await waitForDone(page, doneMarkMessages.saved);
}

/** Switches AI back on, which asks for a confirmation first. */
async function switchAiOn(page: Page, scope: Scope) {
  const control = aiSwitch(page, scope);
  await control.click();
  await page.getByRole("button", { name: uiText(aiSwitchMessages.confirm) }).click();
  await vi.waitFor(async () => expect(await control.isChecked()).toBe(true), SAVED);
}

/** Asks for an AI translation with an API key, and returns the status and the error code. */
async function requestTranslation(apiKey: string, projectId: string) {
  const response = await publicApiRequest(apiKey, "/v1/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "string",
      projectId,
      stringInput: { sourceText: "Save", sourceLocale: "en-US", targetLocales: ["fr-FR"] },
    }),
  });
  const body = (await response.json()) as { error?: string };
  return { status: response.status, error: body.error };
}

const REFUSED = { status: 403, error: "ai_disabled" };

describe("the AI switch", () => {
  useE2eBrowser();

  // @journey people.ai
  // @journey people.ai.back
  it(
    "stops AI in the whole workspace until an admin switches it back on",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "AI switch E2E");
      const { secret } = await createApiKey(page, admin);
      const newChat = page.getByRole("button", {
        name: uiText(chatDockMessages.newChat),
        exact: true,
      });

      await openGeneralSettings(page, admin.organizationSlug);
      await newChat.waitFor({ state: "visible" });
      await switchAiOff(page, "workspace");
      await newChat.waitFor({ state: "hidden" });
      expect(await requestTranslation(secret, project.projectId)).toEqual(REFUSED);

      await page.reload({ waitUntil: "domcontentloaded" });
      await waitForSettledPage(page);
      const control = aiSwitch(page, "workspace");
      expect(await control.isChecked()).toBe(false);

      await control.click();
      await page.getByRole("button", { name: uiText(aiSwitchMessages.cancel) }).click();
      expect(await control.isChecked()).toBe(false);
      expect(await requestTranslation(secret, project.projectId)).toEqual(REFUSED);

      await switchAiOn(page, "workspace");
      await newChat.waitFor({ state: "visible" });
      expect(await requestTranslation(secret, project.projectId)).toMatchObject({ status: 201 });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.ai.team
  it(
    "stops AI in a team's projects, and in no other team's",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const inTeam = await provisionNativeProjectFixture(admin, "Team AI off E2E");
      const outside = await provisionNativeProjectFixture(admin, "Team AI on E2E");
      const teamId = await createTeam(inTeam.organizationId, "Legal");
      await setProjectTeam(inTeam.projectId, teamId);
      const { secret } = await createApiKey(page, admin);

      await openPage(
        page,
        organizationPath(admin.organizationSlug, `/settings/teams/${teamId}`),
        "ai-switch-team",
      );
      await switchAiOff(page, "team");

      expect(await requestTranslation(secret, inTeam.projectId)).toEqual(REFUSED);
      expect(await requestTranslation(secret, outside.projectId)).toMatchObject({ status: 201 });

      // The project's own switch is still on, and says that the team's wins.
      await openPage(
        page,
        organizationPath(admin.organizationSlug, `/projects/${inTeam.projectId}/settings`),
        "ai-switch-project",
      );
      expect(await aiSwitch(page, "project").isChecked()).toBe(true);
      await page.getByText(uiText(aiSwitchMessages.offForTeam)).waitFor({ state: "visible" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.ai.project
  it(
    "stops AI in one project and takes its AI actions away",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const off = await provisionNativeProjectFixture(admin, "Project AI off E2E");
      const on = await provisionNativeProjectFixture(admin, "Project AI on E2E");
      const { secret } = await createApiKey(page, admin);
      await uploadFileInBrowser(page, off, {
        name: FILE,
        mimeType: "application/json",
        content: JSON.stringify({ save: "Save" }),
      });
      const translate = fileMenuItem(page, projectFileTreeContextMenuMessages.translateWithAgent);
      await openFileMenu(page, FILE);
      await translate.waitFor({ state: "visible" });

      await openPage(
        page,
        organizationPath(admin.organizationSlug, `/projects/${off.projectId}/settings`),
        "ai-switch-project",
      );
      await switchAiOff(page, "project");

      expect(await requestTranslation(secret, off.projectId)).toEqual(REFUSED);
      expect(await requestTranslation(secret, on.projectId)).toMatchObject({ status: 201 });

      await gotoFilesPage(page, off);
      await openFileMenu(page, FILE);
      await fileMenuItem(page, projectFileTreeContextMenuMessages.openEditor).waitFor({
        state: "visible",
      });
      await vi.waitFor(async () => expect(await translate.count()).toBe(0), SAVED);
    },
    TEST_TIMEOUT_MS,
  );
});

type AgentProject = NativeProjectFixture & { translationKeyId: string };

/** A project with one string and its French draft, for an agent to read and change. */
async function provisionAgentProject(admin: EmulatorIdentity, name: string): Promise<AgentProject> {
  const project = await provisionNativeProjectFixture(admin, name);
  const { keyIds } = await seedSourceFile(project, FILE, [
    { key: "save", sourceText: "Save", text: "Sauver", status: "draft" },
  ]);
  return { ...project, translationKeyId: keyIds.save! };
}

/** Everything in a project that the refused writes would change. */
async function readProjectState(projectId: string) {
  const [project] = await db
    .select({ description: schema.projects.description })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId));
  return {
    project,
    strings: await readStringRows(projectId, "main"),
    files: await readSourceFiles(projectId),
    branches: await readBranches(projectId),
  };
}

/** Reads the project with tools that use the database and one that calls go-svc. */
async function expectAgentReads(agent: string, { projectId, translationKeyId }: AgentProject) {
  expect(await listMcpProjects(agent)).toContain(projectId);
  expect(await mcpToolJson(agent, "get_project", { projectId })).toMatchObject({
    project: { id: projectId },
  });
  expect(await mcpToolJson(agent, "list_translations", { projectId })).toMatchObject({
    translations: [{ id: translationKeyId, sourceText: "Save" }],
  });
  await mcpToolJson(agent, "branches", { project: projectId });
}

/** Changes the project with a tool that writes to the database and one that calls go-svc. */
async function expectAgentWrites(agent: string, { projectId, translationKeyId }: AgentProject) {
  await mcpToolJson(agent, "update_translation", {
    projectId,
    translationKeyId,
    targetLocale: FRENCH,
    targetText: "Enregistrer",
  });
  expect(await readTranslations(projectId)).toEqual({
    save: { text: "Enregistrer", status: "draft" },
  });
  await mcpToolJson(agent, "update_project", { id: projectId, description: "By an agent" });
  expect((await readProjectState(projectId)).project).toEqual({ description: "By an agent" });
}

/** Checks that the agent can neither find, read nor change the project, and that nothing is saved. */
async function expectClosedToAgent(agent: string, { projectId, translationKeyId }: AgentProject) {
  const before = await readProjectState(projectId);

  expect(await listMcpProjects(agent)).not.toContain(projectId);
  expect(await mcpToolJson(agent, "get_project", { projectId })).toEqual({ project: null });
  await expectRefusals(agent, "admin with AI off", [
    // Tools that use the database answer as if the project is not there.
    ["list_translations", { projectId }, "project_not_found"],
    [
      "update_translation",
      { projectId, translationKeyId, targetLocale: FRENCH, targetText: "Enregistrer" },
      "translation_not_found",
    ],
    [
      "upload_sources",
      { projectId, sourcePath: "locales/new.json", content: JSON.stringify({ open: "Open" }) },
      "project_not_found",
    ],
    // Tools that call go-svc say why.
    ["branches", { project: projectId }, "ai_disabled"],
    ["create_branch", { project: projectId, name: "by-an-agent" }, "ai_disabled"],
    ["update_project", { id: projectId, description: "By an agent" }, "ai_disabled"],
  ]);

  expect(await readProjectState(projectId)).toEqual(before);
}

/** The names of the glossaries, memories, dictionaries and guidelines that the agent can list. */
async function listAgentLibraries(agent: string) {
  type Named = { name: string };
  const { glossaries } = await mcpToolJson<{ glossaries: Named[] }>(agent, "list_glossaries");
  const { translationMemories } = await mcpToolJson<{ translationMemories: Named[] }>(
    agent,
    "translation_memories",
  );
  const { dictionaries } = await mcpToolJson<{ dictionaries: Named[] }>(agent, "dictionaries");
  const { documents } = await mcpToolJson<{ documents: Array<{ title: string }> }>(
    agent,
    "guidelines",
  );
  const names = (rows: Named[]) => rows.map(({ name }) => name).sort();
  return {
    glossaries: names(glossaries),
    memories: names(translationMemories),
    dictionaries: names(dictionaries),
    guidelines: documents.map(({ title }) => title).sort(),
  };
}

/** Adds one library of each kind with this name, and has these projects use them. */
async function seedLibraries(
  agent: string,
  name: string,
  projects: readonly [NativeProjectFixture, ...NativeProjectFixture[]],
) {
  const { organizationId } = projects[0];
  const glossary = await seedGlossary(organizationId, {
    name,
    concepts: { trial: { [ENGLISH]: "trial", [FRENCH]: "essai" } },
  });
  const memory = await seedMemory(organizationId, name);
  await seedMemoryEntries(memory.id, { Save: "Sauver" });
  const dictionary = await seedDictionary(organizationId, {
    name,
    words: [{ locale: FRENCH, word: "Zarvolin" }],
    projects,
  });
  const { document } = await mcpToolJson<{ document: { id: string } }>(agent, "upload_guideline", {
    filename: `${name}.txt`,
    title: name,
    content: "Keep it short.",
  });
  for (const project of projects) {
    await attachGlossary(project, glossary.id);
    await attachMemory(project, memory.id);
    await mcpToolJson(agent, "assign_guideline", { id: document.id, project: project.projectId });
  }
  return {
    glossaryId: glossary.id,
    memoryId: memory.id,
    dictionaryId: dictionary.id,
    guidelineId: document.id,
  };
}

describe("the AI switch and agents connected through MCP", () => {
  useE2eBrowser();

  // @journey dev.assistant > people.ai > people.ai.back
  it(
    "refuses a connected agent while the workspace has AI off",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionAgentProject(admin, "MCP workspace AI E2E");
      const { projectId, translationKeyId } = project;
      const agent = await signInAgent(page, admin);
      await expectAgentReads(agent, project);

      await openGeneralSettings(page, admin.organizationSlug);
      await switchAiOff(page, "workspace");
      const before = await readProjectState(projectId);
      const calls: Array<[tool: string, args: Record<string, unknown>]> = [
        ["list_projects", {}],
        ["branches", { project: projectId }],
        [
          "update_translation",
          { projectId, translationKeyId, targetLocale: FRENCH, targetText: "Enregistrer" },
        ],
      ];
      for (const [tool, args] of calls) {
        // The server refuses the request itself, so no tool gets to answer.
        await expect(callMcpTool(agent, tool, args), tool).rejects.toMatchObject({
          code: REFUSED.status,
          message: expect.stringContaining(`"error":"${REFUSED.error}"`),
        });
      }
      expect(await readProjectState(projectId)).toEqual(before);

      await switchAiOn(page, "workspace");
      await expectAgentReads(agent, project);
      await expectAgentWrites(agent, project);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant > people.ai.team
  it(
    "closes a team's projects to a connected agent, and no other team's",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const inTeam = await provisionAgentProject(admin, "MCP team AI off E2E");
      const outside = await provisionAgentProject(admin, "MCP team AI on E2E");
      const teamId = await createTeam(inTeam.organizationId, "Legal");
      await setProjectTeam(inTeam.projectId, teamId);
      const agent = await signInAgent(page, admin);
      await expectAgentReads(agent, inTeam);

      await openPage(
        page,
        organizationPath(admin.organizationSlug, `/settings/teams/${teamId}`),
        "ai-switch-team",
      );
      await switchAiOff(page, "team");

      await expectClosedToAgent(agent, inTeam);
      await expectAgentReads(agent, outside);
      await expectAgentWrites(agent, outside);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant > people.ai.project
  it(
    "closes one project to a connected agent, with the libraries only that project uses",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const off = await provisionAgentProject(admin, "MCP project AI off E2E");
      const on = await provisionAgentProject(admin, "MCP project AI on E2E");
      const { organizationId } = off;
      const agent = await signInAgent(page, admin);
      await expectAgentReads(agent, off);
      const closed = await seedLibraries(agent, "Contracts", [off]);
      await seedLibraries(agent, "Shared", [off, on]);
      const both = ["Contracts", "Shared"];
      expect(await listAgentLibraries(agent)).toEqual({
        glossaries: both,
        memories: both,
        dictionaries: both,
        guidelines: both,
      });
      const { entries } = await mcpToolJson<{ entries: Array<{ id: string }> }>(
        agent,
        "translation_memory",
        { id: closed.memoryId },
      );

      await openPage(
        page,
        organizationPath(admin.organizationSlug, `/projects/${off.projectId}/settings`),
        "ai-switch-project",
      );
      await switchAiOff(page, "project");

      await expectClosedToAgent(agent, off);
      await expectAgentReads(agent, on);
      await expectAgentWrites(agent, on);

      // A library that a project with AI on uses too stays open.
      const shared = ["Shared"];
      expect(await listAgentLibraries(agent)).toEqual({
        glossaries: shared,
        memories: shared,
        dictionaries: shared,
        guidelines: shared,
      });
      const readLibraries = async () => ({
        glossary: await readGlossary(closed.glossaryId),
        memory: await readMemoryEntries(closed.memoryId),
        dictionaries: await readDictionaries(organizationId),
      });
      const before = await readLibraries();
      const { glossaryId } = closed;
      const pair = { sourceLocale: ENGLISH, targetLocale: FRENCH };
      await expectRefusals(agent, "admin with AI off", [
        ["query_glossary", { glossaryId, ...pair, sourceText: "trial" }, "glossary_not_found"],
        [
          "create_glossary_concept",
          { glossaryId, ...pair, sourceTerm: "invoice", targetTerm: "facture" },
          "glossary_not_found",
        ],
        ["translation_memory", { id: closed.memoryId }, "memory_not_found"],
        [
          "update_translation_memory_entry",
          { memory: closed.memoryId, entry: entries[0]!.id, targetText: "Enregistrer" },
          "memory_not_found",
        ],
        ["dictionary", { id: closed.dictionaryId }, "dictionary_not_found"],
        [
          "update_dictionary",
          { id: closed.dictionaryId, addWords: [{ locale: FRENCH, word: "Quillmark" }] },
          "dictionary_not_found",
        ],
        ["guidelines", { id: closed.guidelineId }, "guideline_not_found"],
      ]);
      expect(await readLibraries()).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );
});
