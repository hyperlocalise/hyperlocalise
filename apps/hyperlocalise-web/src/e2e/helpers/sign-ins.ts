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
import { randomUUID } from "node:crypto";

import type { Locator, Page } from "playwright";

import { signInsMessages as messages } from "@/packages/workspace/managing-sign-ins/sign-ins.messages";

import { organizationPath } from "../constants";
import { openPage } from "../fixtures/browser";
import { waitForDone } from "./done-mark";
import type { EmulatorIdentity } from "./emulator-identity";
import { signInElsewhere } from "./session-cookie";
import { uiText } from "./ui-text";

const GO_SVC_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

async function callGoSvc(path: string, method: string, body: object, accessToken?: string) {
  const response = await fetch(new URL(path, GO_SVC_URL), {
    method,
    headers: {
      "content-type": "application/json",
      ...(accessToken && { authorization: `Bearer ${accessToken}` }),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`);
  return response;
}

/** Signs a person in as the desktop app does on another computer, which it gives a new name. */
export async function signInDesktopApp(identity: EmulatorIdentity) {
  const { accessToken, refreshToken } = await signInElsewhere(identity);
  const name = `E2E Mac ${randomUUID().slice(0, 8)}`;
  const eraseKey = randomUUID() + randomUUID();
  const device = { name, platform: "darwin", eraseKey };
  await callGoSvc("/v1/me/session-device", "PUT", device, accessToken);
  return {
    name,
    refreshToken,
    /** What the app is told once its sign-in has ended: whether to erase what it has not sent. */
    isToldToErase: async () => {
      const response = await callGoSvc("/v1/ended-sessions/erase-choice", "POST", { eraseKey });
      const { eraseUserId } = (await response.json()) as { eraseUserId: string | null };
      return eraseUserId !== null;
    },
  };
}

/** Opens account settings, where a person sees where they are signed in. */
export async function openSignIns(page: Page, identity: EmulatorIdentity) {
  await openPage(
    page,
    organizationPath(identity.organizationSlug, "/settings/account"),
    "page-settings-account",
  );
  await currentSignIn(page).waitFor({ state: "visible" });
}

/** The rows of the list. */
export function signIns(page: Page): Locator {
  return page.getByRole("list", { name: uiText(messages.title) }).getByRole("listitem");
}

/** The row of the browser that the page is open in. */
export function currentSignIn(page: Page) {
  return signIns(page).filter({ hasText: uiText(messages.current) });
}

/** Signs one device out from its row, and waits until the page says it is done. */
export async function signOutDevice(page: Page, name: string, options?: { eraseUnsent: boolean }) {
  const signOut = uiText(messages.signOutNamed, { name });
  await signIns(page).filter({ hasText: name }).getByRole("button", { name: signOut }).click();
  await confirmSignOut(page, uiText(messages.confirmTitle, { name }), signOut, options);
}

/** Signs out everywhere but in this browser, and waits until the page says it is done. */
export async function signOutEverywhereElse(page: Page, options?: { eraseUnsent: boolean }) {
  const signOut = uiText(messages.signOutOthers);
  await page.getByRole("button", { name: signOut }).click();
  await confirmSignOut(page, uiText(messages.confirmOthersTitle), signOut, options);
}

async function confirmSignOut(
  page: Page,
  title: string,
  confirm: string,
  { eraseUnsent }: { eraseUnsent: boolean } = { eraseUnsent: false },
) {
  const dialog = page.getByRole("alertdialog", { name: title });
  if (eraseUnsent) {
    await dialog.getByRole("checkbox", { name: uiText(messages.eraseUnsent) }).check();
  }
  await dialog.getByRole("button", { name: confirm }).click();
  await waitForDone(page, messages.signedOut);
}
