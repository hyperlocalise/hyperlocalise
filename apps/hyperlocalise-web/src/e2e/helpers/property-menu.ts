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
import type { Locator } from "playwright";

/** A field in the line of a dialog that says its name before its value: "Source locale: French". */
export function propertyField(dialog: Locator, name: string) {
  return dialog.getByRole("button", { name: `${name}:` });
}

/**
 * Picks one value of a field, which closes its list. `text` is a part of the row, such as "fr-FR".
 * The first row that has it is taken: the explanation of a later one can name it too.
 */
export async function chooseProperty(dialog: Locator, name: string, text: string) {
  await propertyField(dialog, name).click();
  const option = dialog.page().getByRole("option").filter({ hasText: text }).first();
  await option.click();
  await option.waitFor({ state: "hidden" });
}

/** Ticks or unticks rows of a field that holds several values, and closes its list. */
export async function toggleProperties(dialog: Locator, name: string, texts: readonly string[]) {
  const page = dialog.page();
  await propertyField(dialog, name).click();
  for (const text of texts) {
    const option = page.getByRole("option").filter({ hasText: text });
    const before = await option.getAttribute("aria-checked");
    await option.click();
    await expect.poll(() => option.getAttribute("aria-checked")).not.toBe(before);
  }
  await page.keyboard.press("Escape");
  await page.getByRole("option").first().waitFor({ state: "hidden" });
}

/** Makes a field hold exactly these of the rows, by a part of each row such as "fr-FR". */
export async function setProperties(
  dialog: Locator,
  name: string,
  all: readonly string[],
  wanted: readonly string[],
) {
  const page = dialog.page();
  await propertyField(dialog, name).click();
  await page.getByRole("option").first().waitFor();
  for (const text of all) {
    const option = page.getByRole("option").filter({ hasText: text });
    if ((await option.count()) === 0) continue;
    const checked = String(wanted.includes(text));
    if ((await option.getAttribute("aria-checked")) !== checked) await option.click();
    await expect.poll(() => option.getAttribute("aria-checked")).toBe(checked);
  }
  await page.keyboard.press("Escape");
  await page.getByRole("option").first().waitFor({ state: "hidden" });
}
