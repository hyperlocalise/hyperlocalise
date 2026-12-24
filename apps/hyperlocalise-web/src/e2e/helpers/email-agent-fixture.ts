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
import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { emailIntegrationRowMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/email-integration-row.messages";
import { integrationRowMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integration-row.messages";
import { db, schema } from "@/lib/database/client";

import type { EmulatorIdentity } from "./emulator-identity";
import { emailsTo } from "./emails";
import { openIntegrations } from "./pipes-fixture";
import { uiText } from "./ui-text";

/** The stand-in for Resend of docker/resend-mock-e2e, published on the host. */
const RESEND_URL = process.env.RESEND_BASE_URL ?? "http://localhost:4080";
const UI_TIMEOUT = 30_000;
/** A file is translated in a sandbox before its reply is sent. */
const AGENT_WORK = { timeout: 90_000, interval: 500 };

export type EmailAttachment = {
  filename: string;
  contentType: string;
  content: string | Uint8Array;
};

export type IncomingEmail = {
  from: string;
  to: string;
  subject: string;
  text: string;
  attachments?: EmailAttachment[];
  /** False when no check says that the sender is genuine. */
  authenticated?: boolean;
  /** Signs Resend's webhook with another secret. */
  forged?: boolean;
  /** Resend no longer has the attachments. */
  expired?: boolean;
};

export const jsonAttachment = (filename: string, strings: Record<string, string>) => ({
  filename,
  contentType: "application/json",
  content: JSON.stringify(strings),
});

/** Email's row on the Integrations page. */
function emailRow(page: Page) {
  return page
    .getByTestId("integration-row")
    .filter({ has: page.getByText(uiText(emailIntegrationRowMessages.name), { exact: true }) });
}

const agentSwitch = (page: Page) =>
  emailRow(page).getByRole("switch", {
    name: uiText(emailIntegrationRowMessages.enableEmailAgentAriaLabel),
  });

/** Turns the email agent on, and returns the address the page shows for it. */
export async function turnOnEmailAgent(page: Page, identity: EmulatorIdentity) {
  await openIntegrations(page, identity);
  const row = emailRow(page);
  await row
    .getByRole("button", { name: uiText(integrationRowMessages.connect) })
    .click({ timeout: UI_TIMEOUT });
  const address = row.getByRole("textbox", {
    name: uiText(emailIntegrationRowMessages.intakeAddressAriaLabel),
  });
  await address.waitFor({ timeout: UI_TIMEOUT });
  await vi.waitFor(async () => expect(await address.inputValue()).toContain("@"), {
    timeout: UI_TIMEOUT,
  });
  return address.inputValue();
}

/** Turns the email agent off on the page `turnOnEmailAgent` left open. */
export async function turnOffEmailAgent(page: Page) {
  const saved = page.waitForResponse(
    (response) =>
      response.url().includes("/agent-email") && response.request().method() === "PATCH",
    { timeout: UI_TIMEOUT },
  );
  await agentSwitch(page).click({ timeout: UI_TIMEOUT });
  expect((await saved).status()).toBe(200);
}

async function control(path: string, body: unknown) {
  const response = await fetch(new URL(`/_e2e/received-emails${path}`, RESEND_URL), {
    method: "POST",
    body: JSON.stringify(body),
  });
  expect(response.ok, path).toBe(true);
  return (await response.json()) as { id: string; status: number };
}

/** Sends an email to the app. `status` is what the app answered Resend's webhook. */
export function sendEmail({ to, attachments = [], ...email }: IncomingEmail) {
  return control("", {
    ...email,
    to: [to],
    attachments: attachments.map(({ content, ...attachment }) => ({
      ...attachment,
      content: Buffer.from(content).toString("base64"),
    })),
  });
}

/** Resend tells the app about an email again, as it does when it got no answer the first time. */
export const deliverAgain = (id: string) => control(`/${id}/deliveries`, {});

/** The agent's answers to an email with this subject, oldest first. */
export async function repliesTo(address: string, subject: string) {
  const emails = await emailsTo(address);
  return emails.filter((email) => email.subject === `Re: ${subject}`);
}

/** Waits until the agent has answered this many times, and returns the answers. */
export async function waitForReplies(address: string, subject: string, count: number) {
  return vi.waitFor(async () => {
    const replies = await repliesTo(address, subject);
    expect(
      replies.length,
      replies.map(({ text }) => text.split("\n")[0]).join(" | "),
    ).toBeGreaterThanOrEqual(count);
    return replies;
  }, AGENT_WORK);
}

/** The requests of a workspace's email agent. */
export function readEmailJobs(organizationId: string) {
  return db
    .select({ status: schema.jobs.status, input: schema.jobs.inputPayload })
    .from(schema.jobs)
    .where(
      and(eq(schema.jobs.organizationId, organizationId), eq(schema.jobs.kind, "translation")),
    );
}

/** Waits until the workspace's requests have these states, by file name, and returns them. */
export async function waitForEmailJobs(organizationId: string, states: Record<string, string>) {
  return vi.waitFor(async () => {
    const jobs = await readEmailJobs(organizationId);
    const byFile = jobs.map(({ status, input }) => {
      const { attachment } = input as { attachment: { filename: string } };
      return [attachment.filename, status];
    });
    expect(Object.fromEntries(byFile)).toEqual(states);
    return jobs;
  }, AGENT_WORK);
}
