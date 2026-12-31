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
 * Checks of translations against a guideline, in the editor and in a QA scan. The AI mock decides:
 * a guideline with MOCK_AI_FORBID_<word> in its text is broken by a translation with that word.
 */
import { randomUUID } from "node:crypto";

import { and, asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { contentEditorGuidelineCheckMessages } from "@/packages/content-editor/showing-checks/guideline-checks.messages";
import { contentEditorViewTitleMessages } from "@/packages/content-editor/arranging-panels/panels.messages";
import { qaScanMessages } from "@/packages/qa/following-scans/qa-scan.messages";
import { db, schema } from "@/lib/database/client";
import type { GuidelineCheckResult } from "@/lib/go-svc/go-svc-guidelines-api";
import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";

import { getE2ePage, useE2eBrowser } from "../fixtures/browser";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import { spendAllowance } from "../helpers/billing";
import {
  editorRow,
  openContentEditor,
  seedSourceFile,
  seedTranslations,
  typeTranslation,
  type SeededString,
} from "../helpers/content-editor-fixture";
import {
  openKnowledge,
  provisionGuidelineWorld,
  seedAssignment,
  seedGuideline,
} from "../helpers/guideline-fixture";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { openFinding, openProjectQa, runScan } from "../helpers/qa-findings-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_WAIT = { timeout: 30_000 };
const VISIBLE = { state: "visible", ...UI_WAIT } as const;
/** `ClassifierFindingMessage` in go-svc, before a finding is explained. The app has no message. */
const NOT_EXPLAINED = "This text may not match a project guideline.";
const BROKEN_KEY = "checkout.pay";
const BROKEN_SOURCE = "Pay at checkout";
const KEPT_KEY = "checkout.continue";
const KEPT_SOURCE = "Continue shopping";
/** A string that breaks another check: its translation leaves out the placeholder. */
const PLACEHOLDER_STRING = {
  key: "home.welcome",
  sourceText: "Welcome back, {name}",
  text: "Bon retour",
} satisfies SeededString;

const brokenText = (word: string) => `Payer avec ${word}`;

/** A workspace whose guideline forbids `word`. The guideline is assigned to `assignTo` only. */
async function provisionForbiddenWord(assignTo: "projectA" | "projectB" = "projectA") {
  const page = getE2ePage();
  const provisioned = await provisionGuidelineWorld(page);
  const word = `Vexqil${randomUUID().slice(0, 8)}`;
  const world = {
    ...provisioned,
    content: `Never use the old product name. MOCK_AI_FORBID_${word}`,
  };
  const auth = await openKnowledge(page, world);
  await seedAssignment(auth, world, await seedGuideline(auth, world), world[assignTo]);
  return { page, world, word };
}

/**
 * Sets the project's guideline check, and adds one French translation with the forbidden word, one
 * without it, and `extra`.
 */
async function seedCheckedFile(
  project: NativeProjectFixture,
  word: string,
  { enabled = true, extra = [] }: { enabled?: boolean; extra?: readonly SeededString[] } = {},
) {
  await db
    .update(schema.projects)
    .set({
      qaCheckPolicy: { ...DEFAULT_QA_POLICY, guideline: { enabled, severity: "warning" } },
    })
    .where(eq(schema.projects.id, project.projectId));
  return seedSourceFile(project, "locales/guideline-checks.json", [
    { key: BROKEN_KEY, sourceText: BROKEN_SOURCE, text: brokenText(word) },
    { key: KEPT_KEY, sourceText: KEPT_SOURCE, text: "Continuer les achats" },
    ...extra,
  ]);
}

/** A scan's findings of one check, by language. */
function readFindings(runId: string, checkType: "guideline" | "placeholder_mismatch") {
  const findings = schema.translationQaFindings;
  return db
    .select({
      keyId: findings.translationKeyId,
      locale: findings.targetLocale,
      message: findings.message,
      text: findings.targetText,
    })
    .from(findings)
    .where(and(eq(findings.runId, runId), eq(findings.checkType, checkType)))
    .orderBy(asc(findings.targetLocale));
}

/**
 * The answer to the editor's next guideline check of `text`. The editor shows a check that failed as no
 * finding, so tests read the answer itself.
 */
async function guidelineAnswer(page: Page, text: string) {
  const response = await page.waitForResponse(
    (candidate) =>
      new URL(candidate.url()).pathname.endsWith("/guidelines/check") &&
      Boolean(candidate.request().postData()?.includes(JSON.stringify(text))),
    UI_WAIT,
  );
  expect(response.status()).toBe(200);
  return (await response.json()) as GuidelineCheckResult;
}

describe("Guideline checks", () => {
  useE2eBrowser();

  // @journey guide.check
  // @journey guide.check.why
  it(
    "shows a broken guideline in the editor, explains it and clears it once the text is fixed",
    async () => {
      const { page, world, word } = await provisionForbiddenWord();
      const file = await seedCheckedFile(world.projectA, word);

      await openContentEditor(page, world.projectA, file.sourcePath);
      const checks = page.locator("[data-qa-details]").getByTestId("editor-format-checks");
      const notExplained = checks.getByText(NOT_EXPLAINED, { exact: true });
      // A translation that was already broken is flagged when its string is opened.
      await editorRow(page, BROKEN_SOURCE).click(UI_WAIT);
      await page.getByRole("tab", { name: uiPattern(contentEditorViewTitleMessages.qa) }).click();
      await notExplained.waitFor(VISIBLE);

      // So is one that is broken by typing.
      const row = editorRow(page, KEPT_SOURCE);
      const typed = `Continuer avec ${word}`;
      const [flagged] = await Promise.all([
        guidelineAnswer(page, typed),
        typeTranslation(page, row, typed),
      ]);
      expect(flagged.findings).toHaveLength(1);
      await notExplained.waitFor(VISIBLE);

      await checks
        .getByRole("button", {
          name: uiText(contentEditorGuidelineCheckMessages.explain),
          exact: true,
        })
        .click();
      const explained = checks.getByText(`The guideline forbids "${word}".`, { exact: true });
      await explained.waitFor(VISIBLE);
      expect(await notExplained.count()).toBe(0);
      // The guideline text that the finding cites.
      const passage = checks.getByText(world.content, { exact: true });
      await passage.waitFor(VISIBLE);

      const fixed = "Continuer maintenant";
      const [cleared] = await Promise.all([
        guidelineAnswer(page, fixed),
        typeTranslation(page, row, fixed),
      ]);
      expect(cleared.findings).toEqual([]);
      await explained.waitFor({ state: "detached", ...UI_WAIT });
      expect(await passage.count()).toBe(0);
      expect(await notExplained.count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.check.scan
  it(
    "reports only the string and the language that break the guideline in a QA scan",
    async () => {
      const { page, world, word } = await provisionForbiddenWord();
      const project = world.projectA;
      const file = await seedCheckedFile(project, word);
      // In German it is the other string that breaks the guideline.
      await db
        .update(schema.projects)
        .set({ targetLocales: ["fr-FR", "de-DE"] })
        .where(eq(schema.projects.id, project.projectId));
      await seedTranslations(project, "de-DE", {
        [BROKEN_KEY]: { text: "An der Kasse bezahlen", status: "needs_review" },
        [KEPT_KEY]: { text: `Weiter mit ${word}`, status: "needs_review" },
      });

      const run = await runScan(page, project);

      // A refused check stops the rest and still ends the scan well.
      expect(run.summary.guidelineCheckHaltCode).toBeUndefined();
      expect(run.summary.guidelineKnowledgeSkipped).toBeUndefined();
      expect(await readFindings(run.id, "guideline")).toEqual([
        {
          keyId: file.keyIds[KEPT_KEY],
          locale: "de-DE",
          message: NOT_EXPLAINED,
          text: `Weiter mit ${word}`,
        },
        {
          keyId: file.keyIds[BROKEN_KEY],
          locale: "fr-FR",
          message: NOT_EXPLAINED,
          text: brokenText(word),
        },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.check.scan
  // @journey guide.check.why
  it(
    "explains a finding of a QA scan and keeps the guideline text it cites",
    async () => {
      const { page, world, word } = await provisionForbiddenWord();
      const project = world.projectA;
      await seedCheckedFile(project, word);
      const run = await runScan(page, project);

      const panel = await openFinding(page, BROKEN_KEY);
      await panel
        .getByRole("button", {
          name: uiText(contentEditorGuidelineCheckMessages.explain),
          exact: true,
        })
        .click();
      await panel.getByText(world.content, { exact: true }).waitFor(VISIBLE);

      const findings = schema.translationQaFindings;
      expect(
        await db
          .select({ message: findings.message, passageText: findings.passageText })
          .from(findings)
          .where(and(eq(findings.runId, run.id), eq(findings.checkType, "guideline"))),
      ).toEqual([{ message: `The guideline forbids "${word}".`, passageText: world.content }]);

      await openProjectQa(page, project);
      const reopened = await openFinding(page, BROKEN_KEY);
      await reopened.getByText(world.content, { exact: true }).waitFor(VISIBLE);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.check.scan
  it(
    "does not check guidelines in a QA scan when the project has the check off",
    async () => {
      const { page, world, word } = await provisionForbiddenWord();
      const file = await seedCheckedFile(world.projectA, word, {
        enabled: false,
        extra: [PLACEHOLDER_STRING],
      });

      const run = await runScan(page, world.projectA);

      expect(await readFindings(run.id, "guideline")).toEqual([]);
      expect(await aiRequestsWithText(word)).toEqual([]);
      expect(await readFindings(run.id, "placeholder_mismatch")).toMatchObject([
        { keyId: file.keyIds[PLACEHOLDER_STRING.key] },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.check.scan
  it(
    "does not use a guideline of another project in a QA scan",
    async () => {
      const { page, world, word } = await provisionForbiddenWord("projectB");
      await seedCheckedFile(world.projectA, word);
      const fileB = await seedCheckedFile(world.projectB, word);

      const runA = await runScan(page, world.projectA);
      expect(runA.summary.guidelineCheckHaltCode).toBeUndefined();
      expect(runA.summary.guidelineChecksIncomplete).toBeUndefined();
      expect(runA.summary.guidelineKnowledgeSkipped).toBeUndefined();
      expect(await readFindings(runA.id, "guideline")).toEqual([]);

      // The same text does break it in the project the guideline is assigned to.
      const runB = await runScan(page, world.projectB);
      expect(await readFindings(runB.id, "guideline")).toMatchObject([
        { keyId: fileB.keyIds[BROKEN_KEY] },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.check.failed
  it.each([
    { problem: "the guideline check fails", haltCode: "guideline_check_failed" },
    { problem: "the check limit is reached", haltCode: "guideline_check_limit_reached" },
  ])(
    "finishes the other checks of a QA scan when $problem",
    async ({ haltCode }) => {
      const { page, world, word } = await provisionForbiddenWord();
      const project = world.projectA;
      const fails = haltCode === "guideline_check_failed";
      const file = await seedCheckedFile(project, word, {
        extra: [
          PLACEHOLDER_STRING,
          // The AI mock refuses a check that has this text in it.
          ...(fails
            ? [{ key: "checkout.fail", sourceText: "MOCK_AI_FAIL", text: "Une erreur" }]
            : []),
        ],
      });
      if (!fails) {
        await spendAllowance(project.organizationId, "guideline_checks");
      }

      const run = await runScan(page, project);

      expect(run.summary.guidelineCheckHaltCode).toBe(haltCode);
      expect(await readFindings(run.id, "guideline")).toEqual([]);
      expect(await readFindings(run.id, "placeholder_mismatch")).toMatchObject([
        { keyId: file.keyIds[PLACEHOLDER_STRING.key] },
      ]);
      // The page says that guideline findings are missing.
      await page
        .getByText(uiText(qaScanMessages.guidelineCheckHalted), { exact: true })
        .waitFor(VISIBLE);
    },
    TEST_TIMEOUT_MS,
  );
});
