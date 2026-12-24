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
import { expect } from "vite-plus/test";

import type { EmailProviderSlug } from "@/lib/email/constants";

import { getEmulatorBaseUrl } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";

/** The Resend emulator of docker/resend-mock-e2e, published on the host. */
const RESEND_URL = process.env.RESEND_BASE_URL ?? "http://localhost:4080";

export type SentEmail = {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
  reply_to: string[] | string | null;
  headers: Record<string, string> | null;
  /** Their contents are base64. */
  attachments: { filename: string; content: string }[];
};

/** Every email the app sent to this address, oldest first. */
export async function emailsTo(address: string): Promise<SentEmail[]> {
  const response = await fetch(new URL("/emails", RESEND_URL));
  expect(response.status).toBe(200);
  const { data } = (await response.json()) as { data: SentEmail[] };
  return data.filter(({ to }) => to.includes(address));
}

/**
 * Connects this person's own email provider with an API key. In the app that is WorkOS's Pipes widget,
 * which does not work here, so this makes the widget's call.
 */
export async function connectEmailProvider(
  { workosUserId, workosOrganizationId }: EmulatorIdentity,
  provider: EmailProviderSlug,
) {
  const url = new URL(`/data-integrations/${provider}/api-key`, getEmulatorBaseUrl());
  const response = await fetch(url, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${process.env.WORKOS_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      user_id: workosUserId,
      organization_id: workosOrganizationId,
      secret: "re_e2e_customer_key",
    }),
  });
  expect(response.status, await response.text()).toBeLessThan(300);
}

/** The notification emails sent to this address, with the notifications each links to, sorted. */
export async function notificationEmailsTo(address: string) {
  const emails = await emailsTo(address);
  return emails.flatMap((email) => {
    const ids = [...email.html.matchAll(/\/inbox\/notifications\/([0-9a-f-]{36})/g)].map(
      ([, id]) => id!,
    );
    const notificationIds = [...new Set(ids)].toSorted();
    return notificationIds.length > 0 ? [{ ...email, notificationIds }] : [];
  });
}
