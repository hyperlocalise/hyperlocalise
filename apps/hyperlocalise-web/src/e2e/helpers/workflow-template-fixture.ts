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
import { asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { openPage, waitForSettledPage } from "../fixtures/browser";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { uiText } from "./ui-text";
import {
  patchWorkflow,
  readWorkflow,
  requestPublish,
  type WorkflowDefinition,
} from "./visual-workflow-fixture";

/**
 * The templates gather their Slack messages for five minutes, so no message is sent during a
 * test: what each step has queued for this channel is read from the database.
 */
export const TEMPLATE_SLACK_CHANNEL = "C0E2EREVIEWS";

type TemplateTitle = Parameters<typeof uiText>[0];

/** Starts a workflow from its card on the New automation page, and returns the draft's ID. */
export async function startFromTemplate(
  page: Page,
  project: NativeProjectFixture,
  title: TemplateTitle,
): Promise<string> {
  await openPage(
    page,
    organizationPath(project.organizationSlug, "/automations/create"),
    "page-automations-create",
  );
  await waitForSettledPage(page);
  // The card is one button, named by everything on it.
  await page
    .getByRole("button")
    .filter({ has: page.getByText(uiText(title), { exact: true }) })
    .click();
  await page.waitForURL(/\/visual-workflows\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

/**
 * Makes the choices a template leaves to the person: a channel for every Slack step, and these
 * settings by step ID. Then publishes it. Before that, publishing is refused.
 */
export async function finishTemplate(
  page: Page,
  project: NativeProjectFixture,
  workflowId: string,
  choices: Record<string, Record<string, unknown>> = {},
) {
  expect(await requestPublish(page, project, workflowId)).toMatchObject({
    status: 400,
    body: { error: "invalid_graph" },
  });
  const definition = (await readWorkflow(workflowId)).definition as WorkflowDefinition;
  expect(definition.nodes.map(({ id }) => id)).toEqual(
    expect.arrayContaining(Object.keys(choices)),
  );
  await patchWorkflow(page, project, workflowId, {
    definition: {
      ...definition,
      nodes: definition.nodes.map((node) => ({
        ...node,
        config: {
          ...(node.config as Record<string, unknown>),
          ...(node.type === "action.notify_slack" ? { channelId: TEMPLATE_SLACK_CHANNEL } : {}),
          ...choices[node.id],
        },
      })),
    },
  });
  const published = await requestPublish(page, project, workflowId);
  expect(published.status, JSON.stringify(published.body)).toBe(200);
}

/** The Slack messages a workflow has queued, by run and step. */
export async function readMessages(workflowId: string) {
  const messages = schema.visualWorkflowPendingMessages;
  return db
    .select({
      runId: messages.runId,
      step: messages.nodeId,
      target: messages.target,
      text: messages.message,
    })
    .from(messages)
    .where(eq(messages.workflowId, workflowId))
    .orderBy(asc(messages.createdAt));
}
