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
import type { Page } from "playwright";

const UI_TIMEOUT_MS = 30_000;

/**
 * Where the page says that an action failed, with this text. It is a notice beside what failed, or
 * a toast when people have left that screen or there is no place for a notice.
 */
export function failureNotice(page: Page, text: string | RegExp = /\S/) {
  // Next.js has an alert of its own, which names the page that opened.
  const notice = page.locator('[role="alert"]:not(#__next-route-announcer__)');
  const toast = page.locator(
    '[data-sonner-toast][data-type="error"], [data-sonner-toast][data-type="warning"]',
  );
  // A notice leaves out the full stop of its title.
  const hasText =
    typeof text === "string"
      ? text.replace(/\.$/, "")
      : new RegExp(text.source.replace(/\\\.$/, ""), text.flags);
  return notice.or(toast).filter({ hasText, visible: true }).first();
}

/** Waits until the page says that an action failed, with this text or for any reason. */
export async function expectFailure(
  page: Page,
  text?: string | RegExp,
  { timeout = UI_TIMEOUT_MS }: { timeout?: number } = {},
) {
  await failureNotice(page, text).waitFor({ state: "visible", timeout });
}
