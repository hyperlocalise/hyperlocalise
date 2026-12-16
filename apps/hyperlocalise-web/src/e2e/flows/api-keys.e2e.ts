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
import { describe, expect, it } from "vite-plus/test";

import { apiKeysPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/api-keys-page-content.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { createApiKey, revokeApiKey } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const API_KEY_PREFIX = "hl_";

describe("API keys", () => {
  useE2eBrowser();

  it("shows a new key once, lists it, then revokes it", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const { keyName, secret } = await createApiKey(page, identity);
    expect(secret.startsWith(API_KEY_PREFIX)).toBe(true);

    const row = page.getByRole("row").filter({ hasText: keyName });
    await row.waitFor({ state: "visible", timeout: 30_000 });
    expect(await page.locator("body").innerText()).not.toContain(secret);

    await page.reload({ waitUntil: "domcontentloaded" });
    await row.waitFor({ state: "visible", timeout: 30_000 });

    await revokeApiKey(page, keyName);

    await page.reload({ waitUntil: "domcontentloaded" });
    await page
      .getByRole("button", { name: uiText(apiKeysPageContentMessages.createButton) })
      .waitFor({ state: "visible", timeout: 30_000 });
    expect(await row.count()).toBe(0);
  }, 180_000);
});
