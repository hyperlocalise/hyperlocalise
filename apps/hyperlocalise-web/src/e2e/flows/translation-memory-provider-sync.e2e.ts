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
import { randomInt } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { refreshingMemoriesMessages as messages } from "@/packages/memories/refreshing-memories/provider-memory.messages";
import { memoryHeaderMessages } from "@/packages/memories/viewing-memories/memory-header.messages";

import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { signInMember } from "../helpers/content-editor-fixture";
import {
  readCrowdinRequests,
  seedCrowdinConnection,
  setCrowdinMode,
} from "../helpers/crowdin-glossary-fixture";
import { callGoSvc, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { seedMemory } from "../helpers/library-fixture";
import { seedRoleMemory } from "../helpers/memory-role-fixture";
import { memoryPath, openMemoryPage, snapshotEntries } from "../helpers/translation-memory-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 60_000;
const PROVIDER = { provider: "Crowdin" };
const PAGE = "page-translation-memory";

/** A workspace connected to its own Crowdin account, which holds one memory. */
async function provisionWorld(role?: "translator") {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Provider sync");
  const id = randomInt(100_000, 900_000);
  const name = `Crowdin live memory ${id}`;
  const native = await seedMemory(project.organizationId, `Native memory ${id}`);
  const member = role ? await signInMember(page, owner, role) : null;
  const connection = await seedCrowdinConnection({
    organizationId: project.organizationId,
    userIds: member ? [project.userId, member.userId] : [project.userId],
    data: {
      projects: [],
      glossaries: [],
      memories: [{ id, name, languageId: "en", languageIds: ["en", "fr"], segments: [] }],
    },
  });
  return {
    page,
    slug: project.organizationSlug,
    organizationId: project.organizationId,
    connection,
    crowdinId: id,
    memoryId: `crowdin:tm:${id}`,
    name,
    native,
  };
}

function refreshButton(page: Page) {
  return page.getByRole("button", { name: uiText(messages.refresh), exact: true });
}

function retryButton(page: Page) {
  return page.getByRole("button", { name: uiText(messages.tryAgain), exact: true });
}

/** The line that says the memory was read. */
function healthyState(page: Page) {
  return page.getByText(uiText(messages.synced), { exact: true });
}

/** The notice that says the memory could not be read, and why. */
function failedNotice(page: Page) {
  return page.getByRole("alert").filter({ hasText: uiText(messages.failedTitle, PROVIDER) });
}

/** No control on the page changes the memory. */
async function expectReadOnly(page: Page) {
  expect(
    await page
      .getByRole("button", { name: uiText(memoryHeaderMessages.addEntry), exact: true })
      .count(),
  ).toBe(0);
}

describe("provider translation memories", () => {
  useE2eBrowser();

  // @journey tm.provider > tm.provider.failed
  it(
    "HL-1630: refreshes a Crowdin memory, warns when Crowdin refuses, and recovers",
    async () => {
      const world = await provisionWorld();
      const { page, slug, memoryId, connection, name } = world;
      const auth = await openMemoryPage(page, slug, world.native.id);
      await openPage(page, memoryPath(slug, memoryId), PAGE);
      const healthy = healthyState(page);
      await healthy.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page.getByRole("heading", { name, exact: true }).waitFor({ state: "visible" });
      await page
        .getByText(uiText(messages.entriesTitle, PROVIDER), { exact: true })
        .waitFor({ state: "visible" });
      await expectReadOnly(page);

      const before = (await readCrowdinRequests(connection.token)).length;
      await refreshButton(page).click();
      await page
        .getByText(uiText(messages.refreshed), { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect((await readCrowdinRequests(connection.token)).length).toBeGreaterThan(before);

      await setCrowdinMode(connection.token, "unauthorized");
      await refreshButton(page).click();
      const failed = failedNotice(page);
      await failed.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await failed.innerText()).toContain(uiText(messages.reasonSignIn, PROVIDER));
      expect(await failed.innerText()).toContain(uiText(messages.outOfDate));
      const reconnect = failed.getByRole("link", {
        name: uiText(messages.reconnect),
        exact: true,
      });
      expect(await reconnect.getAttribute("href")).toContain(`/org/${slug}/integrations`);
      await expectReadOnly(page);

      await setCrowdinMode(connection.token, "normal");
      await retryButton(page).click();
      await healthy.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await failed.count()).toBe(0);
      await expectReadOnly(page);
      // Go-svc has no way to change it either.
      const response = await callGoSvc(
        auth,
        "PATCH",
        goSvcOrgUrl(auth, slug, "translation-memories", memoryId),
        { name: "Renamed" },
      );
      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(response.status).toBeLessThan(500);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.provider.roles
  it(
    "HL-1630: a translator is told whom to ask instead of being offered Reconnect",
    async () => {
      const { page, slug, memoryId, connection } = await provisionWorld("translator");
      await setCrowdinMode(connection.token, "unauthorized");
      await openPage(page, memoryPath(slug, memoryId), PAGE);
      const failed = failedNotice(page);
      await failed.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await failed.innerText()).toContain(uiText(messages.askAdmin, PROVIDER));
      expect(
        await failed.getByRole("link", { name: uiText(messages.reconnect), exact: true }).count(),
      ).toBe(0);
      expect(await retryButton(page).count()).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.provider.stored
  it(
    "HL-1630: a stored copy shows its recorded sync, and offers no refresh",
    async () => {
      const { page, slug, organizationId } = await provisionWorld();
      const stored = await seedRoleMemory(organizationId, {
        name: "Stored Crowdin copy",
        source: "external_tms",
      });
      const reason = "Crowdin refused the export of this memory.";
      await db
        .update(schema.memories)
        .set({
          externalProviderKind: "crowdin",
          syncState: "error",
          lastSyncedAt: new Date(Date.now() - 3 * 86_400_000),
          lastSyncErrorAt: new Date(Date.now() - 2 * 3_600_000),
          lastSyncErrorMessage: reason,
        })
        .where(eq(schema.memories.id, stored.id));
      await openMemoryPage(page, slug, stored.id);
      const failed = failedNotice(page);
      await failed.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await failed.innerText()).toContain(reason);
      expect(await retryButton(page).count()).toBe(0);
      await expectReadOnly(page);

      await db
        .update(schema.memories)
        .set({ syncState: "synced", lastSyncedAt: new Date() })
        .where(eq(schema.memories.id, stored.id));
      await openMemoryPage(page, slug, stored.id);
      await healthyState(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await expectReadOnly(page);
      expect(await snapshotEntries(stored.id)).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );
});
