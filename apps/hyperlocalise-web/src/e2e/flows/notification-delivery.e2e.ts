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
 * How a person's notifications reach them outside the Inbox: as Slack direct messages, in their own
 * language and at their own morning, and with what a task email says about the task. Resend and
 * Slack are stand-ins. notification-settings.e2e.ts tests which emails are sent at all.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { localeDialogMessages } from "@/components/locale-toggle/locale-dialog.messages";
import { createEmailCopy } from "@/emails/issue-inbox-notifications-copy";
import type { EmailNotificationItem } from "@/emails/issue-inbox-notifications-email";
import { db, schema } from "@/lib/database/client";
import { DAILY_DIGEST_HOUR, lastDailyDigestAt } from "@/lib/notifications/daily-digest";
import { preferencesFormMessages } from "@/packages/workspace/setting-preferences/app-preferences-form.messages";
import { notificationGroupsTableMessages as groups } from "@/packages/workspace/setting-preferences/choosing-updates/notification-groups-table.messages";
import { notificationPreferencesFormMessages as messages } from "@/packages/workspace/setting-preferences/notification-preferences-form.messages";
import { slackChannelMessages } from "@/packages/workspace/setting-preferences/slack-channel.messages";

import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { seedSourceFile, seedStringsTask } from "../helpers/content-editor-fixture";
import { runCron } from "../helpers/cron";
import { notificationEmailsTo } from "../helpers/emails";
import { ageNotices, readNotice } from "../helpers/inbox-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  addTeammate,
  chooseOption,
  switchTo,
  type Teammate,
} from "../helpers/job-template-fixture";
import { announceChanges } from "../helpers/person-task-fixture";
import {
  chooseTimeZone,
  openPreferences,
  waitForPreferences,
  waitForPreferencesForm,
} from "../helpers/preferences-fixture";
import {
  connectSlack,
  createSlackWorkspace,
  makeSlackBusy,
  readSlackDirectMessages,
} from "../helpers/slack-fixture";
import { uiText } from "../helpers/ui-text";

const SAVED = { timeout: 30_000, interval: 250 };
/** Several people sign in in turn. */
const TEST_TIMEOUT_MS = 300_000;
const MINUTE_MS = 60_000;
const FRENCH = "fr-FR";
/** Far enough apart that no two mornings are close, and none of them changes its clocks at 9. */
const TIME_ZONES = ["Asia/Tokyo", "Europe/Berlin", "America/New_York"] as const;
const DUE_AT = new Date("2031-01-05T08:00:00Z");
/** Seven words in three strings. */
const STRINGS = [
  { key: "cart.pay", sourceText: "Pay now" },
  { key: "cart.empty", sourceText: "Your cart is empty" },
  { key: "cart.help", sourceText: "Help" },
];
/** What the app says first in a direct message, once someone connects Slack. */
const SLACK_HELLO =
  "Your Hyperlocalise notifications now come here too. You choose which ones in your account settings.";

/** A signed-in admin with a project that has a file, and two translators. */
async function signInWithTranslators() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Notification delivery E2E");
  const add = (firstName: string) =>
    addTeammate(identity, project.organizationId, "translator", {
      firstName,
      lastName: "Delivery",
    });
  const ana = await add("Ana");
  const ben = await add("Ben");
  const { keyIds } = await seedSourceFile(project, "locales/cart.json", STRINGS);
  return { page, identity, project, ana, ben, keyIds };
}

/** Gives a person a task on these strings, and returns the notice they get about it. */
async function giveTask(
  project: NativeProjectFixture,
  owner: Teammate,
  task: { title: string; keyIds: string[]; dueAt?: Date; targetLocales?: string[] },
) {
  const id = await seedStringsTask(project, { ownerUserId: owner.userId, ...task });
  await announceChanges([{ id, title: task.title }]);
  return readNotice(owner.userId, task.title);
}

async function openAccountSettings(page: Page, project: NativeProjectFixture) {
  await openPage(
    page,
    organizationPath(project.organizationSlug, "/settings/account"),
    "page-settings-account",
  );
  return page.getByTestId("page-settings-account");
}

/** Changes a setting on the account page and waits for go-svc to save it. */
async function saveSetting(page: Page, change: () => Promise<void>) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.request().method() === "PUT" &&
        new URL(candidate.url()).pathname.endsWith("/notification-preferences"),
      { timeout: SAVED.timeout },
    ),
    change(),
  ]);
  expect(response.status()).toBe(200);
}

/** Asks for one email a day, on the open account page. */
async function chooseDailyEmail(page: Page) {
  const time = new Intl.DateTimeFormat("en", { timeStyle: "short", timeZone: "UTC" }).format(
    Date.UTC(2000, 0, 1, DAILY_DIGEST_HOUR),
  );
  const format = page
    .getByTestId("page-settings-account")
    .getByRole("combobox", { name: uiText(messages.emailFormatLabel), exact: true });
  await saveSetting(page, () => chooseOption(page, format, uiText(messages.formatDaily, { time })));
}

/** Sends every digest that is due, and what Slack did not take before. */
async function sendDue() {
  await runCron("issue-notification-digest");
}

describe("notifications outside the Inbox", () => {
  useE2eBrowser();

  // @journey home.settings.slack
  it(
    "sends a translator's notifications as Slack direct messages, for what they choose, until they disconnect",
    async () => {
      const { page, identity, project, ana, keyIds } = await signInWithTranslators();
      const payNow = [keyIds["cart.pay"]!];
      const admin = { name: "Admin", email: identity.email };
      const slack = await createSlackWorkspace({
        name: "Delivery Slack",
        people: [admin, { name: "Ana", email: ana.identity.email }],
        channels: ["general"],
      });
      const [slackAdmin, slackAna] = [slack.people[0]!, slack.people[1]!];
      const settingText = async (message: MessageDescriptor, values?: Record<string, string>) =>
        page
          .getByTestId("page-settings-account")
          .getByText(uiText(message, values), { exact: true })
          .waitFor({ state: "visible", timeout: SAVED.timeout });
      const button = (message: MessageDescriptor) =>
        page
          .getByTestId("page-settings-account")
          .getByRole("button", { name: uiText(message), exact: true });

      // Only an admin can bring in the workspace's Slack.
      await switchTo(page, ana);
      await openAccountSettings(page, project);
      await settingText(slackChannelMessages.askAdmin);
      expect(await button(slackChannelMessages.connect).count()).toBe(0);
      await page.context().clearCookies();
      await switchTo(page, { identity, userId: project.userId, displayName: "Admin" });
      await connectSlack(page, identity, slack, slackAdmin);

      // Slack's messages start when she asks for them, not with what she was told before.
      await giveTask(project, ana, { title: "Before Slack", keyIds: payNow });
      await switchTo(page, ana);
      await openAccountSettings(page, project);
      await button(slackChannelMessages.connect).click();
      await settingText(slackChannelMessages.connectedTo, { team: slack.name });
      const textsOf = async (person: typeof slackAna) =>
        (await readSlackDirectMessages(person)).map(({ text }) => text);
      expect(await textsOf(slackAna)).toEqual([SLACK_HELLO]);

      const first = await giveTask(project, ana, {
        title: "First in Slack",
        keyIds: payNow,
        dueAt: DUE_AT,
      });
      const firstText = "New job for you: First in Slack";
      expect(await textsOf(slackAna)).toEqual([SLACK_HELLO, firstText]);
      const [, message] = await readSlackDirectMessages(slackAna);
      const blocks = JSON.stringify(message!.blocks);
      expect(blocks).toContain(`/inbox/notifications/${first.id}`);
      expect(blocks).toContain("2 words, due Jan 5, 8:00 AM UTC");

      // What Slack turns away is sent again later, once.
      await makeSlackBusy(slack, 1);
      const second = await giveTask(project, ana, { title: "While Slack is busy", keyIds: payNow });
      const secondText = "New job for you: While Slack is busy";
      expect(await textsOf(slackAna)).toEqual([SLACK_HELLO, firstText]);
      // Still after she connected: the sweep leaves the newest ones to the request that made them.
      await db
        .update(schema.userSlackConnections)
        .set({ createdAt: new Date(Date.now() - 30 * MINUTE_MS) })
        .where(eq(schema.userSlackConnections.userId, ana.userId));
      await ageNotices([second]);
      await sendDue();
      await sendDue();
      expect(await textsOf(slackAna)).toEqual([SLACK_HELLO, firstText, secondText]);

      // She keeps tasks in her Inbox and takes them out of Slack.
      const tasksInSlack = page.getByTestId("page-settings-account").getByRole("checkbox", {
        name: uiText(groups.inChannel, {
          group: uiText(groups.tasks),
          channel: uiText(groups.slack),
        }),
        exact: true,
      });
      await vi.waitFor(async () => expect(await tasksInSlack.isChecked()).toBe(true), SAVED);
      await saveSetting(page, () => tasksInSlack.click());
      await giveTask(project, ana, { title: "Only in the Inbox", keyIds: payNow });
      await saveSetting(page, () => tasksInSlack.click());
      await giveTask(project, ana, { title: "In Slack again", keyIds: payNow });
      const all = [SLACK_HELLO, firstText, secondText, "New job for you: In Slack again"];
      expect(await textsOf(slackAna)).toEqual(all);

      await button(slackChannelMessages.disconnect).click();
      await button(slackChannelMessages.connect).waitFor({
        state: "visible",
        timeout: SAVED.timeout,
      });
      await giveTask(project, ana, { title: "After Slack", keyIds: payNow });
      expect(await textsOf(slackAna)).toEqual(all);
      // The admin set up Slack for the workspace, and did not ask for messages of their own.
      expect(await textsOf(slackAdmin)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.settings.language
  it(
    "writes in each reader's language and time zone, and sends the daily email after their own morning",
    async () => {
      const { page, project, ana, ben, keyIds } = await signInWithTranslators();
      const task = { title: "Cart strings", keyIds: Object.values(keyIds), dueAt: DUE_AT };
      // Whose morning was last, now, and whose is hours further back.
      const [anaZone, benZone] = TIME_ZONES.toSorted(
        (a, b) =>
          lastDailyDigestAt(new Date(), b).getTime() - lastDailyDigestAt(new Date(), a).getTime(),
      ) as [string, string];

      await switchTo(page, ana);
      await openAccountSettings(page, project);
      await chooseDailyEmail(page);
      await openPreferences(page, project.organizationSlug);
      await chooseTimeZone(page, anaZone);
      await waitForPreferences(ana.userId, { timezone: anaZone });
      await page
        .getByRole("button", { name: uiText(preferencesFormMessages.languageTitle) })
        .click();
      await page
        .getByRole("dialog", { name: uiText(localeDialogMessages.title) })
        .locator(`button[lang="${FRENCH}"]`)
        .click();
      await page.waitForURL((url) => url.pathname.startsWith(`/${FRENCH}/org/`), {
        timeout: 60_000,
      });
      await waitForPreferencesForm(page, FRENCH);
      await waitForPreferences(ana.userId, { locale: FRENCH });

      await switchTo(page, ben);
      await openAccountSettings(page, project);
      await chooseDailyEmail(page);
      await openPreferences(page, project.organizationSlug);
      await chooseTimeZone(page, benZone);
      await waitForPreferences(ben.userId, { timezone: benZone, locale: "en" });

      const anaNotice = await giveTask(project, ana, task);
      const benNotice = await giveTask(project, ben, task);
      const arriveBeforeMorningOf = async (timeZone: string, ids: string[]) => {
        const createdAt = new Date(lastDailyDigestAt(new Date(), timeZone).getTime() - MINUTE_MS);
        for (const id of ids) {
          await db
            .update(schema.issueNotifications)
            .set({ createdAt })
            .where(eq(schema.issueNotifications.id, id));
        }
      };
      const emailsTo = (person: Teammate) => notificationEmailsTo(person.identity.email);

      // They have just arrived, so both wait for the next morning.
      await sendDue();
      expect(await emailsTo(ana)).toEqual([]);
      expect(await emailsTo(ben)).toEqual([]);

      // Just before 9 in the morning for Ana, when Ben's morning was over.
      await arriveBeforeMorningOf(anaZone, [anaNotice.id, benNotice.id]);
      await sendDue();
      expect(await emailsTo(ana)).toHaveLength(1);
      expect(await emailsTo(ben)).toEqual([]);

      await arriveBeforeMorningOf(benZone, [benNotice.id]);
      await sendDue();
      await sendDue();
      const [french, ...moreToAna] = await emailsTo(ana);
      const [english, ...moreToBen] = await emailsTo(ben);
      expect([moreToAna, moreToBen]).toEqual([[], []]);
      expect(french!.notificationIds).toEqual([anaNotice.id]);
      expect(english!.notificationIds).toEqual([benNotice.id]);

      // A text that has no French yet is in English, so the copy itself says what to expect.
      const expectWrittenFor = (
        email: typeof french,
        { locale, timeZone }: { locale: typeof FRENCH | "en"; timeZone: string },
      ) => {
        const copy = createEmailCopy({ locale, timeZone, hourCycle: "h12" });
        const item: EmailNotificationItem = {
          id: email!.notificationIds[0]!,
          type: "job_assigned",
          issueId: null,
          issueTitle: task.title,
          issueLabel: "",
          actorName: "",
          actorInitials: "",
          actionHref: "",
          wordCount: 7,
          dueAt: DUE_AT.toISOString(),
        };
        expect(email!.subject).toBe(copy.subject([item]));
        expect(email!.html).toContain(`lang="${locale}"`);
        expect(email!.text).toContain(copy.detail(item)!);
        expect(email!.text).toContain(copy.due(item));
      };
      expectWrittenFor(english, { locale: "en", timeZone: benZone });
      expectWrittenFor(french, { locale: FRENCH, timeZone: anaZone });
      expect(english!.text).toContain("Jan 5");
      expect(french!.text).toContain("5 janv.");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.settings.size
  it(
    "says in a task email how many words the task is and when it is due",
    async () => {
      const { project, ana, ben, keyIds } = await signInWithTranslators();
      // The words are counted once, however many languages the task has.
      const whole = {
        title: "Whole cart",
        keyIds: Object.values(keyIds),
        dueAt: DUE_AT,
        targetLocales: [FRENCH, "de-DE"],
      };
      const part = { title: "Only the total", keyIds: [keyIds["cart.empty"]!] };
      const wholeNotice = await giveTask(project, ana, whole);
      const partNotice = await giveTask(project, ben, part);
      await ageNotices([wholeNotice, partNotice]);
      await sendDue();

      const [anaEmails, benEmails] = await Promise.all(
        [ana, ben].map(({ identity }) => notificationEmailsTo(identity.email)),
      );
      expect(anaEmails!.map(({ subject }) => subject)).toEqual(["New job for you: Whole cart"]);
      expect(benEmails!.map(({ subject }) => subject)).toEqual(["New job for you: Only the total"]);
      const [anaEmail, benEmail] = [anaEmails![0]!, benEmails![0]!];
      expect(anaEmail.text).toContain("7 words, due Jan 5, 8:00 AM UTC");
      expect(anaEmail.html).toContain("Jan 5, 8:00 AM UTC");
      expect(anaEmail.html).toContain("German (Germany)");
      // Without a due date, it says only how much there is to do.
      expect(benEmail.text).toContain("4 words");
      expect(benEmail.text).not.toContain("due");
      expect(benEmail.html).not.toContain(">Due<");
    },
    TEST_TIMEOUT_MS,
  );
});
