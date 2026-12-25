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
import { describe, expect, it } from "vite-plus/test";

import { myJobsMessages } from "@/packages/jobs/tracking-jobs/my-jobs.messages";
import { nativeJobDetailContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { jobStatusDialogsMessages } from "@/packages/jobs/completing-jobs/job-status-dialogs.messages";
import { contentEditorSegmentActionsMessages } from "../../packages/content-editor/changing-strings/string-actions.messages";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { contentEditorTargetEditorMessages } from "../../packages/content-editor/writing-translations/translation-field.messages";
import { contentEditorLayoutOnboardingMessages } from "@/components/content-editor/workspace/content-editor-layout-onboarding.messages";
import { onboardingMessages } from "@/packages/workspace/onboarding/onboarding.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsIdentity,
  provisionWorkspaceIdentity,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { joinVendorTeam, provisionVendorTaskFixture } from "../helpers/vendor-task-fixture";
import { uiText } from "../helpers/ui-text";

/** Signs in as a reviewer, then puts them in a vendor team and opens their workspace. */
async function loginAsVendor(page: ReturnType<typeof getE2ePage>) {
  const identity = await provisionWorkspaceIdentity("reviewer");
  await loginAsIdentity(page, identity);
  await joinVendorTeam(identity);
  await page.goto(e2eUrl(organizationPath(identity.organizationSlug, "/dashboard")), {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  return identity;
}

/** Where the server's own answer for a page redirects to, or "" when it sends the page. */
async function serverRedirect(page: ReturnType<typeof getE2ePage>, url: string) {
  const response = await page.request.get(url, { maxRedirects: 0 });
  if (response.status() >= 300 && response.status() < 400) {
    return response.headers().location ?? "";
  }
  return /NEXT_REDIRECT;[a-z]+;([^;"]+);/.exec(await response.text())?.[1] ?? "";
}

/** Retries a check until it passes, for a save that lands a moment after the click. */
async function waitFor(check: () => Promise<void>, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await check();
      return;
    } catch (error) {
      if (Date.now() > deadline) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

// Pages a vendor must never see: every section of a workspace but My jobs. Each sends them
// back to My jobs.
const CLOSED_PAGES = [
  "/dashboard",
  "/projects",
  "/jobs",
  "/settings/members",
  "/settings/teams",
  "/glossaries",
  "/translation-memories",
  "/dictionaries",
  "/knowledge",
  "/reports",
  "/issues",
  "/inbox",
  "/chat",
  "/automations",
  "/integrations",
  "/ai-engine",
  "/qa",
  "/domains",
  "/settings",
  "/settings/account",
  "/settings/api-keys",
  "/settings/billing",
  "/settings/project-templates",
];

describe("a person in a vendor team", () => {
  useE2eBrowser();

  // @journey people.agency.sees
  it("lands on My jobs, has nothing else in the navigation, and is sent back from closed pages", async () => {
    const page = getE2ePage();
    const identity = await loginAsVendor(page);
    const isMyJobs = (url: URL) =>
      url.pathname.endsWith(`/org/${identity.organizationSlug}/my-jobs`);

    await page.waitForURL(isMyJobs, { timeout: 30_000 });
    await page
      .getByText(uiText(myJobsMessages.assignedTab))
      .first()
      .waitFor({ state: "visible", timeout: 30_000 });
    await waitForSettledPage(page);

    // Only the Assigned list, and only one place to go.
    expect(await page.getByText(uiText(myJobsMessages.createdTab)).count()).toBe(0);
    const links = await page
      .locator('[data-slot="sidebar"] a[href]')
      .evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute("href") ?? ""));
    expect(links.length).toBeGreaterThan(0);
    for (const href of links) {
      expect(href).toContain("/my-jobs");
    }
    const orgLink = `/org/${identity.organizationSlug}`;
    for (const suffix of [
      "/projects",
      "/dashboard",
      "/glossaries",
      "/reports",
      "/settings",
      "/inbox",
    ]) {
      expect(await page.locator(`a[href$="${orgLink}${suffix}"]`).count(), suffix).toBe(0);
    }

    for (const suffix of CLOSED_PAGES) {
      const url = e2eUrl(organizationPath(identity.organizationSlug, suffix));

      // The server itself refuses, before any script runs: its answer is a redirect, either as
      // the response or, once the page has begun streaming, as the redirect Next.js writes in it.
      // The frame's own guard in the browser would hide a page the server still sent.
      let redirected = await serverRedirect(page, url);
      // /chat first forwards to the page that replaced it, then to that page in a language.
      for (let hop = 0; hop < 2 && redirected && !redirected.endsWith("/my-jobs"); hop += 1) {
        redirected = await serverRedirect(page, e2eUrl(redirected));
      }
      expect(redirected, suffix).toContain(`/org/${identity.organizationSlug}/my-jobs`);

      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForURL(isMyJobs, { timeout: 30_000 });
    }
  }, 240_000);

  // @journey people.agency.sees
  it("works an open task: its page, the editor for its file only, and Mark done ends the access", async () => {
    const page = getE2ePage();
    const identity = await loginAsVendor(page);
    const isMyJobs = (url: URL) =>
      url.pathname.endsWith(`/org/${identity.organizationSlug}/my-jobs`);
    await page.waitForURL(isMyJobs, { timeout: 30_000 });
    const task = await provisionVendorTaskFixture(identity);
    const taskUrl = e2eUrl(
      organizationPath(
        identity.organizationSlug,
        `/projects/${task.projectId}/jobs/${task.taskId}`,
      ),
    );

    // My jobs lists the task; its page has the editor and Mark done, and no team controls.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByText(task.taskTitle).first().click();
    await page.waitForURL((url) => url.pathname.endsWith(`/jobs/${task.taskId}`), {
      timeout: 30_000,
    });
    await page
      .getByRole("button", { name: uiText(jobStatusDialogsMessages.markTaskDone) })
      .waitFor({ state: "visible" });
    for (const message of [
      jobStatusDialogsMessages.cancelJob,
      nativeJobDetailContentMessages.markAsFailed,
    ]) {
      const name = uiText(message);
      expect(await page.getByRole("button", { name }).count(), name).toBe(0);
    }

    // The editor shows the task's file and not the project's other file.
    await page.getByText(uiText(nativeJobDetailContentMessages.openEditor)).first().click();
    await page.waitForURL((url) => url.pathname.endsWith(`/jobs/${task.taskId}/strings`), {
      timeout: 30_000,
    });
    await page
      .getByText(task.sourceTexts[0])
      .first()
      .waitFor({ state: "visible", timeout: 30_000 });
    expect(await page.getByText(`Not for the vendor`).count()).toBe(0);

    // The first visit offers a layout, then a tour. Both cover the strings.
    await page
      .getByRole("dialog", { name: uiText(contentEditorLayoutOnboardingMessages.pickerTitle) })
      .getByRole("button", { name: uiText(onboardingMessages.skip), exact: true })
      .click();
    await page
      .getByRole("button", { name: uiText(contentEditorLayoutOnboardingMessages.skipTour) })
      .click();

    // Type a translation for the first string and save it as a draft.
    const translation = `Bon retour ${task.taskId.slice(-6)}`;
    // Another string starts out open, so look for the field in this string's own row.
    const row = page.locator("[data-segment-row]").filter({ hasText: task.sourceTexts[0] });
    // A click on the translation opens the row.
    await row.getByText(`MT ${task.sourceTexts[0]}`).first().click();
    const target = row.getByRole("textbox", {
      name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
    });
    await target.click();
    // Replace the machine translation that is there.
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(translation);
    await row
      .getByRole("button", { name: uiText(contentEditorSegmentActionsMessages.triggerAria) })
      .click();
    await page
      .getByRole("menuitem", { name: uiText(contentEditorEditorPanelMessages.draftAction) })
      .click();
    await waitFor(async () => {
      const saved = await db
        .select({ text: schema.projectTranslations.text })
        .from(schema.projectTranslations)
        .where(eq(schema.projectTranslations.projectId, task.projectId));
      expect(saved.map((row) => row.text)).toContain(translation);
    });

    // Another file named in the address is not opened: the editor stays on the task's file.
    await page.goto(
      `${taskUrl}/strings?sourcePath=${encodeURIComponent(task.otherSourcePath)}&targetLocale=de-DE`,
      { waitUntil: "domcontentloaded" },
    );
    await page
      .getByText(task.sourceTexts[0])
      .first()
      .waitFor({ state: "visible", timeout: 30_000 });
    expect(await page.getByText(`Not for the vendor`).count()).toBe(0);

    // Mark done takes them back to My jobs, and the task is no longer theirs to open.
    await page.goto(taskUrl, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: uiText(jobStatusDialogsMessages.markTaskDone) }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: uiText(jobStatusDialogsMessages.markTaskDone) })
      .click();
    await page.waitForURL(isMyJobs, { timeout: 30_000 });
    await page.goto(taskUrl, { waitUntil: "domcontentloaded" });
    await page.waitForURL(isMyJobs, { timeout: 30_000 });
    await page.goto(`${taskUrl}/strings`, { waitUntil: "domcontentloaded" });
    await page.waitForURL(isMyJobs, { timeout: 30_000 });
  }, 240_000);
});
