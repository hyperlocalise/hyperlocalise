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
 * Notification settings on the account page, and the emails they lead to: none by default, one
 * digest of what is unread, or one email per notification. The Resend emulator keeps the emails.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { notificationPreferencesFormMessages as messages } from "@/packages/workspace/setting-preferences/notification-preferences-form.messages";
import { notificationGroupsTableMessages as groups } from "@/packages/workspace/setting-preferences/choosing-updates/notification-groups-table.messages";
import { inboxBellMessages } from "@/packages/inbox/following-updates/inbox-bell.messages";
import { loadErrorMessages } from "@/components/ui/load-error.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { runCron } from "../helpers/cron";
import { emailsTo, notificationEmailsTo, type SentEmail } from "../helpers/emails";
import { ageNotices, readInbox, readNotice } from "../helpers/inbox-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  addTeammate,
  chooseOption,
  switchTo,
  type Teammate,
} from "../helpers/job-template-fixture";
import { createTeam } from "../helpers/library-fixture";
import {
  announceChanges,
  expectNotices,
  joinTeam,
  requestAs,
  seedPersonTasks,
  type PersonTask,
} from "../helpers/person-task-fixture";
import { addQuery } from "../helpers/query-fixture";
import { uiText } from "../helpers/ui-text";
import { makeVendorTeamManager, moveToVendorTeam } from "../helpers/vendor-task-fixture";
import { expectFailure } from "../helpers/failure-notice";

const SAVED = { timeout: 30_000, interval: 250 };
/** Several people sign in in turn. */
const TEST_TIMEOUT_MS = 300_000;

/** A signed-in admin with a project, and two people of its team. */
async function signInWithPeople() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Notification settings E2E");
  const add = (firstName: string) =>
    addTeammate(identity, project.organizationId, "reviewer", { firstName, lastName: "Settings" });
  const ana = await add("Ana");
  const ben = await add("Ben");
  return { page, admin: { identity, userId: project.userId }, project, ana, ben };
}

async function openNotificationSettings(page: Page, organizationSlug: string) {
  await openPage(
    page,
    organizationPath(organizationSlug, "/settings/account"),
    "page-settings-account",
  );
}

function settingSwitch(page: Page, label: MessageDescriptor) {
  return page
    .getByTestId("page-settings-account")
    .getByRole("switch", { name: uiText(label), exact: true });
}

function emailFormat(page: Page) {
  return page
    .getByTestId("page-settings-account")
    .getByRole("combobox", { name: uiText(messages.emailFormatLabel), exact: true });
}

/** Waits until a setting shows as on or off. The form shows the defaults for a moment first. */
async function expectSwitch(page: Page, label: MessageDescriptor, on: boolean) {
  await vi.waitFor(async () => {
    expect(await settingSwitch(page, label).isChecked()).toBe(on);
  }, SAVED);
}

/** The checkbox for tasks to claim, in the Inbox or by email. */
function tasksToClaim(page: Page, channel: MessageDescriptor) {
  return page.getByTestId("page-settings-account").getByRole("checkbox", {
    name: `${uiText(groups.claimable)}: ${uiText(channel)}`,
    exact: true,
  });
}

async function expectTasksToClaim(page: Page, on: boolean) {
  await vi.waitFor(async () => {
    for (const channel of [groups.inbox, groups.email]) {
      expect(await tasksToClaim(page, channel).isChecked()).toBe(on);
    }
  }, SAVED);
}

/** Changes a setting and waits for go-svc to save it. */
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

async function readSettings(person: Teammate) {
  const rows = await db
    .select({
      emailEnabled: schema.userNotificationPreferences.emailEnabled,
      emailFormat: schema.userNotificationPreferences.emailFormat,
      availableTasksEnabled: schema.userNotificationPreferences.availableTasksEnabled,
    })
    .from(schema.userNotificationPreferences)
    .where(eq(schema.userNotificationPreferences.userId, person.userId));
  return rows[0] ?? null;
}

async function forgetSettings(person: Teammate) {
  await db
    .delete(schema.userNotificationPreferences)
    .where(eq(schema.userNotificationPreferences.userId, person.userId));
}

/** Which notifications each email to a person holds, oldest email first. */
async function readEmailed(person: Teammate) {
  const emails = await notificationEmailsTo(person.identity.email);
  for (const { subject, notificationIds } of emails) {
    // One notification is named in the subject, several are counted.
    const counted = `You have ${notificationIds.length} unread notifications on Hyperlocalise.`;
    if (notificationIds.length > 1) expect(subject).toBe(counted);
    else expect(subject).not.toContain("unread");
  }
  return emails.map(({ notificationIds }) => notificationIds);
}

/** Emails every person who wants a digest. It has sent them all when it answers. */
async function sendDigests() {
  await runCron("issue-notification-digest");
}

/** The link of an email that ends in `path`, on this app. */
function linkIn(email: SentEmail, path: string) {
  const link = [...email.html.matchAll(/href="([^"]+)"/g)]
    .map(([, href]) => href!)
    .find((href) => href.endsWith(path));
  expect(link, `a link to ${path}`).toBeDefined();
  const { pathname, hash } = new URL(link!);
  return e2eUrl(`${pathname}${hash}`);
}

describe("notification settings", () => {
  useE2eBrowser();

  // @journey home.settings
  // @journey home.settings.kind
  it(
    "stop notices about tasks to claim for one person of a team, until turned on again",
    async () => {
      const { page, admin, project, ana, ben } = await signInWithPeople();
      const teamId = await createTeam(project.organizationId, "Claiming team");
      await joinTeam(teamId, [ana, ben]);
      const announceTask = async (title: string, owner?: Teammate) => {
        const [task] = (await seedPersonTasks(project, admin.userId, [
          owner ? { title, ownerUserId: owner.userId } : { title, claimTeamId: teamId },
        ])) as [PersonTask];
        await announceChanges([task]);
        return task;
      };

      await switchTo(page, ana);
      await openNotificationSettings(page, project.organizationSlug);
      await expectTasksToClaim(page, true);
      await saveSetting(page, () => tasksToClaim(page, groups.inbox).click());
      await saveSetting(page, () => tasksToClaim(page, groups.email).click());
      await openNotificationSettings(page, project.organizationSlug);
      await expectTasksToClaim(page, false);
      expect(await readSettings(ana)).toEqual({
        emailEnabled: true,
        emailFormat: "digest",
        availableTasksEnabled: false,
      });

      const quiet = await announceTask("Claim without Ana");
      await expectNotices(project, quiet, [["job_available", ben.userId]]);
      // Her own tasks are not what she turned off.
      const own = await announceTask("Given to Ana", ana);
      await expectNotices(project, own, [["job_assigned", ana.userId]]);

      await saveSetting(page, () => tasksToClaim(page, groups.inbox).click());
      expect(await readSettings(ana)).toMatchObject({ availableTasksEnabled: true });
      const loud = await announceTask("Claim with Ana");
      await expectNotices(project, loud, [
        ["job_available", ana.userId],
        ["job_available", ben.userId],
      ]);
      // Nothing is sent afterwards for the task she was not told about.
      await expectNotices(project, quiet, [["job_available", ben.userId]]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.settings.digest
  it(
    "send a new account one digest of what is unread, never the same twice, and none to an account from before",
    async () => {
      const { page, admin, project, ana, ben } = await signInWithPeople();
      const titles = { query: "In the digest", read: "Already read", fresh: "Too new" };
      const assign = (title: string, person: Teammate) =>
        addQuery(project, { title, assigneeUserId: person.userId });
      await assign(titles.query, ana);
      await assign(titles.read, ana);
      await assign("For Ben", ben);
      const [task] = (await seedPersonTasks(project, admin.userId, [
        { title: "Task in the digest", ownerUserId: ana.userId },
      ])) as [PersonTask];
      await announceChanges([task]);
      await ageNotices([...(await readInbox(ana.userId)), ...(await readInbox(ben.userId))]);

      // Ben's account is from before new ones started with emails on: it has no saved settings.
      await forgetSettings(ben);
      await switchTo(page, ben);
      await openNotificationSettings(page, project.organizationSlug);
      await expectSwitch(page, messages.emailEnabledLabel, false);

      // Ana has not touched the settings.
      await switchTo(page, ana);
      await openNotificationSettings(page, project.organizationSlug);
      await expectSwitch(page, messages.emailEnabledLabel, true);
      // Digest is the format until the person picks another.
      await vi.waitFor(async () => {
        expect(await emailFormat(page).textContent()).toContain(uiText(messages.formatDigest));
      }, SAVED);
      expect(await readSettings(ana)).toEqual({
        emailEnabled: true,
        emailFormat: "digest",
        availableTasksEnabled: true,
      });

      const read = await readNotice(ana.userId, titles.read);
      expect((await requestAs(ana, "POST", `/notifications/${read.id}/read`)).status).toBeLessThan(
        300,
      );
      await assign(titles.fresh, ana);

      await sendDigests();
      const query = await readNotice(ana.userId, titles.query);
      const given = await readNotice(ana.userId, task.title);
      const digest = [query.id, given.id].toSorted();
      expect(await readEmailed(ana)).toEqual([digest]);
      const [email] = await notificationEmailsTo(ana.identity.email);
      for (const title of [titles.query, task.title]) {
        expect(email!.html).toContain(title);
      }
      for (const title of [titles.read, titles.fresh, "For Ben"]) {
        expect(email!.html).not.toContain(title);
      }
      expect([query.emailed, given.emailed]).toEqual([true, true]);
      expect(await readNotice(ana.userId, titles.read)).toMatchObject({ emailed: false });
      const fresh = await readNotice(ana.userId, titles.fresh);
      expect(fresh.emailed).toBe(false);

      // The next run has nothing to add. Later the new one is old enough, and goes alone.
      await sendDigests();
      expect(await readEmailed(ana)).toEqual([digest]);
      await ageNotices([fresh]);
      await sendDigests();
      await sendDigests();
      expect(await readEmailed(ana)).toEqual([digest, [fresh.id]]);
      // Being emailed about something does not read it.
      expect((await readInbox(ana.userId)).filter((notice) => notice.read)).toEqual([
        expect.objectContaining({ title: titles.read }),
      ]);
      expect(await readEmailed(ben)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.settings.now
  it(
    "send one email for each notification at once with Immediate, and no digest after them",
    async () => {
      const { page, admin, project, ana, ben } = await signInWithPeople();
      await switchTo(page, ana);
      await openNotificationSettings(page, project.organizationSlug);
      await expectSwitch(page, messages.emailEnabledLabel, true);
      await saveSetting(page, () =>
        chooseOption(page, emailFormat(page), uiText(messages.formatImmediate)),
      );
      expect(await readSettings(ana)).toEqual({
        emailEnabled: true,
        emailFormat: "immediate",
        availableTasksEnabled: true,
      });

      // Two tasks announced by one run, then a query from go-svc.
      const tasks: PersonTask[] = [];
      for (const [title, person] of [
        ["First task", ana],
        ["Second task", ana],
        ["Task for Ben", ben],
      ] as const) {
        tasks.push(
          ...(await seedPersonTasks(project, admin.userId, [
            { title, ownerUserId: person.userId },
          ])),
        );
      }
      await announceChanges(tasks);
      const created = await requestAs(admin, "POST", `/projects/${project.projectId}/issue-sheet`, {
        title: "Query from the app",
        assigneeUserId: ana.userId,
      });
      expect(created.status).toBe(201);

      const notices = await readInbox(ana.userId);
      expect(notices.map(({ title }) => title).toSorted()).toEqual([
        "First task",
        "Query from the app",
        "Second task",
      ]);
      const oneEach = notices.map(({ id }) => [id]).toSorted();
      await vi.waitFor(async () => {
        expect((await readEmailed(ana)).toSorted()).toEqual(oneEach);
        expect((await readInbox(ana.userId)).every(({ emailed }) => emailed)).toBe(true);
      }, SAVED);

      await ageNotices([...notices, ...(await readInbox(ben.userId))]);
      await sendDigests();
      expect((await readEmailed(ana)).toSorted()).toEqual(oneEach);
      // Ben kept what a new account starts with, a digest.
      const bens = (await readInbox(ben.userId)).map(({ id }) => id);
      expect(await readEmailed(ben)).toEqual([bens]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.settings.off
  it(
    "lead from an email to its task and to the settings, where turning emails off stops them",
    async () => {
      const { page, admin, project, ana } = await signInWithPeople();
      const announce = async (title: string) => {
        const [task] = (await seedPersonTasks(project, admin.userId, [
          { title, ownerUserId: ana.userId },
        ])) as [PersonTask];
        await announceChanges([task]);
        return readNotice(ana.userId, title);
      };
      await switchTo(page, ana);
      await openNotificationSettings(page, project.organizationSlug);
      await expectSwitch(page, messages.emailEnabledLabel, true);
      await saveSetting(page, () =>
        chooseOption(page, emailFormat(page), uiText(messages.formatImmediate)),
      );
      const emailed = await announce("Emailed task");
      await vi.waitFor(async () => {
        expect(await readEmailed(ana)).toEqual([[emailed.id]]);
      }, SAVED);
      const [email] = await notificationEmailsTo(ana.identity.email);

      await page.goto(linkIn(email!, `/inbox/notifications/${emailed.id}`), {
        waitUntil: "domcontentloaded",
      });
      await page
        .getByRole("heading", { name: "Emailed task" })
        .first()
        .waitFor({ state: "visible", timeout: SAVED.timeout });

      // A low window, so that the settings start below what it shows.
      const viewport = page.viewportSize()!;
      await page.setViewportSize({ width: viewport.width, height: 360 });
      const toggle = settingSwitch(page, messages.emailEnabledLabel);
      await openNotificationSettings(page, project.organizationSlug);
      await expectSwitch(page, messages.emailEnabledLabel, true);
      expect((await toggle.boundingBox())!.y).toBeGreaterThan(360);
      await page.goto(linkIn(email!, "/settings/account#notifications"), {
        waitUntil: "domcontentloaded",
      });
      await vi.waitFor(async () => {
        const box = await toggle.boundingBox();
        expect(box && box.y >= 0 && box.y + box.height <= 360).toBe(true);
      }, SAVED);
      await page.setViewportSize(viewport);

      // A digest would wait for the next run: turning emails off stops that one too.
      await saveSetting(page, () =>
        chooseOption(page, emailFormat(page), uiText(messages.formatDigest)),
      );
      const waiting = await announce("Waiting for a digest");
      await ageNotices([waiting]);
      await saveSetting(page, () => toggle.click());
      await openNotificationSettings(page, project.organizationSlug);
      await expectSwitch(page, messages.emailEnabledLabel, false);
      expect(await emailFormat(page).isDisabled()).toBe(true);
      await ageNotices([await announce("After emails were off")]);
      await sendDigests();
      expect(await readEmailed(ana)).toEqual([[emailed.id]]);
      // The Inbox still has them.
      expect((await readInbox(ana.userId)).map(({ title }) => title).toSorted()).toEqual([
        "After emails were off",
        "Emailed task",
        "Waiting for a digest",
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.vendor.email
  it(
    "lead a freelancer from an email to their task, and to where they turn emails off",
    async () => {
      const { page, admin, project, ana, ben } = await signInWithPeople();
      const { organizationSlug } = project;
      const on = { emailEnabled: true, emailFormat: "immediate", availableTasks: false };
      const saved = await requestAs(ana, "PUT", "/notification-preferences", on);
      expect(saved.status).toBe(200);
      // Signed in first: the first sign-in sets up their teams.
      await switchTo(page, ana);
      const { teamId } = await makeVendorTeamManager(ben.identity);
      await moveToVendorTeam(teamId, [ana.userId]);
      const announce = async (title: string) => {
        const [task] = (await seedPersonTasks(project, admin.userId, [
          { title, ownerUserId: ana.userId },
        ])) as [PersonTask];
        await announceChanges([task]);
        await readNotice(ana.userId, title);
        return task;
      };
      const task = await announce("Emailed to a freelancer");
      await vi.waitFor(async () => {
        expect(await emailsTo(ana.identity.email)).toHaveLength(1);
      }, SAVED);
      const [email] = await emailsTo(ana.identity.email);

      const taskPath = `/projects/${project.projectId}/jobs/${task.id}`;
      await page.goto(linkIn(email!, taskPath), { waitUntil: "domcontentloaded" });
      await page
        .getByTestId("page-job-detail")
        .waitFor({ state: "visible", timeout: SAVED.timeout });
      expect(new URL(page.url()).pathname.endsWith(taskPath)).toBe(true);

      await page.goto(linkIn(email!, `/org/${organizationSlug}/my-jobs#task-updates`), {
        waitUntil: "domcontentloaded",
      });
      const toggle = page.getByRole("switch", {
        name: uiText(inboxBellMessages.emailMe),
        exact: true,
      });
      await toggle.waitFor({ state: "visible", timeout: SAVED.timeout });
      await vi.waitFor(async () => expect(await toggle.isChecked()).toBe(true), SAVED);
      await saveSetting(page, () => toggle.click());
      // The settings the Inbox does not show stay as they were.
      expect(await readSettings(ana)).toEqual({
        emailEnabled: false,
        emailFormat: "immediate",
        availableTasksEnabled: false,
      });
      await announce("After they turned emails off");
      expect(await emailsTo(ana.identity.email)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.settings.unsaved
  it(
    "say when they did not load or a change was not saved, and keep what was saved",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const isSettings = (url: URL) => url.pathname.endsWith("/notification-preferences");
      const accountPage = page.getByTestId("page-settings-account");

      await page.route(isSettings, (route) => route.abort());
      await openNotificationSettings(page, identity.organizationSlug);
      const alert = accountPage.getByRole("alert").filter({ hasText: uiText(messages.loadError) });
      await alert.waitFor({ state: "visible", timeout: 60_000 });
      // The form must not show settings that it did not load.
      expect(await settingSwitch(page, messages.emailEnabledLabel).count()).toBe(0);
      await page.unroute(isSettings);
      await alert.getByRole("button", { name: uiText(loadErrorMessages.retry) }).click();
      await expectSwitch(page, messages.emailEnabledLabel, true);

      await page.route(isSettings, (route) =>
        route.request().method() === "PUT"
          ? route.fulfill({ status: 500, json: { error: "internal_error" } })
          : route.fallback(),
      );
      await settingSwitch(page, messages.emailEnabledLabel).click();
      await expectFailure(page, uiText(messages.saveError));
      await expectSwitch(page, messages.emailEnabledLabel, true);
      await page.unroute(isSettings);
      await saveSetting(page, () => settingSwitch(page, messages.emailEnabledLabel).click());
      await openNotificationSettings(page, identity.organizationSlug);
      await expectSwitch(page, messages.emailEnabledLabel, false);
    },
    TEST_TIMEOUT_MS,
  );
});
