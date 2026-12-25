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
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import type { AvailabilityKind } from "@/packages/workspace/sharing-availability/availability";
import { availabilityMessages } from "@/packages/workspace/sharing-availability/availability.messages";

import { organizationPath } from "../constants";
import { openDialog, openPage } from "../fixtures/browser";
import { chooseOption } from "./job-template-fixture";
import { uiText } from "./ui-text";

/** Says on the signed-in person's My jobs that they are away, or have time, for the next 3 days. */
export async function sayAvailability(
  page: Page,
  organizationSlug: string,
  person: { userId: string },
  kind: AvailabilityKind,
) {
  await openPage(page, organizationPath(organizationSlug, "/my-jobs"), "page-my-jobs");
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: uiText(availabilityMessages.button) }),
    uiText(availabilityMessages.title),
  );
  // Away is the choice the dialog starts on, and today the first day.
  if (kind === "has_time") {
    await chooseOption(
      page,
      dialog.getByRole("combobox", { name: uiText(availabilityMessages.kind) }),
      uiText(availabilityMessages.hasTime),
    );
  }
  const lastDay = new Date(Date.now() + 3 * 86_400_000);
  const typed = lastDay.toLocaleDateString("en-US", {
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
  });
  const field = dialog.getByRole("textbox", { name: uiText(availabilityMessages.lastDay) });
  await field.fill(typed);
  await field.press("Tab");
  await dialog.getByRole("button", { name: uiText(availabilityMessages.add) }).click();
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
  await page
    .getByRole("button", {
      name: kind === "away" ? /^Availability: Away until / : /^Availability: Has time until /,
    })
    .waitFor({ state: "visible", timeout: 30_000 });
  await vi.waitFor(async () => {
    const periods = await db
      .select({ kind: schema.userAvailabilityPeriods.kind })
      .from(schema.userAvailabilityPeriods)
      .where(eq(schema.userAvailabilityPeriods.userId, person.userId));
    expect(periods).toEqual([{ kind }]);
  });
}
