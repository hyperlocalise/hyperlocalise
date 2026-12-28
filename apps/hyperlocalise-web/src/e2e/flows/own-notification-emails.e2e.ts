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
 * Settings → Notification emails: a manager writes the workspace's own words, gets a test, and the
 * people of the workspace get them. The Resend emulator keeps the emails.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { emailNameMessages as names } from "@/packages/workspace/writing-emails/email-names.messages";
import { writingEmailsMessages as messages } from "@/packages/workspace/writing-emails/writing-emails.messages";

import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { emailsTo, notificationEmailsTo } from "../helpers/emails";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { addTeammate } from "../helpers/job-template-fixture";
import { announceChanges, seedPersonTasks, type PersonTask } from "../helpers/person-task-fixture";
import { uiText } from "../helpers/ui-text";

const SAVED = { timeout: 30_000, interval: 250 };
/** The first visit of each page compiles it. */
const TEST_TIMEOUT_MS = 180_000;

async function openTaskEmail(page: Page, organizationSlug: string) {
  await openPage(
    page,
    organizationPath(organizationSlug, "/settings/notification-emails"),
    "page-notification-emails",
  );
  const name = uiText(names.jobAssigned);
  await page
    .getByRole("button", { name: uiText(messages.editNamed, { email: name }), exact: true })
    .click();
  return page.getByRole("dialog", { name, exact: true });
}

describe("a workspace's own notification emails", () => {
  useE2eBrowser();

  // @journey home.settings.words
  it(
    "are written with a preview and a test, and then reach people in those words",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Own emails E2E");
      const ana = await addTeammate(admin, project.organizationId, "reviewer", {
        firstName: "Ana",
        lastName: "Emails",
      });
      await db
        .update(schema.userNotificationPreferences)
        .set({ emailEnabled: true, emailFormat: "immediate" })
        .where(eq(schema.userNotificationPreferences.userId, ana.userId));

      const email = await openTaskEmail(page, project.organizationSlug);
      const text = (label: string) => email.getByRole("textbox", { name: label, exact: true });
      const [subject, message] = [uiText(messages.subjectLabel), uiText(messages.messageLabel)];
      await text(subject).click();
      await page.keyboard.type("For you: ");
      await email
        .getByRole("button", { name: uiText(messages.insertNamed, { field: subject }) })
        .click();
      await page.getByRole("menuitem", { name: uiText(messages.variableTitle) }).click();
      await page.keyboard.type(", ");
      await email
        .getByRole("button", { name: uiText(messages.insertNamed, { field: subject }) })
        .click();
      await page.getByRole("menuitem", { name: uiText(messages.variableWords) }).click();

      // A web address is refused before anything is sent or saved.
      await text(message).click();
      await page.keyboard.type("Hi {{recipient}}, see www.example.com");
      const save = email.getByRole("button", { name: uiText(messages.save), exact: true });
      await email.getByRole("alert").waitFor();
      expect(await save.isDisabled()).toBe(true);
      for (let count = 0; count < " see www.example.com".length; count += 1) {
        await page.keyboard.press("Backspace");
      }
      await page.keyboard.type(" please confirm within two hours.");

      const preview = email.frameLocator(`iframe[title="${uiText(messages.previewFrame)}"]`);
      await preview.getByText("please confirm within two hours.").waitFor({ timeout: 30_000 });

      await email.getByRole("button", { name: uiText(messages.sendTest), exact: true }).click();
      await vi.waitFor(async () => {
        const [test, ...others] = await emailsTo(admin.email);
        expect(others).toEqual([]);
        expect(test?.subject).toMatch(/^For you: .+, 1,240 words$/);
        expect(test?.text).toContain("please confirm within two hours.");
      }, SAVED);

      await save.click();
      await vi.waitFor(async () => expect(await save.isDisabled()).toBe(true), SAVED);
      const [saved] = await db
        .select()
        .from(schema.notificationEmailTexts)
        .where(eq(schema.notificationEmailTexts.organizationId, project.organizationId));
      expect(saved).toMatchObject({
        type: "job_assigned",
        locale: "all",
        subject: "For you: {{title}}, {{words}}",
        message: "Hi {{recipient}}, please confirm within two hours.",
      });

      const [task] = (await seedPersonTasks(project, project.userId, [
        { title: "Checkout texts", ownerUserId: ana.userId },
      ])) as [PersonTask];
      await announceChanges([task]);
      await vi.waitFor(async () => {
        const [sent] = await notificationEmailsTo(ana.identity.email);
        // The task's one string: "Pay now" and a made-up word.
        expect(sent?.subject).toBe("For you: Checkout texts, 3 words");
        expect(sent?.text).toContain("Hi Ana, please confirm within two hours.");
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );
});
