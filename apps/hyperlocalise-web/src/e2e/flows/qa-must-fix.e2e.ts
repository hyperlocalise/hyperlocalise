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
import { describe, expect, it, vi } from "vite-plus/test";

import { nativeJobDetailContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { qaProjectMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/qa-project.messages";
import { contentEditorQaSaveOverrideDialogMessages } from "@/components/content-editor/project-file/content-editor-qa-save-override-dialog.messages";
import { projectFileCatWorkspaceMessages } from "@/components/content-editor/project-file/project-file-content-editor-workspace.messages";
import {
  contentEditorEditorPanelMessages,
  contentEditorSideBySidePanelMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { contentEditorViewTitleMessages } from "@/components/content-editor/workspace/views/content-editor-view-registry.messages";
import { db, schema } from "@/lib/database/client";
import { DEFAULT_QA_POLICY } from "@/lib/qa/qa-policy";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  chooseStringAction,
  editorRow,
  openContentEditor,
  provisionEditorFixture,
  readTranslations,
  saveDraft,
  seedPostEditTask,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { BACKGROUND_WORK, createApiKey, publicApiRequest } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";

const SAVED = { timeout: 15_000, interval: 250 };
const SOURCE_TEXT = "Welcome back, {name}";
const MISSING_PLACEHOLDER = "Bon retour";
const CORRECT = "Bon retour, {name}";

/** Signs in to a project where a missing placeholder is Must fix, with one string and an API key. */
async function provisionMustFixProject(text: string) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(identity, [
    { key: "home.welcome", sourceText: SOURCE_TEXT, text },
  ]);
  await db
    .update(schema.projects)
    .set({
      qaCheckPolicy: {
        ...DEFAULT_QA_POLICY,
        placeholder_mismatch: { enabled: true, severity: "error", dismissible: false },
      },
    })
    .where(eq(schema.projects.id, project.projectId));
  const { secret } = await createApiKey(page, identity);
  return { page, project, file, secret };
}

describe("Must fix QA checks", () => {
  useE2eBrowser();

  it("stop a save in the editor and in the API until the problem is fixed", async () => {
    const { page, project, file, secret } = await provisionMustFixProject(CORRECT);
    const unchanged = { "home.welcome": { text: CORRECT, status: "needs_review" } };
    const saveWithApi = (text: string) =>
      publicApiRequest(
        secret,
        `/v1/projects/${project.projectId}/strings/${file.keyIds["home.welcome"]}/translations/fr-FR`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, status: "draft" }),
        },
      );

    const refused = await saveWithApi(MISSING_PLACEHOLDER);
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ error: "qa_must_fix_failed" });
    expect(await readTranslations(project.projectId)).toEqual(unchanged);

    await openContentEditor(page, project, file.sourcePath);
    const row = editorRow(page, SOURCE_TEXT);
    await row.click({ timeout: 30_000 });
    await page.getByRole("tab", { name: uiPattern(contentEditorViewTitleMessages.qa) }).click();
    await typeTranslation(page, row, MISSING_PLACEHOLDER);
    // Save once the check of the typed text is in: a check that ends after the save replaces the
    // reason for the refusal with its own result.
    await row
      .getByRole("button", {
        name: uiText(contentEditorSideBySidePanelMessages.formatCheckFail, { count: 1 }),
      })
      .waitFor();
    await chooseStringAction(page, row, contentEditorEditorPanelMessages.draftAction);
    await page
      .getByText(uiPattern(projectFileCatWorkspaceMessages.qaMustFixSave))
      .first()
      .waitFor({ state: "visible", timeout: 30_000 });
    // A check that is only blocking offers this. Must fix does not.
    expect(
      await page
        .getByRole("button", { name: uiText(contentEditorQaSaveOverrideDialogMessages.confirm) })
        .count(),
    ).toBe(0);
    expect(await readTranslations(project.projectId)).toEqual(unchanged);

    const corrected = "Ravi de vous revoir, {name}";
    await saveDraft(page, row, corrected);
    await vi.waitFor(async () => {
      expect(await readTranslations(project.projectId)).toEqual({
        "home.welcome": { text: corrected, status: "draft" },
      });
    }, SAVED);

    const accepted = await saveWithApi(CORRECT);
    expect(accepted.status).toBe(200);
  }, 240_000);

  it("stop Mark done in the app and in the API until the finding is fixed", async () => {
    // The translation was already broken when the check became Must fix.
    const { page, project, file, secret } = await provisionMustFixProject(MISSING_PLACEHOLDER);
    const taskId = await seedPostEditTask(project, {
      ownerUserId: project.userId,
      file,
      title: "Post-edit the welcome text",
    });
    const projectUrl = (suffix: string) =>
      e2eUrl(organizationPath(project.organizationSlug, `/projects/${project.projectId}${suffix}`));
    const taskStatus = async () => {
      const [task] = await db
        .select({ status: schema.jobs.status })
        .from(schema.jobs)
        .where(eq(schema.jobs.id, taskId));
      return task!.status;
    };
    const markDone = async () => {
      await page.goto(projectUrl(`/jobs/${taskId}`), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      await page
        .getByRole("button", { name: uiText(nativeJobDetailContentMessages.markTaskDone) })
        .click({ timeout: 30_000 });
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: uiText(nativeJobDetailContentMessages.markTaskDone) })
        .click();
    };

    // Mark done reads the findings of a scan.
    await page.goto(projectUrl("/qa"), { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page
      .getByRole("button", { name: uiText(qaProjectMessages.run) })
      .first()
      .click({ timeout: 30_000 });
    await vi.waitFor(async () => {
      const findings = await db
        .select({
          checkType: schema.translationQaFindings.checkType,
          runStatus: schema.translationQaRuns.status,
        })
        .from(schema.translationQaFindings)
        .innerJoin(
          schema.translationQaRuns,
          eq(schema.translationQaRuns.id, schema.translationQaFindings.runId),
        )
        .where(eq(schema.translationQaFindings.projectId, project.projectId));
      expect(findings).toContainEqual({
        checkType: "placeholder_mismatch",
        runStatus: "succeeded",
      });
    }, BACKGROUND_WORK);

    await markDone();
    await page
      .getByText(uiText(nativeJobDetailContentMessages.taskQaMustFix, { count: 1 }))
      .first()
      .waitFor({ state: "visible", timeout: 30_000 });
    expect(await taskStatus()).toBe("waiting_for_review");

    const refused = await publicApiRequest(secret, `/v1/jobs/${taskId}/complete`, {
      method: "POST",
    });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({
      error: "qa_must_fix_findings",
      details: { count: 1 },
    });
    expect(await taskStatus()).toBe("waiting_for_review");

    await openContentEditor(page, project, file.sourcePath);
    await saveDraft(page, editorRow(page, SOURCE_TEXT), CORRECT);
    await vi.waitFor(async () => {
      const saved = await readTranslations(project.projectId);
      expect(saved["home.welcome"]!.text).toBe(CORRECT);
    }, SAVED);

    await markDone();
    await vi.waitFor(async () => expect(await taskStatus()).toBe("succeeded"), SAVED);
  }, 300_000);
});
