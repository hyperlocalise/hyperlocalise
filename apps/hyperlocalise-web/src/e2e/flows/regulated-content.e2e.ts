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
 * What a project's content domain and estimate threshold change: which translations a scan asks
 * people to look at, what the estimator is told, and which files a workflow sends to review.
 * The AI mock scores a translation by its marker: minor 75, major 55, critical 25, none 97.
 */
import { randomUUID } from "node:crypto";

import { and, asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { qaSettingsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/_components/qa-project-settings-dialog.messages";
import { qaProjectMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/qa-project.messages";
import { qaMessages } from "@/components/qa/qa.messages";
import { db, schema } from "@/lib/database/client";
import { DEFAULT_QA_POLICY } from "@/lib/qa/qa-policy";
import { DEFAULT_QA_SCORING_POLICY } from "@/lib/qa/qa-scoring";

import { useE2eBrowser } from "../fixtures/browser";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import {
  readApprovals,
  seedSourceFile,
  seedTranslations,
  type SeededString,
} from "../helpers/content-editor-fixture";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { addTeammate } from "../helpers/job-template-fixture";
import { requestAs, trySaveTranslationAs } from "../helpers/person-task-fixture";
import {
  changeQaSettings,
  changeTranslation,
  openFinding,
  provisionQaProject,
  runScan,
} from "../helpers/qa-findings-fixture";
import { uiText } from "../helpers/ui-text";
import {
  readStepRuns,
  readStepStatuses,
  readWebhookUrl,
  recordStep,
  seedPublishedWorkflow,
  sendWebhook,
  waitForWorkflowRuns,
  workflowDefinition,
} from "../helpers/visual-workflow-fixture";

const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
/** Each is part of what the estimator is told about a domain, in `QA_DOMAIN_PROFILES`. */
const MEDICAL_GUIDANCE = "This is medical or life-sciences content.";
const LEGAL_GUIDANCE = "This is legal content.";
const explanation = (severity: "minor" | "major" | "critical") =>
  `The AI mock calls this a ${severity} mistranslation.`;

/** The Numbers check, which would find the digits of `uniqueWord`. */
const NO_NUMBERS = { enabled: false };

type Domain = "Legal" | "Medical";
type ScannedRun = Awaited<ReturnType<typeof runScan>>;

/** Finds a test's own requests in the AI mock. The digit keeps the spelling check off it. */
const uniqueWord = () => `${randomUUID().slice(0, 8)}0`;

/** Turns the AI quality estimate on, as a warning, and sets its threshold. */
async function setEstimate(page: Page, project: NativeProjectFixture, threshold: number) {
  await changeQaSettings(page, project, "tabChecks", async (dialog) => {
    await dialog
      .getByRole("group", {
        name: uiText(qaSettingsDialogMessages.levelLabel, {
          check: uiText(qaMessages.quality_estimate),
        }),
        exact: true,
      })
      .getByRole("button", { name: uiText(qaSettingsDialogMessages.levelWarning), exact: true })
      .click();
    await dialog
      .getByLabel(uiText(qaProjectMessages.estimationThreshold), { exact: true })
      .fill(String(threshold));
  });
}

async function setDomain(page: Page, project: NativeProjectFixture, domain: Domain) {
  await changeQaSettings(page, project, "tabScore", async (dialog) => {
    await dialog
      .getByRole("group", { name: uiText(qaProjectMessages.qualityDomain), exact: true })
      .getByRole("button", {
        name: uiText(qaProjectMessages[`qualityDomain${domain}`]),
        exact: true,
      })
      .click();
  });
}

/** The stored score of each scored translation, as "key locale", and the domain it was made for. */
async function readScores(projectId: string) {
  const estimates = schema.translationQualityEstimates;
  const keys = schema.projectTranslationKeys;
  const rows = await db
    .select({
      key: keys.key,
      locale: estimates.targetLocale,
      score: estimates.score,
      domain: estimates.domain,
    })
    .from(estimates)
    .innerJoin(keys, eq(keys.id, estimates.translationKeyId))
    .where(eq(estimates.projectId, projectId));
  return Object.fromEntries(
    rows.map(({ key, locale, score, domain }) => [`${key} ${locale}`, `${score} ${domain}`]),
  );
}

/** What the estimate found in a scan, as "key: message". */
async function readLowQuality({ id }: ScannedRun) {
  const findings = schema.translationQaFindings;
  const rows = await db
    .select({ key: findings.key, message: findings.message })
    .from(findings)
    .where(and(eq(findings.runId, id), eq(findings.checkType, "quality_estimate")))
    .orderBy(asc(findings.key));
  return rows.map(({ key, message }) => `${key}: ${message}`);
}

describe("Regulated content", () => {
  useE2eBrowser();

  // @journey project.domain > qa.score.ai > qa.settings
  it(
    "holds medical text to a higher estimate until a person corrects and approves it",
    async () => {
      const id = uniqueWord();
      const dose = `Prenez trois comprimés MOCK_AI_MQM_critical ${id}`;
      const storage = `Conserver au frais MOCK_AI_MQM_minor ${id}`;
      const corrected = `Prenez deux comprimés ${id}`;
      const strings: SeededString[] = [
        { key: "leaflet.dose", sourceText: "Take two tablets", text: dose },
        { key: "leaflet.storage", sourceText: "Store below 25 degrees", text: storage },
        { key: "leaflet.title", sourceText: "Leaflet", text: `Notice ${id}` },
        { key: "leaflet.empty", sourceText: "Side effects", text: "  " },
        // Longer than the estimator reads, and wrong.
        {
          key: "leaflet.long",
          sourceText: "Read all of this leaflet. ".repeat(100),
          text: `MOCK_AI_MQM_critical ${id} ${"Lisez toute cette notice. ".repeat(100)}`,
        },
      ];
      const { page, admin, project } = await provisionQaProject(strings, NO_NUMBERS);
      const add = (firstName: string, role: "translator" | "reviewer") =>
        addTeammate(admin, project.organizationId, role, { firstName, lastName: "Domaintest" });
      const translator = await add("Tess", "translator");
      const reviewer = await add("Remy", "reviewer");

      // A score exactly on the threshold is good enough.
      await setEstimate(page, project, 75);
      const general = await runScan(page, project);
      expect(await readScores(project.projectId)).toEqual({
        "leaflet.dose fr-FR": "25 general",
        "leaflet.storage fr-FR": "75 general",
        "leaflet.title fr-FR": "97 general",
      });
      expect(await readLowQuality(general)).toEqual([`leaflet.dose: ${explanation("critical")}`]);
      expect(await aiRequestsWithText(dose, MEDICAL_GUIDANCE)).toEqual([]);

      // Medical text is held to 85, whatever the project's own threshold, and scored again.
      await setDomain(page, project, "Medical");
      const medical = await runScan(page, project);
      expect(await readScores(project.projectId)).toEqual({
        "leaflet.dose fr-FR": "25 medical",
        "leaflet.storage fr-FR": "75 medical",
        "leaflet.title fr-FR": "97 medical",
      });
      expect(await readLowQuality(medical)).toEqual([
        `leaflet.dose: ${explanation("critical")}`,
        `leaflet.storage: ${explanation("minor")}`,
      ]);
      // The empty and the long text are neither scored nor counted as good.
      expect(medical.summary).toMatchObject({
        qualityDomain: "medical",
        estimation: {
          domain: "medical",
          threshold: 85,
          estimatedCount: 3,
          averageScore: 65.7,
          belowThresholdCount: 2,
        },
      });
      // One request for the score and one for the errors, both told what matters in medical text.
      expect(await aiRequestsWithText(dose, MEDICAL_GUIDANCE)).toHaveLength(2);

      const asked = await aiRequestsWithText(id);
      const unchanged = await runScan(page, project);
      expect(await readLowQuality(unchanged)).toEqual(await readLowQuality(medical));
      expect(await aiRequestsWithText(id)).toHaveLength(asked.length);

      // Only people who manage QA may lower the bar.
      for (const person of [translator, reviewer]) {
        expect(
          await requestAs(person, "PATCH", `/projects/${project.projectId}/qa-reports/settings`, {
            scoring: { ...DEFAULT_QA_SCORING_POLICY, domain: "general", estimationThreshold: 0 },
          }),
        ).toMatchObject({ status: 403 });
      }
      const [settings] = await db
        .select({ scoring: schema.projects.qaScoringPolicy })
        .from(schema.projects)
        .where(eq(schema.projects.id, project.projectId));
      expect(settings!.scoring).toMatchObject({ domain: "medical", estimationThreshold: 75 });

      // The reviewer corrects the dose and approves it. The next scan finds only the other text.
      expect(
        await trySaveTranslationAs(reviewer, project, {
          key: "leaflet.dose",
          targetLocale: FRENCH,
          text: corrected,
          approve: true,
        }),
      ).toEqual({ status: 200 });
      expect((await readApprovals(project.projectId))["leaflet.dose"]).toMatchObject({
        text: corrected,
        status: "approved",
        reviewedByUserId: reviewer.userId,
      });
      const last = await runScan(page, project);
      expect(await readLowQuality(last)).toEqual([`leaflet.storage: ${explanation("minor")}`]);
      expect(await readScores(project.projectId)).toMatchObject({
        "leaflet.dose fr-FR": "97 medical",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.score.ai
  it(
    "says what is wrong with a text that only a higher threshold makes a finding",
    async () => {
      const id = uniqueWord();
      const small = `Lire la suite MOCK_AI_MQM_minor ${id}`;
      const clean = `Enregistrer ${id}`;
      const { page, project } = await provisionQaProject(
        [
          { key: "article.more", sourceText: "Read more", text: small },
          { key: "article.save", sourceText: "Save", text: clean },
        ],
        NO_NUMBERS,
      );
      await setEstimate(page, project, 70);
      expect(await readLowQuality(await runScan(page, project))).toEqual([]);

      await setEstimate(page, project, 80);
      const askedForClean = await aiRequestsWithText(clean);
      const raised = await runScan(page, project);
      expect(await readLowQuality(raised)).toEqual([`article.more: ${explanation("minor")}`]);
      const panel = await openFinding(page, "article.more");
      await panel
        .getByText(explanation("minor"), { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // The text that is still good enough keeps its score, and nothing is asked a third time.
      expect(await aiRequestsWithText(clean)).toHaveLength(askedForClean.length);
      const asked = await aiRequestsWithText(id);
      expect(await readLowQuality(await runScan(page, project))).toEqual(
        await readLowQuality(raised),
      );
      expect(await aiRequestsWithText(id)).toHaveLength(asked.length);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.domain > qa.score.ai
  it(
    "keeps the scores it has and says so when the estimator stops half way",
    async () => {
      const id = uniqueWord();
      const { page, project, file } = await provisionQaProject(
        [{ key: "terms.refund", sourceText: "Refunds", text: `MOCK_AI_MQM_major ${id}` }],
        NO_NUMBERS,
      );
      await db
        .update(schema.projects)
        .set({ targetLocales: [FRENCH, GERMAN] })
        .where(eq(schema.projects.id, project.projectId));
      // A language is a request of its own, and the German one fails.
      await seedTranslations(project, GERMAN, {
        "terms.refund": { text: `Erstattung MOCK_AI_FAIL ${id}`, status: "needs_review" },
      });
      await setEstimate(page, project, 70);
      await setDomain(page, project, "Legal");

      const stopped = await runScan(page, project);
      expect(await readScores(project.projectId)).toEqual({ "terms.refund fr-FR": "55 legal" });
      expect(await readLowQuality(stopped)).toEqual([`terms.refund: ${explanation("major")}`]);
      expect(stopped.summary).toMatchObject({
        estimationIncomplete: true,
        estimation: { threshold: 85, estimatedCount: 1 },
      });
      const notice = page.getByText(uiText(qaMessages.qualityEstimateIncomplete), { exact: true });
      await notice.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await changeTranslation(file.keyIds["terms.refund"]!, `Remboursements ${id}`);
      await db
        .update(schema.projectTranslations)
        .set({ text: `Erstattung ${id}` })
        .where(
          and(
            eq(schema.projectTranslations.projectId, project.projectId),
            eq(schema.projectTranslations.targetLocale, GERMAN),
          ),
        );
      const complete = await runScan(page, project);
      expect(complete.summary).not.toHaveProperty("estimationIncomplete");
      expect(await readScores(project.projectId)).toEqual({
        "terms.refund fr-FR": "97 legal",
        "terms.refund de-DE": "97 legal",
      });
      expect(await readLowQuality(complete)).toEqual([]);
      expect(await notice.count()).toBe(0);
      expect(await aiRequestsWithText(`Remboursements ${id}`, LEGAL_GUIDANCE)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.domain > review.qa.gate > flow.qa
  it(
    "a workflow asks people for files with a low or no estimate, and for every medical file",
    async () => {
      const id = uniqueWord();
      const { page, admin, project } = await provisionQaProject([], NO_NUMBERS);
      await db
        .update(schema.projects)
        .set({
          qaCheckPolicy: {
            ...DEFAULT_QA_POLICY,
            quality_estimate: { enabled: true, severity: "warning" },
          },
          qaScoringPolicy: { ...DEFAULT_QA_SCORING_POLICY, estimationThreshold: 80 },
        })
        .where(eq(schema.projects.id, project.projectId));
      const seed = (name: string, text: string) =>
        seedSourceFile(project, `locales/en/${name}.json`, [
          { key: `${name}.title`, sourceText: "Read this first", text },
        ]);
      const weak = await seed("weak", `Lisez ceci MOCK_AI_MQM_minor ${id}`);
      const good = await seed("good", `Lisez ceci d'abord ${id}`);
      const unchecked = await seed("unchecked", `Lisez ceci MOCK_AI_FAIL ${id}`);
      const reviewer = await addTeammate(admin, project.organizationId, "reviewer", {
        firstName: "Rita",
        lastName: "Domaintest",
      });

      const fileId = "{{ trigger.body.fileId }}";
      const workflowId = await seedPublishedWorkflow(
        page,
        project,
        workflowDefinition(
          "Check quality",
          [
            { id: "trigger", type: "trigger.webhook" },
            {
              id: "check",
              type: "action.run_qa",
              config: {
                projectId: project.projectId,
                sourceFileId: fileId,
                targetLocales: FRENCH,
              },
            },
            {
              id: "gate",
              type: "logic.if",
              config: { condition: "{{ nodes.check.needsHumanReview }}" },
            },
            {
              id: "review",
              type: "action.create_task",
              config: {
                projectId: project.projectId,
                sourceFileId: fileId,
                targetLocales: FRENCH,
                step: "proofread",
                assigneeWorkosUserId: reviewer.identity.workosUserId,
                title: "Review {{ trigger.body.name }}",
              },
            },
            recordStep("ship", { outcome: "shipped" }),
          ],
          [
            ["trigger", "check"],
            ["check", "gate"],
            ["gate", "review", "true"],
            ["gate", "ship", "false"],
          ],
        ),
      );
      const url = await readWebhookUrl(page, project, workflowId);
      let runs = 0;
      const run = async (name: string, { storedFileId }: { storedFileId: string }) => {
        const body = JSON.stringify({ name, fileId: storedFileId });
        expect(await sendWebhook(url, body)).toMatchObject({ status: 202 });
        runs += 1;
        const { id: runId } = await waitForWorkflowRuns(workflowId, runs);
        const [check] = (await readStepRuns(runId)).check!;
        return { check: check!.output, steps: await readStepStatuses(runId) };
      };

      const low = await run("weak", weak);
      // A small mistake does not fail QA. Its estimate is what asks for a person.
      expect(low.check).toMatchObject({
        passed: true,
        estimatedQualityScore: 75,
        reviewSegmentCount: 1,
        needsHumanReview: true,
        reviewReasons: ["low_estimated_quality"],
      });
      expect(low.steps).toMatchObject({ review: "succeeded", ship: "skipped" });
      const high = await run("good", good);
      expect(high.check).toMatchObject({
        passed: true,
        estimatedQualityScore: 97,
        needsHumanReview: false,
        reviewReasons: [],
      });
      expect(high.steps).toMatchObject({ review: "skipped", ship: "succeeded" });
      // The AI gave no estimate. Without one, a person decides, not the workflow.
      const unknown = await run("unchecked", unchecked);
      expect(unknown.check).toMatchObject({
        needsHumanReview: true,
        reviewReasons: ["checks_incomplete"],
        incompleteChecks: ["quality_estimate"],
      });
      expect(unknown.steps).toMatchObject({ review: "succeeded", ship: "skipped" });

      await setDomain(page, project, "Medical");
      const medical = await run("good again", good);
      expect(medical.check).toMatchObject({
        passed: true,
        estimatedQualityScore: 97,
        reviewSegmentCount: 0,
        needsHumanReview: true,
        reviewReasons: ["domain_requires_review"],
      });
      expect(medical.steps).toMatchObject({ review: "succeeded", ship: "skipped" });

      const tasks = await db
        .select({ owner: schema.jobs.ownerUserId, input: schema.jobs.inputPayload })
        .from(schema.jobs)
        .where(and(eq(schema.jobs.projectId, project.projectId), eq(schema.jobs.kind, "proofread")))
        .orderBy(asc(schema.jobs.createdAt));
      expect(tasks).toMatchObject([
        { owner: reviewer.userId, input: { metadata: { title: "Review weak" } } },
        { owner: reviewer.userId, input: { metadata: { title: "Review unchecked" } } },
        { owner: reviewer.userId, input: { metadata: { title: "Review good again" } } },
      ]);
    },
    TEST_TIMEOUT_MS,
  );
});
