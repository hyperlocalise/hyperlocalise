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
 * Outgoing webhooks, from a job change to the request a customer's server receives. The scheduled
 * job that sends them works for every workspace, so this flow is in SERIAL_FLOWS.
 */
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { webhooksPageContentMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/webhooks-page-content.messages";
import { db, schema } from "@/lib/database/client";
import {
  WEBHOOK_AUTO_DISABLE_AFTER_FAILURES,
  WEBHOOK_MAX_ATTEMPTS,
} from "@/lib/outbound-webhooks/webhook-deliveries";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { runCron } from "../helpers/cron";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { waitForDone } from "../helpers/done-mark";
import { requestAs } from "../helpers/person-task-fixture";
import { createApiKey, publicApiJson } from "../helpers/public-api";
import { chooseProperty, setProperties } from "../helpers/property-menu";
import { uiText } from "../helpers/ui-text";
import {
  addWebhookEndpoint,
  deliveryRows,
  expectSignedWith,
  expectTestFailed,
  finishTask,
  makeRetryDue,
  openAddEndpointDialog,
  openRecentDeliveries,
  openWebhookInbox,
  openWebhooksPage,
  readDeliveries,
  readOnlyDelivery,
  readWebhookEndpoint,
  readWebhookEndpoints,
  readWebhooks,
  retryDelayMinutes,
  sendDueWebhooks,
  setWebhookAnswers,
  takeShownSecret,
} from "../helpers/webhook-fixture";
import { expectFailure } from "../helpers/failure-notice";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const DAY_MS = 24 * 60 * 60_000;
/** Receivers reject a request that is older than this. */
const MAX_AGE_MS = 5 * 60_000;
/** go-svc and public-api write this text, so there is no app message for it. */
const URL_REFUSED = "Use an HTTPS URL on a public host.";
/** A public name that leads to 127.0.0.1 in `web`. See `extra_hosts` in docker-compose.e2e.yml. */
const NAME_WITH_PRIVATE_ADDRESS = "https://api.openai.com/webhooks";
const PRIVATE_URLS = [
  "https://127.0.0.1/hook",
  "https://10.0.0.8/hook",
  "https://172.20.0.1/hook",
  "https://192.168.1.1/hook",
  "https://169.254.169.254/latest/meta-data",
  "https://localhost/hook",
  "https://[::1]/hook",
  "https://[fd00::1]/hook",
  // 127.0.0.1, written in other ways.
  "https://2130706433/hook",
  "https://127.1/hook",
  "https://[0:0:0:0:0:ffff:7f00:1]/hook",
];

async function provisionProject() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Webhooks E2E");
  return { page, owner, project };
}

describe("outgoing webhooks", () => {
  useE2eBrowser();

  // @journey dev.hook
  it(
    "sends a job change to the endpoint a person added, signed with the secret shown once",
    async () => {
      const { page, owner, project } = await provisionProject();
      const otherProject = await provisionNativeProjectFixture(owner, "Webhooks other E2E");
      const inbox = await openWebhookInbox();

      const dialog = await openAddEndpointDialog(page, owner);
      await dialog.getByLabel(uiText(messages.urlLabel), { exact: true }).fill(inbox.url);
      await chooseProperty(dialog, uiText(messages.projectLabel), project.projectName);
      await setProperties(
        dialog,
        uiText(messages.eventsLabel),
        [
          messages.eventCreated,
          messages.eventStatusChanged,
          messages.eventAssigneeChanged,
          messages.eventDueDateChanged,
          messages.eventUrgencyChanged,
          messages.eventDetailsChanged,
        ].map((message) => uiText(message)),
        [uiText(messages.eventStatusChanged)],
      );
      await dialog.getByRole("button", { name: uiText(messages.create), exact: true }).click();
      const secret = await takeShownSecret(page);
      const [endpoint] = await readWebhookEndpoints(project.organizationId);
      expect(endpoint).toMatchObject({
        url: inbox.url,
        projectId: project.projectId,
        eventTypes: ["job.status_changed"],
        disabledAt: null,
      });
      // The secret is not stored as it was shown.
      expect(JSON.stringify(endpoint)).not.toContain(secret);

      // Neither another project's change nor the new task itself is sent.
      await finishTask(owner, otherProject);
      const taskId = await finishTask(owner, project);
      await sendDueWebhooks(endpoint!.id);

      const webhooks = await readWebhooks(inbox);
      expect(webhooks).toHaveLength(1);
      const webhook = webhooks[0]!;
      expect(webhook.method).toBe("POST");
      expect(webhook.headers).toMatchObject({
        "content-type": "application/json",
        "user-agent": "Hyperlocalise-Webhooks/1.0",
      });
      expectSignedWith(webhook, [secret]);
      const sentAt = Number(webhook.headers["webhook-timestamp"]) * 1_000;
      expect(Math.abs(Date.now() - sentAt)).toBeLessThan(MAX_AGE_MS);
      // The whole body: IDs and statuses, with no title, text or person in it.
      const delivery = await readOnlyDelivery(endpoint!.id);
      expect(JSON.parse(webhook.body)).toEqual({
        id: delivery.eventId,
        type: "job.status_changed",
        createdAt: expect.any(String),
        data: {
          job: {
            id: taskId,
            projectId: project.projectId,
            kind: "proofread",
            status: "succeeded",
            previousStatus: "waiting_for_review",
            assigneeType: "user",
          },
        },
      });
      expect(delivery).toMatchObject({
        id: webhook.headers["webhook-id"],
        status: "succeeded",
        attemptCount: 1,
        lastResponseStatus: 204,
        lastError: null,
      });

      // The next run of the job does not send it twice.
      await runCron("job-change-events");
      expect(await readWebhooks(inbox)).toHaveLength(1);

      await openWebhooksPage(page, owner);
      const rows = await openRecentDeliveries(page);
      expect(await rows.count()).toBe(1);
      const row = rows.first();
      await row.getByText("job.status_changed", { exact: true }).waitFor({ state: "visible" });
      await row
        .getByText(uiText(messages.deliverySucceeded), { exact: true })
        .waitFor({ state: "visible" });
      expect(await page.locator("body").innerText()).not.toContain(secret);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.hook.test
  it(
    "sends a test event at once, shows whether it arrived, and never sends it twice",
    async () => {
      const { page, owner } = await provisionProject();
      const inbox = await openWebhookInbox([{ status: 204 }, { status: 500 }]);
      const endpoint = await addWebhookEndpoint(owner, { url: inbox.url });
      await openWebhooksPage(page, owner);
      const sendTest = page.getByRole("button", { name: uiText(messages.sendTest), exact: true });

      await sendTest.click({ timeout: UI_TIMEOUT_MS });
      await waitForDone(page, messages.testSucceeded);
      const [webhook, ...more] = await readWebhooks(inbox);
      expect(more).toEqual([]);
      expectSignedWith(webhook!, [endpoint.secret]);
      const arrived = await readOnlyDelivery(endpoint.id);
      expect(arrived).toMatchObject({
        id: webhook!.headers["webhook-id"],
        eventType: "webhook.test",
        eventId: null,
        status: "succeeded",
        attemptCount: 1,
        lastResponseStatus: 204,
        lastError: null,
      });
      // An example without anything of the workspace in it.
      expect(JSON.parse(webhook!.body)).toEqual({
        id: expect.any(String),
        type: "webhook.test",
        createdAt: expect.any(String),
        data: {},
      });

      // The page opens the endpoint's deliveries, where a test can't be sent again.
      const row = deliveryRows(page).filter({ hasText: "webhook.test" });
      await row
        .getByText(uiText(messages.deliverySucceeded), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await row
        .getByText(uiText(messages.testRedeliveryUnavailable), { exact: true })
        .waitFor({ state: "visible" });
      expect(
        await row.getByRole("button", { name: uiText(messages.redeliver), exact: true }).count(),
      ).toBe(0);

      // The receiver breaks. The page gives the reason, and the test is not tried again.
      await sendTest.click({ timeout: UI_TIMEOUT_MS });
      await expectTestFailed(page, "http_500");
      const [failed] = await readDeliveries(endpoint.id);
      expect(failed).toMatchObject({
        eventType: "webhook.test",
        status: "failed",
        attemptCount: 1,
        lastResponseStatus: 500,
        lastError: "http_500",
      });
      await makeRetryDue(failed!.id);
      await sendDueWebhooks(endpoint.id);
      expect(await readWebhooks(inbox)).toHaveLength(2);
      // A failed test does not bring the endpoint closer to being switched off.
      expect(await readWebhookEndpoint(endpoint.id)).toMatchObject({
        consecutiveFailures: 0,
        disabledAt: null,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.hook.retry
  it(
    "tries again later with the same id and body, and does not follow a redirect",
    async () => {
      const { owner, project } = await provisionProject();
      const elsewhere = await openWebhookInbox();
      const inbox = await openWebhookInbox([
        { status: 500 },
        { status: 307, headers: { location: elsewhere.url } },
        { hang: true },
      ]);
      const endpoint = await addWebhookEndpoint(owner, { url: inbox.url });
      await finishTask(owner, project);

      const failures = [
        { lastError: "http_500", lastResponseStatus: 500, minutes: 1 },
        { lastError: "http_307", lastResponseStatus: 307, minutes: 5 },
        { lastError: "timeout", lastResponseStatus: null, minutes: 30 },
      ];
      for (const [index, { minutes, ...failure }] of failures.entries()) {
        const attemptCount = index + 1;
        await sendDueWebhooks(endpoint.id);
        const delivery = await readOnlyDelivery(endpoint.id);
        expect(delivery).toMatchObject({
          status: "pending",
          attemptCount,
          completedAt: null,
          ...failure,
        });
        expect(retryDelayMinutes(delivery)).toBe(minutes);
        expect(await readWebhookEndpoint(endpoint.id)).toMatchObject({
          consecutiveFailures: attemptCount,
          disabledAt: null,
        });
        // Before its time, the job leaves it alone.
        await runCron("job-change-events");
        expect(await readWebhooks(inbox)).toHaveLength(attemptCount);
        await makeRetryDue(delivery.id);
      }

      await sendDueWebhooks(endpoint.id);
      const delivery = await readOnlyDelivery(endpoint.id);
      expect(delivery).toMatchObject({
        status: "succeeded",
        attemptCount: 4,
        lastResponseStatus: 204,
        lastError: null,
        completedAt: expect.any(Date),
      });
      // One success clears the count that would switch the endpoint off.
      expect(await readWebhookEndpoint(endpoint.id)).toMatchObject({ consecutiveFailures: 0 });

      const webhooks = await readWebhooks(inbox);
      expect(webhooks).toHaveLength(4);
      for (const webhook of webhooks) {
        expect(webhook.headers["webhook-id"]).toBe(delivery.id);
        expect(webhook.body).toBe(webhooks[0]!.body);
        expectSignedWith(webhook, [endpoint.secret]);
      }
      expect(await readWebhooks(elsewhere)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.hook.retry > dev.hook.again
  it(
    "gives up after the last attempt, and sends it again when a person asks",
    async () => {
      const { page, owner, project } = await provisionProject();
      const inbox = await openWebhookInbox([{ status: 503 }, { status: 503 }]);
      const endpoint = await addWebhookEndpoint(owner, { url: inbox.url });
      await finishTask(owner, project);
      await sendDueWebhooks(endpoint.id);
      const { id } = await readOnlyDelivery(endpoint.id);
      const redeliver = () =>
        requestAs(
          { identity: owner },
          "POST",
          `/webhook-endpoints/${endpoint.id}/deliveries/${id}/redeliver`,
        );

      // It still has retries, so nobody can send it again.
      expect(await redeliver()).toMatchObject({
        status: 409,
        body: { error: "webhook_delivery_pending" },
      });

      // Only the last attempt is left.
      await db
        .update(schema.webhookDeliveries)
        .set({ attemptCount: WEBHOOK_MAX_ATTEMPTS - 1 })
        .where(eq(schema.webhookDeliveries.id, id));
      await makeRetryDue(id);
      await sendDueWebhooks(endpoint.id);
      expect(await readOnlyDelivery(endpoint.id)).toMatchObject({
        status: "failed",
        attemptCount: WEBHOOK_MAX_ATTEMPTS,
        lastError: "http_503",
        completedAt: expect.any(Date),
      });
      await makeRetryDue(id);
      await runCron("job-change-events");
      expect(await readWebhooks(inbox)).toHaveLength(2);

      await openWebhooksPage(page, owner);
      const row = (await openRecentDeliveries(page)).first();
      await row
        .getByText(uiText(messages.deliveryFailed), { exact: true })
        .waitFor({ state: "visible" });
      await row.getByRole("button", { name: uiText(messages.redeliver), exact: true }).click();
      await waitForDone(page, messages.redeliverQueued);
      expect(await readOnlyDelivery(endpoint.id)).toMatchObject({
        id,
        status: "pending",
        attemptCount: 0,
      });

      // It starts over: a failure is retried after a minute, as for a new delivery.
      await setWebhookAnswers(inbox, [{ status: 503 }]);
      await sendDueWebhooks(endpoint.id);
      const failedAgain = await readOnlyDelivery(endpoint.id);
      expect(failedAgain).toMatchObject({ status: "pending", attemptCount: 1 });
      expect(retryDelayMinutes(failedAgain)).toBe(1);
      await makeRetryDue(id);
      await sendDueWebhooks(endpoint.id);
      expect(await readOnlyDelivery(endpoint.id)).toMatchObject({
        id,
        status: "succeeded",
        attemptCount: 2,
      });

      const webhooks = await readWebhooks(inbox);
      expect(webhooks).toHaveLength(4);
      for (const webhook of webhooks) {
        expect(webhook.headers["webhook-id"]).toBe(id);
        expect(webhook.body).toBe(webhooks[0]!.body);
        expectSignedWith(webhook, [endpoint.secret]);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.hook.secret
  it(
    "signs with the old secret too after a rotation, until its time is over",
    async () => {
      const { page, owner, project } = await provisionProject();
      const inbox = await openWebhookInbox();
      const { id: endpointId, secret: first } = await addWebhookEndpoint(owner, { url: inbox.url });
      /** Finishes one more task, and returns the webhook about it. */
      const sendOne = async () => {
        const taskId = await finishTask(owner, project);
        await sendDueWebhooks(endpointId);
        const webhook = (await readWebhooks(inbox)).at(-1)!;
        expect(JSON.parse(webhook.body)).toMatchObject({ data: { job: { id: taskId } } });
        return webhook;
      };
      const original = await sendOne();
      expectSignedWith(original, [first]);

      await openWebhooksPage(page, owner);
      await page
        .getByRole("button", { name: uiText(messages.rotateSecret), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      const second = await takeShownSecret(page);
      expect(second).not.toBe(first);
      const { previousSecretExpiresAt } = await readWebhookEndpoint(endpointId);
      expect(Math.abs(previousSecretExpiresAt!.getTime() - Date.now() - DAY_MS)).toBeLessThan(
        MAX_AGE_MS,
      );
      // The receiver can use either secret for a day.
      expectSignedWith(await sendOne(), [second, first]);

      await db
        .update(schema.webhookEndpoints)
        .set({ previousSecretExpiresAt: new Date(Date.now() - 1_000) })
        .where(eq(schema.webhookEndpoints.id, endpointId));
      expectSignedWith(await sendOne(), [second]);

      // Without a grace period, the old secret stops at once.
      const { secret: apiKey } = await createApiKey(page, owner);
      const rotated = await publicApiJson<{
        secret: string;
        previousSecretExpiresAt: string | null;
      }>(apiKey, `/v1/webhook-endpoints/${endpointId}/rotate-secret`, 200, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gracePeriodSeconds: 0 }),
      });
      expect(rotated.previousSecretExpiresAt).toBeNull();
      expect([first, second]).not.toContain(rotated.secret);
      expectSignedWith(await sendOne(), [rotated.secret]);

      // An old delivery that is sent again keeps its id, and gets the current secret's signature.
      const originalId = original.headers["webhook-id"]!;
      await publicApiJson(
        apiKey,
        `/v1/webhook-endpoints/${endpointId}/deliveries/${originalId}/redeliver`,
        202,
        { method: "POST" },
      );
      await sendDueWebhooks(endpointId);
      const webhooks = await readWebhooks(inbox);
      expect(webhooks).toHaveLength(5);
      const again = webhooks.at(-1)!;
      expect(again.headers["webhook-id"]).toBe(originalId);
      expect(again.body).toBe(original.body);
      expectSignedWith(again, [rotated.secret]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.hook.refused
  it(
    "refuses a private address when an endpoint is saved, and again when it sends",
    async () => {
      const { page, owner, project } = await provisionProject();
      const dialog = await openAddEndpointDialog(page, owner);
      await dialog.getByLabel(uiText(messages.urlLabel), { exact: true }).fill(PRIVATE_URLS[0]!);
      await dialog.getByRole("button", { name: uiText(messages.create), exact: true }).click();
      await expectFailure(page, URL_REFUSED);

      const { secret: apiKey } = await createApiKey(page, owner);
      const refused = { error: "webhook_url_invalid", message: URL_REFUSED };
      for (const url of PRIVATE_URLS) {
        expect(
          await requestAs({ identity: owner }, "POST", "/webhook-endpoints", { url }),
          url,
        ).toMatchObject({ status: 400, body: refused });
        expect(
          await publicApiJson(apiKey, "/v1/webhook-endpoints", 400, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url }),
          }),
          url,
        ).toMatchObject(refused);
      }
      expect(await readWebhookEndpoints(project.organizationId)).toEqual([]);

      const inbox = await openWebhookInbox();
      const endpoint = await addWebhookEndpoint(owner, { url: inbox.url });
      const change = (url: string) =>
        requestAs({ identity: owner }, "PATCH", `/webhook-endpoints/${endpoint.id}`, { url });
      expect(await change(PRIVATE_URLS[0]!)).toMatchObject({ status: 400, body: refused });
      expect(await readWebhookEndpoint(endpoint.id)).toMatchObject({ url: inbox.url });

      // Only looking the name up shows where it leads, which the app does each time it sends.
      expect(await change(NAME_WITH_PRIVATE_ADDRESS)).toMatchObject({ status: 200 });
      await openWebhooksPage(page, owner);
      await page
        .getByRole("button", { name: uiText(messages.sendTest), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await expectTestFailed(page, "unsafe_url");
      const blocked = { attemptCount: 1, lastError: "unsafe_url", lastResponseStatus: null };
      expect(await readOnlyDelivery(endpoint.id)).toMatchObject({
        eventType: "webhook.test",
        status: "failed",
        ...blocked,
      });

      await finishTask(owner, project);
      await sendDueWebhooks(endpoint.id);
      const [delivery] = await readDeliveries(endpoint.id);
      expect(delivery).toMatchObject({
        eventType: "job.status_changed",
        status: "pending",
        ...blocked,
      });

      // Once the endpoint has a public address again, the retry arrives there.
      expect(await change(inbox.url)).toMatchObject({ status: 200 });
      await makeRetryDue(delivery!.id);
      await sendDueWebhooks(endpoint.id);
      const webhooks = await readWebhooks(inbox);
      expect(webhooks.map(({ headers }) => headers["webhook-id"])).toEqual([delivery!.id]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.hook.off
  it(
    "switches an endpoint off after too many failures, until a person turns it on",
    async () => {
      const { page, owner, project } = await provisionProject();
      const inbox = await openWebhookInbox([{ status: 500 }]);
      const endpoint = await addWebhookEndpoint(owner, { url: inbox.url });
      await db
        .update(schema.webhookEndpoints)
        .set({ consecutiveFailures: WEBHOOK_AUTO_DISABLE_AFTER_FAILURES - 1 })
        .where(eq(schema.webhookEndpoints.id, endpoint.id));

      await finishTask(owner, project);
      await sendDueWebhooks(endpoint.id);
      expect(await readWebhookEndpoint(endpoint.id)).toMatchObject({
        disabledAt: expect.any(Date),
        disabledReason: "too_many_failures",
      });

      // What still waited is dropped, and a new change is not queued.
      const { id } = await readOnlyDelivery(endpoint.id);
      await makeRetryDue(id);
      await finishTask(owner, project);
      await sendDueWebhooks(endpoint.id);
      expect(await readOnlyDelivery(endpoint.id)).toMatchObject({
        id,
        status: "failed",
        attemptCount: 1,
        lastError: "endpoint_disabled",
      });
      expect(await readWebhooks(inbox)).toHaveLength(1);

      await openWebhooksPage(page, owner);
      await page
        .getByText(uiText(messages.statusAutoDisabled), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("button", { name: uiText(messages.enableEndpoint), exact: true })
        .click();
      await vi.waitFor(
        async () => {
          expect(await readWebhookEndpoint(endpoint.id)).toMatchObject({
            disabledAt: null,
            disabledReason: null,
            consecutiveFailures: 0,
          });
        },
        { timeout: UI_TIMEOUT_MS, interval: 250 },
      );

      const taskId = await finishTask(owner, project);
      await sendDueWebhooks(endpoint.id);
      const webhooks = await readWebhooks(inbox);
      expect(webhooks).toHaveLength(2);
      expect(JSON.parse(webhooks[1]!.body)).toMatchObject({ data: { job: { id: taskId } } });
    },
    TEST_TIMEOUT_MS,
  );
});
