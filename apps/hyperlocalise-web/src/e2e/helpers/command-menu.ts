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
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect, vi } from "vite-plus/test";

import { commandMenuMessages } from "@/components/ui/command-menu/command-menu.messages";

import { E2E_BASE_URL, E2E_DEFAULT_LOCALE } from "../constants";
import { waitForSettledPage } from "../fixtures/browser";
import { uiText } from "./ui-text";

export const COMMAND_MENU_KEYS = "ControlOrMeta+k";

/** Searches wait for the network, and the first one also for a page to compile its routes. */
const RESULTS = { timeout: 30_000, interval: 250 };

export function commandMenu(page: Page) {
  return page.getByRole("dialog", { name: uiText(commandMenuMessages.title), exact: true });
}

export function commandMenuInput(menu: Locator) {
  return menu.getByRole("combobox");
}

/** Opens the menu with its shortcut. The page must have loaded: the keys do nothing before that. */
export async function openCommandMenu(page: Page) {
  await waitForSettledPage(page);
  await page.keyboard.press(COMMAND_MENU_KEYS);
  const menu = commandMenu(page);
  await menu.waitFor();
  return menu;
}

export async function closeCommandMenu(page: Page) {
  await page.keyboard.press(COMMAND_MENU_KEYS);
  await commandMenu(page).waitFor({ state: "hidden" });
}

export function menuOption(menu: Locator, label: MessageDescriptor) {
  return menu.getByRole("option", { name: uiText(label), exact: true });
}

/** Where the menu's rows lead, in order, as app paths without the language. */
export async function menuLinks(menu: Locator) {
  const links = await menu
    .getByRole("option")
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("href")));
  return links
    .filter((href) => href !== null)
    .map((href) => {
      const url = new URL(href, E2E_BASE_URL);
      return `${url.pathname.replace(`/${E2E_DEFAULT_LOCALE}/`, "/")}${url.search}`;
    });
}

/**
 * Types over what is in the search field, and waits until the menu lists exactly these links, in
 * any order, and every search has ended.
 */
export async function expectFound(page: Page, menu: Locator, query: string, links: string[]) {
  await commandMenuInput(menu).fill(query);
  // A search starts after a pause in typing, so an empty list right now says nothing.
  await waitForSettledPage(page);
  await vi.waitFor(async () => {
    expect((await menuLinks(menu)).toSorted(), `Results for "${query}"`).toEqual(links.toSorted());
    expect(await menu.getByText(uiText(commandMenuMessages.searchError)).count()).toBe(0);
  }, RESULTS);
}

export async function expectNothingFound(page: Page, menu: Locator, query: string) {
  await expectFound(page, menu, query, []);
  await menu
    .getByText(uiText(commandMenuMessages.empty, { query }), { exact: true })
    .first()
    .waitFor();
}
