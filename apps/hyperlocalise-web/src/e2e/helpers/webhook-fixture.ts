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
 * Outgoing webhooks. They arrive at docker/webhook-receiver-e2e, a customer's own server, where each
 * test has an inbox. Nothing is sent until `sendDueWebhooks` runs the scheduled job.
 */
import { createHmac, randomUUID } from "node:crypto";

import { and, count, desc, eq, isNull, or } from "drizzle-orm";
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { webhooksPageContentMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/webhooks-page-content.messages";
import { db, schema } from "@/lib/database/client";
import type { WebhookEventType } from "@/lib/outbound-webhooks/webhook-event-types";

import { organizationPath } from "../constants";
import { openDialog, openPage } from "../fixtures/browser";
import { errorAlerts } from "./alerts";
import { runCron } from "./cron";
import type { EmulatorIdentity } from "./emulator-identity";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { announceChanges, requestAs, seedPersonTasks } from "./person-task-fixture";
import { uiText } from "./ui-text";

/** The test controls of docker/webhook-receiver-e2e/server.mjs, published on the host. */
const WEBHOOK_RECEIVER_URL = process.env.E2E_WEBHOOK_RECEIVER_URL ?? "http://localhost:4130";
/** Where the app sends webhooks, through the mock gateway. */
const RECEIVER_ORIGIN = "https://hooks.webhook-receiver.test";
const SECRET_PREFIX = "whsec_";
const UI_TIMEOUT_MS = 30_000;
/** Two runs of the job, one of which may wait ten seconds for a receiver that never answers. */
const SEND_WORK = { timeout: 90_000, interval: 500 };

/** How an inbox answers one request. `hang` never answers. */
export type WebhookAnswer =
  | { status: number; headers?: Record<string, string>; body?: string }
  | { hang: true };

export type ReceivedWebhook = {
  method: string;
  headers: Record<string, string>;
  /** As it arrived, which is what the signature covers. */
  body: string;
  receivedAt: string;
};

export type WebhookInbox = { name: string; url: string };
export type SavedEndpoint = { id: string; secret: string };

function receiver(path: string, method = "GET", body?: unknown) {
  return fetch(new URL(path, WEBHOOK_RECEIVER_URL), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** Opens an empty inbox. It gives these answers in turn, then accepts everything with 204. */
export async function openWebhookInbox(answers: WebhookAnswer[] = []): Promise<WebhookInbox> {
  const name = randomUUID();
  expect((await receiver(`/inboxes/${name}`, "PUT", { answers })).status).toBe(204);
  return { name, url: `${RECEIVER_ORIGIN}/${name}` };
}

/** A tool of a customer's MCP server, and what it returns when called. */
export type McpServerToolFixture = {
  name: string;
  title: string;
  description: string;
  answer: string;
};

/**
 * Opens an inbox that is a customer's MCP server. It asks for this token. Answers set with
 * `setWebhookAnswers` come first, for example to let it be down for a while.
 */
export async function openMcpServer(mcp: {
  token: string;
  tools: McpServerToolFixture[];
}): Promise<WebhookInbox> {
  const name = randomUUID();
  expect((await receiver(`/inboxes/${name}`, "PUT", { mcp })).status).toBe(204);
  return { name, url: `${RECEIVER_ORIGIN}/${name}` };
}

/** The names of the tools that were called on a customer's MCP server, oldest first. */
export async function readMcpToolCalls(server: WebhookInbox): Promise<string[]> {
  return (await readWebhooks(server))
    .filter(({ body }) => body)
    .map(({ body }) => JSON.parse(body) as { method: string; params?: { name?: string } })
    .filter(({ method }) => method === "tools/call")
    .map(({ params }) => params?.name ?? "");
}

/** Changes how an inbox answers from now on. Its requests stay. */
export async function setWebhookAnswers(inbox: WebhookInbox, answers: WebhookAnswer[]) {
  expect((await receiver(`/inboxes/${inbox.name}/answers`, "PUT", { answers })).status).toBe(204);
}

/** The requests an inbox received, oldest first. */
export async function readWebhooks(inbox: WebhookInbox): Promise<ReceivedWebhook[]> {
  const response = await receiver(`/inboxes/${inbox.name}/requests`);
  expect(response.status).toBe(200);
  return ((await response.json()) as { requests: ReceivedWebhook[] }).requests;
}

/**
 * The signature a receiver works out from the secret it saved, as the Standard Webhooks spec
 * says. It does not use the app's own code, which would hide a mistake there.
 */
export function expectedSignature({ headers, body }: ReceivedWebhook, secret: string) {
  expect(secret.startsWith(SECRET_PREFIX)).toBe(true);
  const digest = createHmac("sha256", Buffer.from(secret.slice(SECRET_PREFIX.length), "base64"))
    .update(`${headers["webhook-id"]}.${headers["webhook-timestamp"]}.${body}`)
    .digest("base64");
  return `v1,${digest}`;
}

/** Expects a request to be signed with exactly these secrets, the current one first. */
export function expectSignedWith(webhook: ReceivedWebhook, secrets: readonly string[]) {
  expect(webhook.headers["webhook-signature"]?.split(" ")).toEqual(
    secrets.map((secret) => expectedSignature(webhook, secret)),
  );
}

export async function openWebhooksPage(page: Page, { organizationSlug }: EmulatorIdentity) {
  await openPage(page, organizationPath(organizationSlug, "/settings/webhooks"), "page-webhooks");
}

/** Opens the dialog that adds a workspace's first endpoint. */
export async function openAddEndpointDialog(page: Page, identity: EmulatorIdentity) {
  await openWebhooksPage(page, identity);
  return openDialog(
    page,
    page.getByRole("button", { name: uiText(messages.emptyAddEndpoint), exact: true }),
    uiText(messages.createDialogTitle),
  );
}

/** Reads the signing secret from the dialog that shows it once, and closes the dialog. */
export async function takeShownSecret(page: Page) {
  const dialog = page.getByRole("dialog", { name: uiText(messages.secretDialogTitle) });
  await dialog.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  const secret = await dialog.locator("input").inputValue();
  await dialog.getByRole("button", { name: uiText(messages.done), exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  return secret;
}

/** Adds an endpoint through go-svc, as the settings page does. */
export async function addWebhookEndpoint(
  owner: EmulatorIdentity,
  input: { url: string; eventTypes?: WebhookEventType[]; projectId?: string },
): Promise<SavedEndpoint> {
  const { status, body } = await requestAs({ identity: owner }, "POST", "/webhook-endpoints", {
    eventTypes: ["job.status_changed"],
    ...input,
  });
  expect(status, JSON.stringify(body)).toBe(201);
  const { webhookEndpoint, secret } = body as { webhookEndpoint: { id: string }; secret: string };
  return { id: webhookEndpoint.id, secret };
}

/** A workspace's endpoints, as saved. */
export async function readWebhookEndpoints(organizationId: string) {
  return db
    .select()
    .from(schema.webhookEndpoints)
    .where(eq(schema.webhookEndpoints.organizationId, organizationId));
}

export async function readWebhookEndpoint(endpointId: string) {
  const [endpoint] = await db
    .select()
    .from(schema.webhookEndpoints)
    .where(eq(schema.webhookEndpoints.id, endpointId));
  return endpoint!;
}

/** An endpoint's deliveries, newest first. */
export async function readDeliveries(endpointId: string) {
  return db
    .select()
    .from(schema.webhookDeliveries)
    .where(eq(schema.webhookDeliveries.endpointId, endpointId))
    .orderBy(desc(schema.webhookDeliveries.createdAt));
}

/** The one delivery of an endpoint that got one event. */
export async function readOnlyDelivery(endpointId: string) {
  const deliveries = await readDeliveries(endpointId);
  expect(deliveries).toHaveLength(1);
  return deliveries[0]!;
}

/**
 * Gives the owner a task in this project, marks it done, and waits until the scheduled job has
 * queued its webhooks. Returns the task's id.
 */
export async function finishTask(owner: EmulatorIdentity, project: NativeProjectFixture) {
  const [task] = await seedPersonTasks(project, project.userId, [
    { title: `Check the menu ${randomUUID().slice(0, 8)}`, ownerUserId: project.userId },
  ]);
  const { status, body } = await requestAs(
    { identity: owner },
    "POST",
    `/jobs/${task!.id}/mark-done`,
  );
  expect(status, JSON.stringify(body)).toBe(200);
  await announceChanges([task!]);
  return task!.id;
}

/**
 * Runs the scheduled job until none of the endpoint's deliveries is due. A delivery is not sent in
 * the run that queued it, and one run may leave some for the next.
 */
export async function sendDueWebhooks(endpointId: string) {
  await vi.waitFor(async () => {
    await runCron("job-change-events");
    const due = (await readDeliveries(endpointId)).filter(
      ({ status, nextAttemptAt }) => status === "pending" && nextAttemptAt <= new Date(),
    );
    expect(due).toEqual([]);
  }, SEND_WORK);
}

/**
 * Sends what a workspace's content changes lead to. A 100% event is only written by the run after
 * the change, so this goes on until no change waits to be handed out or counted.
 */
export async function sendContentWebhooks(organizationId: string, endpointIds: readonly string[]) {
  const { contentChangeEvents: events } = schema;
  await vi.waitFor(async () => {
    for (const endpointId of endpointIds) {
      await sendDueWebhooks(endpointId);
    }
    const [waiting] = await db
      .select({ total: count() })
      .from(events)
      .where(
        and(
          eq(events.organizationId, organizationId),
          or(isNull(events.dispatchedAt), isNull(events.progressCheckedAt)),
        ),
      );
    expect(waiting!.total).toBe(0);
  }, SEND_WORK);
}

/** Ends the wait before the next attempt of a delivery, which can be hours. */
export async function makeRetryDue(deliveryId: string) {
  await db
    .update(schema.webhookDeliveries)
    .set({ nextAttemptAt: new Date(Date.now() - 1_000) })
    .where(eq(schema.webhookDeliveries.id, deliveryId));
}

/** How long a delivery waits between its last attempt and the next, in minutes. */
export function retryDelayMinutes({
  lastAttemptAt,
  nextAttemptAt,
}: Awaited<ReturnType<typeof readOnlyDelivery>>) {
  return (nextAttemptAt.getTime() - lastAttemptAt!.getTime()) / 60_000;
}

/** The deliveries that the open settings page shows. */
export function deliveryRows(page: Page) {
  // The innermost items: the endpoint is a list item around them.
  return page
    .getByTestId("page-webhooks")
    .getByRole("listitem")
    .filter({ hasNot: page.getByRole("listitem") });
}

/** Waits until the open settings page says that the test event did not arrive, and why. */
export async function expectTestFailed(page: Page, reason: string) {
  await errorAlerts(page)
    .filter({ hasText: uiText(messages.testFailed) })
    .getByText(uiText(messages.testFailedReason, { reason }), { exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Opens an endpoint's recent deliveries on the open settings page, and returns their rows. */
export async function openRecentDeliveries(page: Page) {
  await page
    .getByRole("button", { name: uiText(messages.showDeliveries), exact: true })
    .click({ timeout: UI_TIMEOUT_MS });
  const rows = deliveryRows(page);
  await rows.first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return rows;
}
