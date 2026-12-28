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
 * What an agent does with QA scans, glossaries, translation memories, dictionaries, guidelines and
 * automations through the MCP tools: each write is read back from the database, and one effect of
 * each resource is looked up in the editor or on its page. The last tests go through the same tools
 * as people who may not use them.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { WORKSPACE_KNOWLEDGE_FLAG } from "@/lib/flags/workos-flag-entities";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { openAutomation, readAutomation } from "../helpers/automation-fixture";
import {
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { expectEditorFlags, readDictionaries } from "../helpers/dictionary-fixture";
import { conceptCard, openEditorTool, waitForTmMatch } from "../helpers/editor-glossary-tm-fixture";
import { attachGlossary, readGlossaryProjectIds } from "../helpers/glossary-access-fixture";
import { assignedProjectIds, INDEXED, waitUntilIndexed } from "../helpers/guideline-fixture";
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
import { addAgentTeammate, expectRefusals, signInAgent, type Refusal } from "../helpers/mcp-agent";
import { callMcpTool, mcpToolJson } from "../helpers/mcp-client";
import { damagedPdfFile } from "../helpers/pdf-file";
import {
  findingRow,
  openProjectQa,
  PROBLEM_KEYS,
  provisionQaProject,
  readRunFindings,
  readRuns,
  waitForNextRun,
} from "../helpers/qa-findings-fixture";
import { readProjectQueries } from "../helpers/query-fixture";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const ENGLISH = "en-US";
const FRENCH = "fr-FR";

type QaReport = {
  report: { id: string; status: string; findingCount: number };
  findings: Array<{
    id: string;
    key: string;
    checkType: string;
    status: string;
    message: string;
  }>;
};
type Concordance = {
  glossaryTerms: Array<{ source: string; target: string }>;
  translationMemoryMatches: Array<{ sourceText: string; targetText: string }>;
};

/** A new workspace with a seeded French file, and an agent signed in as its admin. */
async function provisionAgentWithStrings(strings: readonly SeededString[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(admin, strings);
  const agent = await signInAgent(page, admin);
  return { page, admin, project, agent, sourcePath: file.sourcePath };
}

/** Starts a scan with `qa_start` and waits until it has succeeded. */
async function scan(agent: string, projectId: string) {
  const { length: before } = await readRuns(projectId);
  const { runId } = await mcpToolJson<{ runId: string }>(agent, "qa_start", {
    project: projectId,
  });
  const run = await waitForNextRun(projectId, before);
  expect(run.id).toBe(runId);
  return runId;
}

describe("MCP tools for QA, glossaries, memories, dictionaries and guidelines", () => {
  useE2eBrowser();

  // @journey dev.assistant-qa
  it(
    "scans a project, ignores a finding, files a query for another, and turns a check off",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      const { projectId } = project;
      const agent = await signInAgent(page, admin);
      const target = { project: projectId };
      await expectRefusals(agent, "admin before the first scan", [
        ["qa_report", target, "qa_report_not_found"],
      ]);

      const runId = await scan(agent, projectId);
      expect(await mcpToolJson(agent, "qa_reports", target)).toMatchObject({
        reports: [{ id: runId, status: "succeeded", findingCount: 3 }],
      });
      const { findings } = await mcpToolJson<QaReport>(agent, "qa_report", target);
      const stored = await readRunFindings(runId);
      const summaryOf = ({
        id,
        key,
        checkType,
        status,
      }: Omit<QaReport["findings"][number], "message">) => ({
        id,
        key,
        checkType,
        status,
      });
      const byKey = (a: { key: string }, b: { key: string }) => a.key.localeCompare(b.key);
      expect(findings.map(summaryOf).sort(byKey)).toEqual(
        stored.map((finding) => summaryOf(finding)).sort(byKey),
      );
      const idOf = Object.fromEntries(findings.map(({ key, id }) => [key, id]));
      expect(Object.keys(idOf).sort()).toEqual(Object.values(PROBLEM_KEYS).sort());

      await openProjectQa(page, project);
      for (const key of Object.values(PROBLEM_KEYS)) {
        await findingRow(page, key).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }

      const ignored = { finding: idOf[PROBLEM_KEYS.glossary], status: "ignored" };
      await expectRefusals(agent, "admin without a reason", [
        ["qa_review_finding", ignored, "invalid_input"],
      ]);
      await mcpToolJson(agent, "qa_review_finding", { ...ignored, reason: "The client asked" });
      expect(await readRunFindings(runId)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: PROBLEM_KEYS.glossary,
            status: "ignored",
            ignoreReason: "The client asked",
            reviewedByUserId: project.userId,
          }),
        ]),
      );

      const promoted = { ...target, findings: [idOf[PROBLEM_KEYS.spelling]] };
      expect(await mcpToolJson(agent, "qa_promote_findings", promoted)).toMatchObject({
        created: 1,
        linked: 0,
      });
      // The finding has a query now, so the same call finds that one.
      expect(await mcpToolJson(agent, "qa_promote_findings", promoted)).toMatchObject({
        created: 0,
        linked: 1,
      });
      expect(await readProjectQueries(projectId)).toHaveLength(1);

      await mcpToolJson(agent, "qa_update_settings", {
        ...target,
        checks: { numbers_mismatch: { enabled: false } },
      });
      const [settings] = await db
        .select({ policy: schema.projects.qaCheckPolicy })
        .from(schema.projects)
        .where(eq(schema.projects.id, projectId));
      expect(settings!.policy).toMatchObject({ numbers_mismatch: { enabled: false } });
      const nextRunId = await scan(agent, projectId);
      const next = await mcpToolJson<QaReport>(agent, "qa_report", target);
      expect(next.report.id).toBe(nextRunId);
      expect(Object.fromEntries(next.findings.map(({ key, status }) => [key, status]))).toEqual({
        [PROBLEM_KEYS.glossary]: "ignored",
        [PROBLEM_KEYS.spelling]: "open",
      });
      await openProjectQa(page, project);
      await findingRow(page, PROBLEM_KEYS.spelling).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      expect(await findingRow(page, PROBLEM_KEYS.numbers).count()).toBe(0);
      await expectRefusals(agent, "admin with a finding of the last scan", [
        [
          "qa_review_finding",
          { finding: idOf[PROBLEM_KEYS.spelling], status: "ignored", reason: "Too late" },
          "qa_finding_stale",
        ],
      ]);

      // A check of one text saves nothing.
      const translations = await readTranslations(projectId);
      expect(
        await mcpToolJson(agent, "validate_segment", {
          ...target,
          sourceText: "Hello {name}",
          targetText: "Bonjour",
          targetLocale: FRENCH,
        }),
      ).toMatchObject({
        checks: expect.arrayContaining([
          expect.objectContaining({ checkType: "placeholder_mismatch", severity: "error" }),
        ]),
        blockingCount: 1,
      });
      expect(await readTranslations(projectId)).toEqual(translations);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-library
  it(
    "makes a glossary and changes a memory entry, which the editor then suggests",
    async () => {
      const { page, project, agent, sourcePath } = await provisionAgentWithStrings([
        { key: "trial", sourceText: "Start your trial" },
        { key: "save", sourceText: "Save changes" },
      ]);
      const { organizationId, projectId } = project;
      const { glossary } = await mcpToolJson<{ glossary: { id: string } }>(
        agent,
        "create_glossary",
        { name: "Product", sourceLocale: ENGLISH },
      );
      const term = {
        glossaryId: glossary.id,
        sourceLocale: ENGLISH,
        sourceTerm: "trial",
        targetLocale: FRENCH,
        targetTerm: "essai",
      };
      await mcpToolJson(agent, "create_glossary_concept", term);
      await mcpToolJson(agent, "update_glossary", {
        id: glossary.id,
        name: "Product terms",
        addProjects: [projectId],
      });
      const content = { trial: { [ENGLISH]: "trial", [FRENCH]: "essai" } };
      expect(await readGlossary(glossary.id)).toEqual(content);
      expect(await readGlossaryProjectIds(glossary.id)).toEqual([projectId]);
      const [stored] = await db
        .select({ name: schema.glossaries.name })
        .from(schema.glossaries)
        .where(eq(schema.glossaries.id, glossary.id));
      expect(stored).toEqual({ name: "Product terms" });

      await expectRefusals(agent, "admin", [
        ["create_glossary_concept", term, "duplicate_glossary_concept_term"],
        [
          "create_glossary_concept",
          { ...term, sourceLocale: "de-DE", sourceTerm: "Test" },
          "invalid_glossary_payload",
        ],
      ]);
      // The answer names the field that is empty.
      await expect(
        callMcpTool(agent, "create_glossary_concept", {
          ...term,
          sourceTerm: "cart",
          targetTerm: "",
        }),
      ).rejects.toThrow(/targetTerm/);
      expect(await readGlossary(glossary.id)).toEqual(content);

      // No tool makes a memory or adds an entry: an approval does that.
      const memory = await seedMemory(organizationId, "Interface");
      await seedMemoryEntries(memory.id, { "Save changes": "Sauver" });
      await attachMemory(project, memory.id);
      expect(await mcpToolJson(agent, "translation_memories")).toMatchObject({
        translationMemories: [{ id: memory.id, name: "Interface", segmentCount: 1 }],
      });
      const { entries } = await mcpToolJson<{ entries: Array<{ id: string }> }>(
        agent,
        "translation_memory",
        { id: memory.id },
      );
      const entryId = entries[0]!.id;
      await mcpToolJson(agent, "update_translation_memory_entry", {
        memory: memory.id,
        entry: entryId,
        targetText: "Enregistrer",
      });
      expect(await readMemoryEntries(memory.id)).toEqual([
        "en-US>fr-FR: Save changes → Enregistrer (approved)",
      ]);

      const inProject = { project: projectId, targetLocale: FRENCH };
      expect(
        await mcpToolJson<Concordance>(agent, "concordance", {
          ...inProject,
          sourceText: "Start your trial",
        }),
      ).toMatchObject({ glossaryTerms: [{ source: "trial", target: "essai" }] });
      expect(
        await mcpToolJson<Concordance>(agent, "concordance", {
          ...inProject,
          sourceText: "Save changes",
        }),
      ).toMatchObject({ translationMemoryMatches: [{ targetText: "Enregistrer" }] });

      // The match a translator sees in the editor can be changed from there too.
      const segment = { project: projectId, entryId };
      const { source } = await mcpToolJson<{ source: { id: string; version: number } }>(
        agent,
        "get_tm_segment",
        segment,
      );
      const change = (text: string) => ({
        ...segment,
        sourceText: "Save changes",
        records: [{ id: source.id, text, expectedVersion: source.version }],
      });
      await mcpToolJson(agent, "update_tm_segment", change("Enregistrer tout"));
      await expectRefusals(agent, "admin with an old version", [
        ["update_tm_segment", change("Garder"), "stale_memory_entry"],
      ]);
      expect(await readMemoryEntries(memory.id)).toEqual([
        "en-US>fr-FR: Save changes → Enregistrer tout (approved)",
      ]);

      await openContentEditor(page, project, sourcePath);
      await openRow(editorRow(page, "Start your trial"));
      await openEditorTool(page, "glossary");
      await conceptCard(page, "trial").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await openRow(editorRow(page, "Save changes"));
      await openEditorTool(page, "tm");
      await waitForTmMatch(page, "Enregistrer tout");

      await mcpToolJson(agent, "delete_tm_segment_record", { ...segment, recordId: source.id });
      expect(await readMemoryEntries(memory.id)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-library
  it(
    "adds a dictionary word, which the editor and the next scan accept",
    async () => {
      const { page, project, agent, sourcePath } = await provisionAgentWithStrings([
        // "Zarvolin" is a made-up brand, and "espacce" is misspelled.
        { key: "welcome", sourceText: "Welcome", text: "Bienvenue chez Zarvolin espacce" },
      ]);
      const { organizationId, projectId } = project;
      const editor = { project, sourcePath, sourceText: "Welcome" };
      await expectEditorFlags(page, editor, ["Zarvolin", "espacce"]);

      const { dictionary } = await mcpToolJson<{ dictionary: { id: string } }>(
        agent,
        "create_dictionary",
        { name: "Brands" },
      );
      const word = { id: dictionary.id, addWords: [{ locale: FRENCH, word: "Zarvolin" }] };
      await mcpToolJson(agent, "update_dictionary", { ...word, addProjects: [projectId] });
      expect(await readDictionaries(organizationId)).toMatchObject([
        {
          name: "Brands",
          words: [{ locale: FRENCH, word: "Zarvolin" }],
          projectIds: [projectId],
        },
      ]);
      await expectRefusals(agent, "admin", [["update_dictionary", word, "dictionary_word_exists"]]);
      expect(await mcpToolJson(agent, "dictionaries", { project: projectId })).toMatchObject({
        dictionaries: [{ id: dictionary.id, wordCount: 1 }],
      });
      expect(await mcpToolJson(agent, "dictionary", { id: "Brands" })).toMatchObject({
        words: [{ locale: FRENCH, word: "Zarvolin" }],
      });

      await expectEditorFlags(page, editor, ["espacce"]);
      await scan(agent, projectId);
      const { findings } = await mcpToolJson<QaReport>(agent, "qa_report", {
        project: projectId,
        checkType: "spelling",
      });
      expect(findings).toHaveLength(1);
      expect(findings[0]!.message).toContain("espacce");
      expect(findings[0]!.message).not.toContain("Zarvolin");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-library
  // @journey guide.check.assistant > guide.upload.refused
  it(
    "uploads a guideline, checks copy against it, and says why a damaged one failed",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const { project } = await provisionEditorFixture(admin, []);
      const { projectId } = project;
      await enableWorkspaceFlag(admin, WORKSPACE_KNOWLEDGE_FLAG);
      const agent = await signInAgent(page, admin);
      // The AI mock reports the word that a guideline forbids this way.
      const word = `Zarvolin${randomUUID().slice(0, 8)}`;
      const content = `Never write ${word} in checkout copy. MOCK_AI_FORBID_${word}`;

      const { document } = await mcpToolJson<{ document: { id: string } }>(
        agent,
        "upload_guideline",
        { filename: "checkout.txt", content, title: "Checkout style" },
      );
      await waitUntilIndexed(document.id, content);
      const check = () =>
        mcpToolJson(agent, "check_guidelines", {
          projectId,
          sourceLocale: ENGLISH,
          targetLocale: FRENCH,
          segments: [{ id: "pay", source: `Pay with ${word}`, target: `Payer avec ${word}` }],
        });
      expect(await check()).toMatchObject({ findings: [] });

      await mcpToolJson(agent, "assign_guideline", { id: document.id, project: projectId });
      expect(await assignedProjectIds(document.id)).toEqual([projectId]);
      expect(await mcpToolJson(agent, "guidelines", { id: "Checkout style" })).toMatchObject({
        documents: [
          { id: document.id, status: "ready", errorCode: null, content, projectIds: [projectId] },
        ],
      });
      expect(await check()).toMatchObject({
        findings: [
          { segmentId: "pay", field: "source", message: expect.stringContaining(word) },
          { segmentId: "pay", field: "target", message: expect.stringContaining(word) },
        ],
      });

      await mcpToolJson(agent, "unassign_guideline", { id: document.id, project: projectId });
      expect(await assignedProjectIds(document.id)).toEqual([]);
      expect(await check()).toMatchObject({ findings: [] });

      const { document: damaged } = await mcpToolJson<{ document: { id: string } }>(
        agent,
        "upload_guideline",
        { filename: "damaged.pdf", contentBase64: damagedPdfFile().toString("base64") },
      );
      await vi.waitFor(async () => {
        expect(await mcpToolJson(agent, "guidelines", { id: damaged.id })).toMatchObject({
          documents: [{ status: "failed", errorCode: "malformed", content: "" }],
        });
      }, INDEXED);
      await expectRefusals(agent, "admin", [
        ["upload_guideline", { filename: "copy.txt", contentBase64: "@@" }, "invalid_input"],
      ]);
      const documents = await db
        .select({ filename: schema.guidelineDocuments.filename })
        .from(schema.guidelineDocuments)
        .where(eq(schema.guidelineDocuments.organizationId, project.organizationId));
      expect(documents.map(({ filename }) => filename).sort()).toEqual([
        "checkout.txt",
        "damaged.pdf",
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-automation
  it(
    "makes, changes and deletes an automation",
    async () => {
      const { page, project, agent } = await provisionAgentWithStrings([]);
      const { projectId } = project;
      const { automation } = await mcpToolJson<{ automation: { id: string } }>(
        agent,
        "create_automation",
        { name: "Weekly review", instructions: "List new strings", project: projectId },
      );
      const { id } = automation;
      expect(await readAutomation(id)).toMatchObject({
        name: "Weekly review",
        instructions: "List new strings",
        status: "paused",
        projectId,
      });
      await mcpToolJson(agent, "update_automation", {
        id,
        name: "Monday review",
        status: "active",
      });
      expect(await readAutomation(id)).toMatchObject({
        name: "Monday review",
        instructions: "List new strings",
        status: "active",
      });
      expect(await mcpToolJson(agent, "automations", { project: projectId })).toMatchObject({
        automations: [{ id, name: "Monday review", status: "active" }],
      });
      expect(await mcpToolJson(agent, "automation_skills")).toMatchObject({
        skills: expect.arrayContaining([expect.objectContaining({ id: expect.any(String) })]),
      });
      await openAutomation(page, project.organizationSlug, id);

      await mcpToolJson(agent, "delete_automation", { id });
      expect(await readAutomation(id)).toMatchObject({ status: "archived" });
      expect(await mcpToolJson(agent, "automations", { project: projectId })).toMatchObject({
        automations: [{ id, status: "archived" }],
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-access
  it(
    "gives a translator, a reviewer, a developer and a member what the app gives them",
    async () => {
      const { page, admin, project, agent } = await provisionAgentWithStrings([
        { key: "trial", sourceText: "Your trial lasts 14 days", text: "Votre essai dure 15 jours" },
      ]);
      const { organizationId, projectId } = project;
      const glossary = await seedGlossary(organizationId, {
        concepts: { trial: { [ENGLISH]: "trial", [FRENCH]: "essai" } },
      });
      await attachGlossary(project, glossary.id);
      const memory = await seedMemory(organizationId);
      await seedMemoryEntries(memory.id, { "Save changes": "Enregistrer" });
      const { entries } = await mcpToolJson<{ entries: Array<{ id: string }> }>(
        agent,
        "translation_memory",
        { id: memory.id },
      );
      const { dictionary } = await mcpToolJson<{ dictionary: { id: string } }>(
        agent,
        "create_dictionary",
        { name: "Brands" },
      );
      const { document } = await mcpToolJson<{ document: { id: string } }>(
        agent,
        "upload_guideline",
        { filename: "style.txt", content: "Keep it short." },
      );
      const { automation } = await mcpToolJson<{ automation: { id: string } }>(
        agent,
        "create_automation",
        { name: "Weekly review", instructions: "List new strings", project: projectId },
      );
      const target = { project: projectId };
      await mcpToolJson(agent, "qa_update_settings", {
        ...target,
        checks: { numbers_mismatch: { enabled: true, severity: "error" } },
      });
      const runId = await scan(agent, projectId);
      const [finding] = await readRunFindings(runId);

      const readState = async () => ({
        dictionaries: await readDictionaries(organizationId),
        glossary: await readGlossary(glossary.id),
        memory: await readMemoryEntries(memory.id),
        guidelineProjects: await assignedProjectIds(document.id),
        automation: await readAutomation(automation.id),
        findings: await readRunFindings(runId),
        queries: await readProjectQueries(projectId),
        runs: (await readRuns(projectId)).length,
      });
      const before = await readState();

      const guidelines: Refusal[] = [
        // A refusal, and not an empty list, which would say that the workspace has none.
        ["guidelines", {}, "forbidden"],
        ["guidelines", { id: document.id }, "forbidden"],
        ["upload_guideline", { filename: "new.txt", content: "New" }, "forbidden"],
        ["assign_guideline", { id: document.id, ...target }, "forbidden"],
        ["unassign_guideline", { id: document.id, ...target }, "forbidden"],
      ];
      const libraries: Refusal[] = [
        ["create_dictionary", { name: "Mine" }, "forbidden"],
        [
          "update_dictionary",
          { id: dictionary.id, addWords: [{ locale: FRENCH, word: "Zarvolin" }] },
          "forbidden",
        ],
        ["update_glossary", { id: glossary.id, name: "Mine" }, "forbidden"],
        [
          "create_glossary_concept",
          {
            glossaryId: glossary.id,
            sourceLocale: ENGLISH,
            sourceTerm: "cart",
            targetLocale: FRENCH,
            targetTerm: "panier",
          },
          "forbidden",
        ],
        [
          "update_translation_memory_entry",
          { memory: memory.id, entry: entries[0]!.id, targetText: "Sauver" },
          "forbidden",
        ],
      ];
      const automations: Refusal[] = [
        ["create_automation", { name: "Mine", instructions: "Do it" }, "forbidden"],
        ["update_automation", { id: automation.id, name: "Mine" }, "forbidden"],
        ["delete_automation", { id: automation.id }, "forbidden"],
      ];
      const settings: Refusal = [
        "qa_update_settings",
        { ...target, checks: { numbers_mismatch: { enabled: false } } },
        "forbidden",
      ];
      const review: Refusal[] = [
        ["qa_start", target, "forbidden"],
        [
          "qa_review_finding",
          { finding: finding!.id, status: "ignored", reason: "Mine" },
          "forbidden",
        ],
        ["qa_promote_findings", { ...target, findings: [finding!.id] }, "forbidden"],
      ];
      const everyLibrary = [...guidelines, ...libraries, ...automations];
      const refusalsByRole = {
        translator: [...everyLibrary, settings],
        reviewer: [...everyLibrary, settings],
        developer: everyLibrary,
        member: [...everyLibrary, settings, ...review],
      } as const;
      for (const role of ["translator", "reviewer", "developer", "member"] as const) {
        const teammate = await addAgentTeammate(page, admin, organizationId, role);
        await expectRefusals(teammate.agent, role, refusalsByRole[role]);
        // Everybody in the project may read what the scan and the glossary say.
        expect(
          await mcpToolJson(teammate.agent, "qa_report", target),
          `qa_report as ${role}`,
        ).toMatchObject({ findings: [{ id: finding!.id }] });
        expect(
          await mcpToolJson(teammate.agent, "query_glossary", {
            projectId,
            sourceText: "trial",
            sourceLocale: ENGLISH,
            targetLocale: FRENCH,
          }),
          `query_glossary as ${role}`,
        ).toMatchObject({ terms: [{ targetTerm: "essai" }] });
        expect(await readState(), `after the calls of a ${role}`).toEqual(before);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-access
  it(
    "answers that another team's project is not there, and shows none of its resources",
    async () => {
      const { page, admin, project } = await provisionAgentWithStrings([
        { key: "trial", sourceText: "Your trial", text: "Votre essai" },
      ]);
      const { organizationId, projectId } = project;
      const glossary = await seedGlossary(organizationId, {
        concepts: { trial: { [ENGLISH]: "trial", [FRENCH]: "essai" } },
      });
      await attachGlossary(project, glossary.id);
      await setProjectTeam(projectId, await createTeam(organizationId, "Other team"));
      // A developer may do all of this in their own projects, so a refusal is about this one.
      const { agent: developer } = await addAgentTeammate(page, admin, organizationId, "developer");

      const target = { project: projectId };
      const text = { sourceText: "Your trial", targetLocale: FRENCH };
      const calls: Array<[tool: string, args: Record<string, unknown>]> = [
        ["qa_start", target],
        ["qa_reports", target],
        ["qa_report", target],
        ["qa_update_settings", { ...target, cadence: "daily" }],
        ["qa_promote_findings", { ...target, findings: [randomUUID()] }],
        ["validate_segment", { ...target, ...text, targetText: "Votre essai" }],
        ["concordance", { ...target, ...text }],
        ["dictionaries", target],
        ["automations", target],
      ];
      await expectRefusals(
        developer,
        "developer of another team",
        calls.map(([tool, args]): Refusal => [tool, args, "project_not_found"]),
      );
      expect(
        await mcpToolJson(developer, "query_glossary", {
          projectId,
          ...text,
          sourceLocale: ENGLISH,
        }),
      ).toEqual({ terms: [] });
      expect(await readRuns(projectId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
