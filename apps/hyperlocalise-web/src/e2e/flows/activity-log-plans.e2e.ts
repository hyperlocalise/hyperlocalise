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
/** How far back each plan shows activity, and who can export it. */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { planLimitMessages } from "@/components/ui/plan-limit.messages";
import { db, schema } from "@/lib/database/client";
import { activityLogExportMessages } from "@/packages/workspace/following-activity/activity-log-export.messages";
import { activityLogsPageContentMessages as messages } from "@/packages/workspace/following-activity/activity-logs.messages";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  entryText,
  LOADED,
  openActivityLog,
  seedActivityEntries,
  shownEntries,
} from "../helpers/activity-log-fixture";
import { setWorkspacePlan } from "../helpers/billing";
import { openContentEditor, provisionEditorFixture } from "../helpers/content-editor-fixture";
import { openPanel } from "../helpers/editor-actions";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { localIds } from "../helpers/library-fixture";
import { openMembersPage, orgRequest } from "../helpers/members";
import { readPlaywrightDownload } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const ADMIN_NAME = "E2E Admin";
const DAY_MS = 86_400_000;
/** go-svc remembers the days of a plan with a limit for 10 seconds, so that an upgrade shows soon. */
const PLAN_CHANGE = { timeout: 30_000, interval: 1_000 };

const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);
const limitText = (days: number) => uiText(planLimitMessages.historyDays, { days });

async function startAsAdmin() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const { organizationId, userId } = await localIds(admin);
  return { page, admin, organizationId, adminId: userId };
}

/** Stores one entry for each age in days, and returns the sentences that the page shows for them. */
async function seedAges(organizationId: string, actorUserId: string, ages: readonly number[]) {
  const tag = `Plan ${randomUUID().slice(0, 8)}`;
  const names = ages.map((age) => `${tag} ${age} days`);
  await seedActivityEntries(
    organizationId,
    ages.map((age, index) => ({ name: names[index]!, actorUserId, createdAt: daysAgo(age) })),
  );
  const sentences = names.map((name) => entryText(ADMIN_NAME, messages.projectCreatedAction, name));
  return { tag, names, sentences };
}

async function readLog(authorization: string, organizationSlug: string, query = "") {
  const { status, body } = await orgRequest(
    authorization,
    organizationSlug,
    "GET",
    `/activity-logs${query}`,
  );
  expect(status).toBe(200);
  return body as {
    activityLogs: { payload: { name?: string } }[];
    historyDays: number | null;
    olderHidden: boolean;
  };
}

async function expectShown(page: Page, tag: string, expected: readonly string[]) {
  await vi.waitFor(async () => {
    expect((await shownEntries(page)).filter((text) => text.includes(tag))).toEqual(expected);
  }, LOADED);
}

describe("activity log by plan", () => {
  useE2eBrowser();

  // @journey people.log
  it(
    "shows the days of Free, Pro and Enterprise, and older entries after an upgrade",
    async () => {
      const { page, admin, organizationId, adminId } = await startAsAdmin();
      const { tag, names, sentences } = await seedAges(organizationId, adminId, [1, 20, 300, 900]);
      const authorization = await openMembersPage(page, admin);

      // Each plan after the first is an upgrade: nothing was deleted, so more comes back.
      for (const [plan, days, shown] of [
        ["free", 10, 1],
        ["pro", 40, 2],
        ["enterprise", 730, 3],
      ] as const) {
        await setWorkspacePlan(organizationId, plan);
        await vi.waitFor(async () => {
          const log = await readLog(authorization, admin.organizationSlug);
          expect(log, plan).toMatchObject({ historyDays: days, olderHidden: true });
          expect(
            log.activityLogs
              .map(({ payload }) => payload.name)
              .filter((name) => name?.includes(tag)),
          ).toEqual(names.slice(0, shown));
        }, PLAN_CHANGE);

        await openActivityLog(page, admin.organizationSlug);
        await page.getByText(limitText(days), { exact: true }).waitFor(LOADED);
        await expectShown(page, tag, sentences.slice(0, shown));
        // Nothing is bigger than Enterprise. The bar under every page has its own link to the plans.
        expect(
          await page
            .getByTestId("page-activity-logs")
            .getByRole("link", { name: uiText(planLimitMessages.changePlan) })
            .count(),
          plan,
        ).toBe(plan === "enterprise" ? 0 : 1);
      }

      // Growth has no number of days, so it shows everything and says nothing about the plan.
      await setWorkspacePlan(organizationId, "growth");
      await vi.waitFor(async () => {
        expect(await readLog(authorization, admin.organizationSlug)).toMatchObject({
          historyDays: null,
          olderHidden: false,
        });
      }, PLAN_CHANGE);
      await openActivityLog(page, admin.organizationSlug);
      await expectShown(page, tag, sentences);
      expect(await page.getByText(uiText(planLimitMessages.historyOlder)).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.log
  it(
    "leaves the older versions of a string out of its history on Free",
    async () => {
      const { page, admin, organizationId, adminId } = await startAsAdmin();
      await setWorkspacePlan(organizationId, "free");
      const { project, file } = await provisionEditorFixture(admin, [
        { key: "cart", sourceText: "Your cart", text: "Votre panier", status: "needs_review" },
      ]);
      const keyId = file.keyIds.cart!;
      const [translation] = await db
        .select({ id: schema.projectTranslations.id })
        .from(schema.projectTranslations)
        .where(eq(schema.projectTranslations.translationKeyId, keyId));
      const revisions = schema.projectTranslationRevisions;
      const saved = (text: string, days: number) => ({
        organizationId,
        projectId: project.projectId,
        translationId: translation!.id,
        translationKeyId: keyId,
        targetLocale: "fr-FR",
        text,
        status: "needs_review" as const,
        provenance: "manual" as const,
        origin: "human" as const,
        actorKind: "user",
        actorUserId: adminId,
        createdAt: daysAgo(days),
      });
      await db.delete(revisions).where(eq(revisions.translationKeyId, keyId));
      await db.insert(revisions).values([saved("Ancien panier", 60), saved("Votre panier", 2)]);

      await openContentEditor(page, project, file.sourcePath);
      await openPanel(page, "activity");
      await page.getByText(limitText(10), { exact: true }).waitFor(LOADED);
      expect(await page.getByText("Ancien panier").count()).toBe(0);

      await setWorkspacePlan(organizationId, "growth");
      await vi.waitFor(async () => {
        await page.reload({ waitUntil: "domcontentloaded" });
        await openPanel(page, "activity");
        await page.getByText("Ancien panier").first().waitFor({ timeout: 10_000 });
      }, BACKGROUND_WORK);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.log.export
  it(
    "exports a year of activity for an Enterprise admin",
    async () => {
      const { page, admin, organizationId, adminId } = await startAsAdmin();
      await setWorkspacePlan(organizationId, "enterprise");
      const { tag } = await seedAges(organizationId, adminId, [1, 200, 360, 400]);
      const authorization = await openMembersPage(page, admin);
      const started = await orgRequest(
        authorization,
        admin.organizationSlug,
        "POST",
        "/activity-logs/exports",
        { from: daysAgo(365).toISOString(), to: new Date().toISOString() },
      );
      expect(started).toMatchObject({ status: 202, body: { export: { status: "queued" } } });

      await openActivityLog(page, admin.organizationSlug);
      await page
        .getByRole("button", { name: uiText(activityLogExportMessages.open), exact: true })
        .click();
      const download = page.getByRole("dialog").getByRole("button", {
        name: new RegExp(`^${uiText(activityLogExportMessages.download)}`),
      });
      await download.waitFor({ timeout: BACKGROUND_WORK.timeout });
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 60_000 }),
        download.click(),
      ]);
      expect(file.suggestedFilename()).toMatch(/\.csv$/);
      const csv = (await readPlaywrightDownload(file)).toString("utf8");
      const seeded = csv.split("\n").filter((line) => line.includes(tag));
      expect(seeded).toHaveLength(3);
      expect(csv).toContain(`${tag} 360 days`);
      expect(csv).not.toContain(`${tag} 400 days`);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.log.export
  it(
    "refuses an export to other plans and other roles",
    async () => {
      const { page, admin, organizationId } = await startAsAdmin();
      const authorization = await openMembersPage(page, admin);
      const range = { from: daysAgo(3).toISOString(), to: new Date().toISOString() };
      const start = (bearer: string) =>
        orgRequest(bearer, admin.organizationSlug, "POST", "/activity-logs/exports", range);

      for (const plan of ["free", "pro", "growth"] as const) {
        await setWorkspacePlan(organizationId, plan);
        expect(await start(authorization), plan).toMatchObject({
          status: 402,
          body: { error: "activity_log_export_not_in_plan" },
        });
      }
      await openActivityLog(page, admin.organizationSlug);
      await page
        .getByRole("button", { name: uiText(activityLogExportMessages.open), exact: true })
        .click();
      const dialog = page.getByRole("dialog");
      await dialog.getByText(/comes with Enterprise/).waitFor(LOADED);
      expect(
        await dialog
          .getByRole("button", { name: uiText(activityLogExportMessages.submit) })
          .count(),
      ).toBe(0);

      // A localization manager reads the log, and still can't take it out of the app.
      await setWorkspacePlan(organizationId, "enterprise");
      const people: EmulatorIdentity[] = [
        await provisionWorkspaceMember(admin, "localization_manager"),
        await provisionWorkspaceMember(admin, "developer"),
      ];
      for (const person of people) {
        await page.context().clearCookies();
        await loginAsIdentity(page, person);
        expect(await start(await openMembersPage(page, person)), person.email).toMatchObject({
          status: 403,
          body: { error: "activity_logs_export_forbidden" },
        });
      }
    },
    TEST_TIMEOUT_MS,
  );
});
