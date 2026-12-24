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
