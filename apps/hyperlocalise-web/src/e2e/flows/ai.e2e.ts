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
 * Flows that call a model. docker/ai-mock-e2e/server.mjs answers them: a translation is the source
 * after its target language, and a text with MOCK_AI_FAIL in it is refused.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { replyComposerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/reply-composer.messages";
import { chatDockMessages } from "@/components/app-shell/chat-dock/chat-dock.messages";
import { contentEditorSegmentActionsMessages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { contentEditorLayoutOnboardingMessages } from "@/components/content-editor/workspace/content-editor-layout-onboarding.messages";
import { onboardingMessages } from "@/packages/onboarding/onboarding.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  BACKGROUND_WORK,
  createApiKey,
  publicApiJson,
  uploadSourceFile,
  waitForStrings,
} from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

/** Signs in to a new workspace with an API key and a project that holds one source file. */
async function provisionUploadedFile(source: Record<string, string>) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { projectId } = await provisionNativeProjectFixture(identity, "AI E2E");
  const { secret } = await createApiKey(page, identity);
  const sourcePath = `locales/ai-${randomUUID().slice(0, 8)}.json`;
  const file = await uploadSourceFile(secret, projectId, sourcePath, JSON.stringify(source));
  const keyCount = Object.keys(source).length;
  await waitForStrings(secret, projectId, sourcePath, keyCount);
  return { page, identity, projectId, secret, sourcePath, file };
}

/** Starts an AI job and returns how it ended. */
async function runJob(secret: string, payload: Record<string, unknown>) {
  const { job } = await publicApiJson<{ job: { id: string } }>(secret, "/v1/jobs", 201, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return vi.waitFor(async () => {
    const result = await publicApiJson<{
      job: { id: string; status: string; lastError: string | null };
    }>(secret, `/v1/jobs/${job.id}/status`);
    expect(["queued", "running"]).not.toContain(result.job.status);
    return result.job;
  }, BACKGROUND_WORK);
}

function translateFile(secret: string, projectId: string, sourceFileId: string) {
  return runJob(secret, {
    type: "file",
    projectId,
    fileInput: {
      sourceFileId,
      fileFormat: "json",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    },
  });
}

describe("AI features", () => {
  useE2eBrowser();

  // @journey translate.file
  it("translates an uploaded file", async () => {
    const source = { welcome: "Welcome back, {name}", signOut: "Sign out" };
    const { projectId, secret, file } = await provisionUploadedFile(source);

    expect(await translateFile(secret, projectId, file.id)).toMatchObject({
      status: "succeeded",
      lastError: null,
    });

    const { translations } = await publicApiJson<{
      translations: Array<{ key: string; text: string }>;
    }>(secret, `/v1/projects/${projectId}/translations?locale=fr-FR`);
    expect(Object.fromEntries(translations.map(({ key, text }) => [key, text]))).toEqual({
      welcome: "[fr-FR] Welcome back, {name}",
      signOut: "[fr-FR] Sign out",
    });
  }, 300_000);

  // @journey translate.failed
  it("fails a file translation when the model refuses it", async () => {
    const { projectId, secret, file } = await provisionUploadedFile({ broken: "MOCK_AI_FAIL" });

    const job = await translateFile(secret, projectId, file.id);
    expect(job.status).toBe("failed");
    expect(job.lastError).toBeTruthy();
  }, 300_000);

  // @journey translate.strings
  it("translates a string job", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginAsAdmin(page);
    const { projectId } = await provisionNativeProjectFixture(identity, "AI string E2E");
    const { secret } = await createApiKey(page, identity);

    const job = await runJob(secret, {
      type: "string",
      projectId,
      stringInput: {
        sourceText: "Save changes",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      },
    });
    expect(job).toMatchObject({ status: "succeeded", lastError: null });

    const [saved] = await db
      .select({ result: schema.jobs.outcomePayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, job.id));
    expect(saved!.result).toMatchObject({
      translations: [{ locale: "fr-FR", text: "[fr-FR] Save changes" }],
    });
  }, 240_000);

  // @journey editor.suggest.ai
  it("suggests a translation in the editor", async () => {
    const source = { welcome: `Welcome back ${randomUUID().slice(0, 8)}` };
    const { page, identity, projectId, sourcePath } = await provisionUploadedFile(source);

    const query = new URLSearchParams({ sourcePath, locale: "fr-FR" });
    await page.goto(
      e2eUrl(
        organizationPath(
          identity.organizationSlug,
          `/projects/${projectId}/files/content-editor?${query}`,
        ),
      ),
      { waitUntil: "domcontentloaded", timeout: 60_000 },
    );
    // The first visit asks for a layout, then starts a tour.
    for (const message of [
      onboardingMessages.skip,
      contentEditorLayoutOnboardingMessages.skipTour,
    ]) {
      await page
        .getByRole("button", { name: uiText(message), exact: true })
        .click({ timeout: 30_000 });
    }
    const row = page.locator("[data-segment-row]").filter({ hasText: source.welcome });
    await row.click({ timeout: 30_000 });
    // The compact grid has no room for the suggestion: the menu item changes once it is ready.
    for (const message of [
      contentEditorEditorPanelMessages.generateAiSuggestion,
      contentEditorEditorPanelMessages.useAiSuggestion,
    ]) {
      await row
        .getByRole("button", { name: uiText(contentEditorSegmentActionsMessages.triggerAria) })
        .click();
      await page.getByRole("menuitem", { name: uiText(message) }).click({ timeout: 30_000 });
    }
    const translationBox = row.getByRole("textbox").first();
    await vi.waitFor(async () => {
      const text = await translationBox.evaluate(
        (box) => (box as HTMLTextAreaElement).value ?? box.textContent,
      );
      expect(text).toBe(`[fr-FR] ${source.welcome}`);
    }, BACKGROUND_WORK);
  }, 300_000);

  // @journey flow.chat
  it("answers a chat message", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginAsAdmin(page);
    await page.goto(e2eUrl(organizationPath(identity.organizationSlug, "/inbox/new")), {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });

    const message = `hello ${randomUUID().slice(0, 8)}`;
    await page.getByPlaceholder(uiText(chatDockMessages.emptyComposer)).fill(message);
    await page.getByRole("button", { name: uiText(replyComposerMessages.sendReply) }).click();
    await page
      .getByText(`Mock reply to: ${message}`)
      .first()
      .waitFor({ state: "visible", timeout: 60_000 });
  }, 180_000);
});
