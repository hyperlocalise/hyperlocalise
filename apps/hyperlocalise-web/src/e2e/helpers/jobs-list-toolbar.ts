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
/** The search box and filters above a list of jobs, on Jobs and on My jobs, and what they write to the URL. */
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { jobsListToolbarMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-list-toolbar.messages";
import { getJobsStatusFilterMessage } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-page-view.messages";

import type { JobsListStatus } from "./jobs-list-fixture";
import { uiText } from "./ui-text";

/** Time for a filter change to reach the URL: the search waits 250 ms before it is written. */
const URL_UPDATE = { timeout: 10_000, interval: 100 };

export function searchBox(page: Page) {
  return page.getByRole("searchbox", { name: uiText(jobsListToolbarMessages.searchLabel) });
}

/** The toolbar's Filter button, with or without its count of active filters. */
function filterButton(page: Page) {
  return page.getByRole("button", {
    name: new RegExp(`^${uiText(jobsListToolbarMessages.filterButton)}`),
  });
}

export async function openFilters(page: Page) {
  await filterButton(page).click();
  const popover = page
    .getByRole("dialog")
    .filter({ hasText: uiText(jobsListToolbarMessages.filterPopoverTitle) });
  await popover.waitFor({ state: "visible" });
  return popover;
}

export async function chooseStatus(page: Page, status: JobsListStatus | "all") {
  const popover = await openFilters(page);
  await popover.getByRole("combobox").click();
  await page
    .getByRole("option", { name: uiText(getJobsStatusFilterMessage(status)), exact: true })
    .click();
  await page.keyboard.press("Escape");
  await popover.waitFor({ state: "hidden" });
}

function listQuery(page: Page) {
  const params = new URL(page.url()).searchParams;
  const query: Record<string, string> = {};
  for (const key of ["search", "status", "available", "source", "list"]) {
    const value = params.get(key);
    if (value !== null) query[key] = value;
  }
  return query;
}

/**
 * Waits until the list's URL has these query values, and none of the other list keys. The list
 * writes them with a client-side replace, which loads no page, so `waitForURL` would wait forever.
 */
export async function waitForListQuery(page: Page, expected: Record<string, string>) {
  await vi.waitFor(() => expect(listQuery(page)).toEqual(expected), URL_UPDATE);
}
