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

import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import { hyperlabKeysMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/hyperlab/_components/hyperlab-keys.messages";

import { organizationPath } from "../constants";
import { openDialog, openPage, waitForSettledPage } from "../fixtures/browser";
import { publicApiRequest } from "./public-api";
import { uiText } from "./ui-text";

const EVALUATE_PATH = "/ofrep/v1/evaluate/flags";

/** What a website knows about a visitor: a stable ID, and what audience rules read. */
export type Visitor = { targetingKey?: string } & Record<string, unknown>;

export type FlagAnswer = {
  key: string;
  reason: string;
  value?: unknown;
  /** The version the visitor is in. Missing when no running experiment includes them. */
  variant?: string;
  metadata?: { ota?: { hash: string; branch: string; format: string; baseUrl?: string } };
};

/** What a flag answers for a visitor no running experiment includes. */
export function flagOff(key: string): FlagAnswer {
  return { key, reason: "STATIC", value: false };
}

/** Opens Settings, API keys, Hyperlab, as the signed-in person. */
export async function openHyperlabKeys(page: Page, organizationSlug: string) {
  await openPage(
    page,
    organizationPath(organizationSlug, "/settings/api-keys?view=hyperlab"),
    "page-api-keys",
  );
  await page.getByTestId("hyperlab-keys").waitFor();
  await waitForSettledPage(page);
}

/** Creates a Hyperlab key on the settings page, as the signed-in person, and returns it. */
export async function createHyperlabKey(page: Page, organizationSlug: string) {
  const name = `Website ${randomUUID().slice(0, 8)}`;
  await openHyperlabKeys(page, organizationSlug);
  const dialog = await openDialog(
    page,
    // An empty list repeats the button.
    page.getByRole("button", { name: uiText(hyperlabKeysMessages.create), exact: true }).first(),
    uiText(hyperlabKeysMessages.create),
  );
  await dialog
    .getByRole("textbox", { name: uiText(hyperlabKeysMessages.nameLabel), exact: true })
    .fill(name);
  await dialog
    .getByRole("button", { name: uiText(hyperlabKeysMessages.createSubmit), exact: true })
    .click();

  const reveal = page.getByRole("dialog", { name: uiText(hyperlabKeysMessages.revealTitle) });
  const secret = await reveal
    .getByRole("textbox", { name: uiText(hyperlabKeysMessages.secretLabel), exact: true })
    .inputValue({ timeout: 30_000 });
  await reveal
    .getByRole("button", { name: uiText(hyperlabKeysMessages.done), exact: true })
    .click();
  // The key was read, not copied, so the page asks first.
  const confirm = page.getByRole("alertdialog", {
    name: uiText(hyperlabKeysMessages.dismissTitle),
  });
  await confirm
    .getByRole("button", { name: uiText(hyperlabKeysMessages.dismissConfirm), exact: true })
    .click();
  await reveal.waitFor({ state: "hidden" });
  return { name, secret };
}

/** Turns off the Hyperlab key with this name, on the settings page, which must be open. */
export async function revokeHyperlabKey(page: Page, name: string) {
  await page
    .getByRole("button", { name: uiText(hyperlabKeysMessages.revokeLabel, { name }), exact: true })
    .click();
  const confirm = page.getByRole("alertdialog", {
    name: uiText(hyperlabKeysMessages.revokeTitle, { name }),
  });
  await confirm
    .getByRole("button", { name: uiText(hyperlabKeysMessages.revokeConfirm), exact: true })
    .click();
  // The dialog closes once the key is off.
  await confirm.waitFor({ state: "hidden", timeout: 30_000 });
}

/**
 * Asks for every flag as a website would, or for one when `flagKey` is set. Without a key when
 * `apiKey` is null.
 */
export async function requestEvaluation(apiKey: string | null, visitor: Visitor, flagKey?: string) {
  return publicApiRequest(apiKey, flagKey ? `${EVALUATE_PATH}/${flagKey}` : EVALUATE_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ context: visitor }),
  });
}

/** One flag for one visitor. Always worked out again. */
export async function evaluateFlag(apiKey: string, flagKey: string, visitor: Visitor) {
  const response = await requestEvaluation(apiKey, visitor, flagKey);
  const text = await response.text();
  expect(response.status, text).toBe(200);
  return JSON.parse(text) as FlagAnswer;
}

/**
 * Every flag for one visitor, by key. public-api keeps the answer for the same visitor and details
 * for a minute (HL-1696), so ask for a new visitor to see a change at once.
 */
export async function evaluateAllFlags(apiKey: string, visitor: Visitor) {
  const response = await requestEvaluation(apiKey, visitor);
  const text = await response.text();
  expect(response.status, text).toBe(200);
  const { flags } = JSON.parse(text) as { flags: FlagAnswer[] };
  return new Map(flags.map((flag) => [flag.key, flag]));
}
