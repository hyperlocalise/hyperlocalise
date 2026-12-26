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
 * What an admin is told when the workspace needs them: a webhook that was switched off, a content
 * sync that failed, and AI credit that runs out. They are told once each, in the Inbox and by email,
 * and the notice leads to where they deal with it.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { WEBHOOK_AUTO_DISABLE_AFTER_FAILURES } from "@/lib/outbound-webhooks/webhook-deliveries";
import { inboxNotificationsMessages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";
import { inboxBellMessages } from "@/packages/inbox/following-updates/inbox-bell.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { spendAllowance, spendAllowanceDownTo } from "../helpers/billing";
import { PATH_TEMPLATE, REPOSITORY_FOLDER } from "../helpers/content-sync-fixture";
import { runCron } from "../helpers/cron";
import { notificationEmailsTo } from "../helpers/emails";
import { ageNotices, openInbox, readInbox } from "../helpers/inbox-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { addTeammate } from "../helpers/job-template-fixture";
import { uiText } from "../helpers/ui-text";
import {
  addWebhookEndpoint,
  finishTask,
  openWebhookInbox,
  readWebhookEndpoint,
  sendDueWebhooks,
} from "../helpers/webhook-fixture";

const TEST_TIMEOUT_MS = 300_000;
const PAGE_TIMEOUT_MS = 60_000;
/** A run of a sync is background work. */
const SYNC_WORK = { timeout: 90_000, interval: 500 };
/** What a GitLab run stores when its connection is gone. */
const CONNECTION_REMOVED =
  "The GitLab connection this sync uses was removed in Integrations. Choose another connection in the project's Sync settings.";
const AI_TOKENS = "ai_tokens";

/** A signed-in admin with a project, and a colleague who runs projects but not the workspace. */
async function signInWithManager() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Workspace warnings E2E");
  const manager = await addTeammate(identity, project.organizationId, "localization_manager", {
    firstName: "Mia",
    lastName: "Manager",
  });
  return { page, identity, project, manager };
}

/** Runs the scheduled job that looks for trouble, and sends the emails that are due. */
async function lookForTrouble() {
  await runCron("issue-notification-digest");
}

/** The admin's notices of one kind. A finished task has notices of its own. */
async function warningsOf(userId: string, types: readonly string[]) {
  return (await readInbox(userId)).filter(({ type }) => types.includes(type));
}

/** Opens a notice, checks what it says, and follows its button. */
async function followWarning(
  page: Page,
  project: NativeProjectFixture,
  notice: { id: string },
  expected: {
    label: MessageDescriptor;
    text: MessageDescriptor;
    reason?: string;
    button: MessageDescriptor;
    path: string;
    testId: string;
  },
) {
  await openInbox(page, project.organizationSlug, notice.id);
  const panel = page.getByRole("region", { name: uiText(expected.label), exact: true });
  await panel
    .getByText(uiText(expected.text), { exact: true })
    .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
  if (expected.reason) {
    expect(await panel.getByText(expected.reason, { exact: true }).count()).toBe(1);
  }
  await panel.getByRole("link", { name: uiText(expected.button), exact: true }).click();
  await page.waitForURL((url) => url.pathname.endsWith(expected.path), {
    timeout: PAGE_TIMEOUT_MS,
  });
  await page.getByTestId(expected.testId).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
}

/** An hourly sync that is due, with a GitLab connection that is gone. */
async function addBrokenSync({ organizationId, projectId }: NativeProjectFixture) {
  const [sync] = await db
    .insert(schema.projectContentSyncs)
    .values({
      organizationId,
      projectId,
      schedule: "hourly",
      nextRunAt: new Date(Date.now() - 60_000),
      syncConfig: {
        provider: "gitlab",
        connectionId: "1",
        resourceKey: "e2e/removed",
        providerFolder: REPOSITORY_FOLDER,
        projectFolder: "gitlab/e2e/removed",
        pathTemplate: PATH_TEMPLATE,
        gitlabConnectionId: randomUUID(),
      },
    })
    .returning({ id: schema.projectContentSyncs.id });
  return sync!.id;
}

async function runSyncUntilFailed(syncId: string) {
  await runCron("project-content-sync");
  await vi.waitFor(async () => {
    const runs = await db
      .select({
        status: schema.projectContentSyncRuns.status,
        trigger: schema.projectContentSyncRuns.trigger,
      })
      .from(schema.projectContentSyncRuns)
      .where(eq(schema.projectContentSyncRuns.syncId, syncId));
    expect(runs).toEqual([{ status: "failed", trigger: "scheduled" }]);
  }, SYNC_WORK);
}

describe("workspace warnings", () => {
  useE2eBrowser();

  // @journey home.settings.health
  it(
    "tell an admin once when a webhook is switched off and when a content sync fails",
    async () => {
      const { page, identity, project, manager } = await signInWithManager();
      const inbox = await openWebhookInbox([{ status: 500 }]);
      const endpoint = await addWebhookEndpoint(identity, { url: inbox.url });
      await db
        .update(schema.webhookEndpoints)
        .set({ consecutiveFailures: WEBHOOK_AUTO_DISABLE_AFTER_FAILURES - 1 })
        .where(eq(schema.webhookEndpoints.id, endpoint.id));
      const syncId = await addBrokenSync(project);

      await finishTask(identity, project);
      await sendDueWebhooks(endpoint.id);
      expect(await readWebhookEndpoint(endpoint.id)).toMatchObject({
        disabledReason: "too_many_failures",
      });
      await runSyncUntilFailed(syncId);

      await lookForTrouble();
      await lookForTrouble();
      const types = ["webhook_stopped", "content_sync_failed"];
      const warnings = await warningsOf(project.userId, types);
      const host = new URL(inbox.url).host;
      expect(warnings.map(({ type, title }) => [type, title]).toSorted()).toEqual([
        ["content_sync_failed", project.projectName],
        ["webhook_stopped", host],
      ]);
      expect(await warningsOf(manager.userId, types)).toEqual([]);

      await ageNotices(warnings);
      await lookForTrouble();
      const emails = await notificationEmailsTo(identity.email);
      expect(emails.flatMap(({ notificationIds }) => notificationIds)).toEqual(
        expect.arrayContaining(warnings.map(({ id }) => id)),
      );
      expect(await notificationEmailsTo(manager.identity.email)).toEqual([]);

      const [syncFailed, webhookStopped] = warnings.toSorted((a, b) =>
        a.type.localeCompare(b.type),
      );
      await followWarning(page, project, webhookStopped!, {
        label: inboxNotificationsMessages.webhookStoppedType,
        text: inboxNotificationsMessages.webhookStoppedPanel,
        button: inboxBellMessages.openWebhooks,
        path: "/settings/webhooks",
        testId: "page-webhooks",
      });
      await followWarning(page, project, syncFailed!, {
        label: inboxNotificationsMessages.contentSyncFailedType,
        text: inboxNotificationsMessages.contentSyncFailedPanel,
        reason: CONNECTION_REMOVED,
        button: inboxBellMessages.openSync,
        path: `/projects/${project.projectId}/sync/${syncId}`,
        testId: "page-project-repository-sync",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.settings.health
  it(
    "tell an admin once when little AI credit is left, and again when it is used up",
    async () => {
      const { page, identity, project, manager } = await signInWithManager();
      const types = ["ai_credit_low", "ai_credit_used_up"];
      const readWarnings = async () =>
        (await warningsOf(project.userId, types)).map(({ type, read }) => ({ type, read }));
      // Only workspaces that used AI lately are asked how much credit is left.
      await db.insert(schema.usageEvents).values({
        organizationId: project.organizationId,
        featureId: AI_TOKENS,
        operationKey: `e2e:${randomUUID()}`,
        source: "e2e",
        credentialSource: "gateway",
      });

      await lookForTrouble();
      expect(await readWarnings()).toEqual([]);

      await spendAllowanceDownTo(project.organizationId, AI_TOKENS, 10);
      await lookForTrouble();
      await lookForTrouble();
      expect(await readWarnings()).toEqual([{ type: "ai_credit_low", read: false }]);
      const [low] = await warningsOf(project.userId, types);
      await ageNotices([low!]);
      await lookForTrouble();
      const billing = {
        button: inboxBellMessages.openBilling,
        path: "/settings/billing",
        testId: "page-billing",
      };
      await followWarning(page, project, low!, {
        ...billing,
        label: inboxNotificationsMessages.aiCreditLowType,
        text: inboxNotificationsMessages.aiCreditLowPanel,
      });

      await spendAllowance(project.organizationId, AI_TOKENS);
      await lookForTrouble();
      const [, usedUp] = await warningsOf(project.userId, types);
      await ageNotices([usedUp!]);
      await lookForTrouble();
      // The first notice no longer says how things are, so it stops asking for attention.
      expect(await readWarnings()).toHaveLength(2);
      expect(await readWarnings()).toEqual(
        expect.arrayContaining([
          { type: "ai_credit_low", read: true },
          { type: "ai_credit_used_up", read: false },
        ]),
      );
      await followWarning(page, project, usedUp!, {
        ...billing,
        label: inboxNotificationsMessages.aiCreditUsedUpType,
        text: inboxNotificationsMessages.aiCreditUsedUpPanel,
      });

      const [organization] = await db
        .select({ name: schema.organizations.name })
        .from(schema.organizations)
        .where(eq(schema.organizations.id, project.organizationId));
      const emails = await notificationEmailsTo(identity.email);
      expect(emails.map(({ subject }) => subject)).toEqual([
        `AI credit is running low in ${organization!.name}`,
        `AI credit is used up in ${organization!.name}`,
      ]);
      expect(await warningsOf(manager.userId, types)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
