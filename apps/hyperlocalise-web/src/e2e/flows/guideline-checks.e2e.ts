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

import { and, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { qaProjectMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/qa-project.messages";
import { contentEditorGuidelineCheckMessages } from "@/components/content-editor/project-file/content-editor-guideline-checks.messages";
import { contentEditorViewTitleMessages } from "@/components/content-editor/workspace/views/content-editor-view-registry.messages";
import { db, schema } from "@/lib/database/client";
import { DEFAULT_QA_POLICY } from "@/lib/qa/qa-policy";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  seedSourceFile,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import {
  openKnowledge,
  provisionGuidelineWorld,
  seedAssignment,
  seedGuideline,
} from "../helpers/guideline-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_WAIT = { timeout: 30_000 };
const VISIBLE = { state: "visible", ...UI_WAIT } as const;
/** `ClassifierFindingMessage` in go-svc, before a finding is explained. The app has no message. */
const NOT_EXPLAINED = "This text may not match a project guideline.";
const BROKEN_SOURCE = "Pay at checkout";
const KEPT_SOURCE = "Continue shopping";

/** A project that checks guidelines, with one translation that breaks its guideline and one not. */
async function provisionCheckedProject() {
  const page = getE2ePage();
  const provisioned = await provisionGuidelineWorld(page);
  const word = `Vexqil${randomUUID().slice(0, 8)}`;
  const world = {
    ...provisioned,
    content: `Never use the old product name. MOCK_AI_FORBID_${word}`,
  };
  const project = world.projectA;
  const auth = await openKnowledge(page, world);
  await seedAssignment(auth, world, await seedGuideline(auth, world), project);
  await db
    .update(schema.projects)
    .set({
      qaCheckPolicy: { ...DEFAULT_QA_POLICY, guideline: { enabled: true, severity: "warning" } },
    })
    .where(eq(schema.projects.id, project.projectId));
  const file = await seedSourceFile(project, "locales/guideline-checks.json", [
    { key: "checkout.pay", sourceText: BROKEN_SOURCE, text: `Payer avec ${word}` },
    { key: "checkout.continue", sourceText: KEPT_SOURCE, text: "Continuer les achats" },
  ]);
  return { page, project, file, word };
}

describe("Guideline checks", () => {
  useE2eBrowser();

  it(
    "shows a broken guideline in the editor, explains it and clears it once the text is fixed",
    async () => {
      const { page, project, file, word } = await provisionCheckedProject();

      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, BROKEN_SOURCE);
      await row.click({ timeout: 30_000 });
      await page.getByRole("tab", { name: uiPattern(contentEditorViewTitleMessages.qa) }).click();
      const checks = page.locator("[data-qa-details]").getByTestId("editor-format-checks");
      await checks.getByText(NOT_EXPLAINED, { exact: true }).waitFor(VISIBLE);

      await checks
        .getByRole("button", {
          name: uiText(contentEditorGuidelineCheckMessages.explain),
          exact: true,
        })
        .click();
      const explained = checks.getByText(`The guideline forbids "${word}".`, { exact: true });
      await explained.waitFor(VISIBLE);
      expect(await checks.getByText(NOT_EXPLAINED, { exact: true }).count()).toBe(0);

      // The editor shows a check that failed as no finding, so read the answer itself.
      const fixed = "Payer maintenant";
      const [answer] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname.endsWith("/guidelines/check") &&
            Boolean(response.request().postData()?.includes(JSON.stringify(fixed))),
          UI_WAIT,
        ),
        typeTranslation(page, row, fixed),
      ]);
      expect(answer.status()).toBe(200);
      expect(await answer.json()).toMatchObject({ findings: [] });
      await explained.waitFor({ state: "detached", timeout: 30_000 });
      expect(await checks.getByText(NOT_EXPLAINED, { exact: true }).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "reports only the translation that breaks the guideline in a QA scan",
    async () => {
      const { page, project, file, word } = await provisionCheckedProject();

      await page.goto(
        e2eUrl(organizationPath(project.organizationSlug, `/projects/${project.projectId}/qa`)),
        { waitUntil: "domcontentloaded", timeout: 60_000 },
      );
      await page
        .getByRole("button", { name: uiText(qaProjectMessages.run) })
        .first()
        .click({ timeout: 30_000 });

      const runs = schema.translationQaRuns;
      const findings = schema.translationQaFindings;
      const run = await vi.waitFor(async () => {
        const [latest] = await db
          .select({ id: runs.id, status: runs.status, summary: runs.summary })
          .from(runs)
          .where(eq(runs.projectId, project.projectId));
        expect(latest?.status).toBe("succeeded");
        return latest!;
      }, BACKGROUND_WORK);
      // A refused check stops the rest and still ends the scan well.
      expect(run.summary.guidelineCheckHaltCode).toBeUndefined();
      expect(run.summary.guidelineKnowledgeSkipped).toBeUndefined();
      expect(
        await db
          .select({
            keyId: findings.translationKeyId,
            locale: findings.targetLocale,
            message: findings.message,
            text: findings.targetText,
          })
          .from(findings)
          .where(and(eq(findings.runId, run.id), eq(findings.checkType, "guideline"))),
      ).toEqual([
        {
          keyId: file.keyIds["checkout.pay"],
          locale: "fr-FR",
          message: NOT_EXPLAINED,
          text: `Payer avec ${word}`,
        },
      ]);
    },
    TEST_TIMEOUT_MS,
  );
});
