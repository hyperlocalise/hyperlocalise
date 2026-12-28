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
/** The question a page asks before it is left with unsaved changes. */
import type { Locator, Page } from "playwright";
import { expect } from "vite-plus/test";

import { unsavedChangesLeaveGuardMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/unsaved-changes-leave-guard.messages";

import { uiText } from "./ui-text";

const UI = { timeout: 30_000 };

/**
 * Leaves the open page, which has unsaved changes, first by a link and then by the browser's back
 * button, and stays both times. Then it leaves by the link for good. `expectChanges` checks that
 * the changes are still on the page.
 */
export async function expectAsksBeforeLeaving(
  page: Page,
  link: Locator,
  expectChanges: () => Promise<void>,
) {
  const question = page.getByRole("alertdialog", { name: uiText(messages.title) });
  const answer = async (message: typeof messages.leave) => {
    await question.waitFor({ state: "visible", ...UI });
    await question.getByRole("button", { name: uiText(message), exact: true }).click();
    await question.waitFor({ state: "hidden", ...UI });
  };
  const { pathname } = new URL(page.url());
  const isHere = (url: URL) => url.pathname === pathname;

  for (const leave of [() => link.click(), () => page.goBack()]) {
    await leave();
    await answer(messages.keepEditing);
    expect(isHere(new URL(page.url()))).toBe(true);
    await expectChanges();
  }

  await link.click();
  await answer(messages.leave);
  await page.waitForURL((url) => !isHere(url), UI);
}
