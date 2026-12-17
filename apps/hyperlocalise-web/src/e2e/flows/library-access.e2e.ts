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
import { beforeAll, describe, expect, it } from "vite-plus/test";

import { glossaryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";
import { translationMemoryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/translation-memory-detail-page-content.messages";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsIdentity,
  openPage,
  provisionWorkspaceIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  attachMemory,
  createTeam,
  localIds,
  moveToTeam,
  seedGlossary,
  seedMemory,
  seedMemoryEntries,
  setProjectTeam,
} from "../helpers/library-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const GLOSSARY_TERM = "tableau de bord confidentiel";
const MEMORY_TARGET = "Rapport trimestriel confidentiel";

type Library = {
  owner: EmulatorIdentity;
  glossary: { id: string; name: string };
  memory: { id: string; name: string };
};

/**
 * A workspace with two teams. Its team glossary belongs to the first team, and its memory is
 * attached to a project of the first team.
 */
async function provisionTeamLibrary(page: Page) {
  const owner = await provisionWorkspaceIdentity();
  await loginAsIdentity(page, owner);
  const { organizationId } = await localIds(owner);
  const ownTeamId = await createTeam(organizationId, "Marketing E2E");
  const otherTeamId = await createTeam(organizationId, "Support E2E");

  const glossary = await seedGlossary(organizationId, {
    name: `Team glossary ${Date.now()}`,
    teamId: ownTeamId,
    concepts: { dashboard: { "en-US": "dashboard", "fr-FR": GLOSSARY_TERM } },
  });
  const project = await provisionNativeProjectFixture(owner, "Team library E2E");
  await setProjectTeam(project.projectId, ownTeamId);
  const memory = await seedMemory(organizationId, `Team memory ${Date.now()}`);
  await seedMemoryEntries(memory.id, { "Quarterly report": MEMORY_TARGET });
  await attachMemory(project, memory.id);

  return { owner, glossary, memory, ownTeamId, otherTeamId };
}

/** Signs in as a new translator of the workspace who is only in this team. */
async function signInAsTeamTranslator(page: Page, owner: EmulatorIdentity, teamId: string) {
  await page.context().clearCookies();
  const member = await provisionWorkspaceMember(owner, "translator");
  await loginAsIdentity(page, member);
  // After the first sign-in, so their row exists. It also undoes any default team they got.
  await moveToTeam((await localIds(member)).userId, teamId);
  return member;
}

function glossaryPath(slug: string, glossaryId: string) {
  return organizationPath(slug, `/glossaries/${glossaryId}`);
}

function memoryPath(slug: string, memoryId: string) {
  return organizationPath(slug, `/translation-memories/${memoryId}`);
}

/** Opens a link and waits for the page's "not found" message. */
async function expectNotFound(page: Page, path: string, notFound: string) {
  await page.goto(e2eUrl(path), { waitUntil: "domcontentloaded", timeout: 60_000 });
  // The page retries a failed request a few times before it gives up.
  await page.getByText(notFound, { exact: true }).waitFor({ state: "visible", timeout: 60_000 });
}

/** Fails when the page shows any of the library's names or content. */
async function expectNothingShown(page: Page, library: Library) {
  await waitForSettledPage(page);
  const body = await page.locator("body").innerText();
  for (const hidden of [library.glossary.name, GLOSSARY_TERM, library.memory.name, MEMORY_TARGET]) {
    expect(body).not.toContain(hidden);
  }
}

describe("glossary and translation memory access", () => {
  useE2eBrowser();

  let library: Awaited<ReturnType<typeof provisionTeamLibrary>>;

  beforeAll(async () => {
    library = await provisionTeamLibrary(getE2ePage());
  }, TEST_TIMEOUT_MS);

  it(
    "opens the team's glossary and memory for a translator of that team",
    async () => {
      const page = getE2ePage();
      const member = await signInAsTeamTranslator(page, library.owner, library.ownTeamId);
      const slug = member.organizationSlug;

      await openPage(page, glossaryPath(slug, library.glossary.id), "page-glossary");
      await page
        .getByRole("heading", { name: library.glossary.name })
        .waitFor({ state: "visible", timeout: 30_000 });

      await openPage(page, memoryPath(slug, library.memory.id), "page-translation-memory");
      await page
        .getByRole("heading", { name: library.memory.name })
        .waitFor({ state: "visible", timeout: 30_000 });
      await page.getByText(MEMORY_TARGET).first().waitFor({ state: "visible", timeout: 30_000 });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "hides the glossary and memory of another team, in lists and by direct link",
    async () => {
      const page = getE2ePage();
      const member = await signInAsTeamTranslator(page, library.owner, library.otherTeamId);
      const slug = member.organizationSlug;

      await openPage(page, organizationPath(slug, "/glossaries"), "page-glossaries");
      await expectNothingShown(page, library);
      await openPage(
        page,
        organizationPath(slug, "/translation-memories"),
        "page-translation-memories",
      );
      await expectNothingShown(page, library);

      await expectNotFound(
        page,
        glossaryPath(slug, library.glossary.id),
        uiText(glossaryDetailPageContentMessages.notFound),
      );
      await expectNothingShown(page, library);
      await expectNotFound(
        page,
        memoryPath(slug, library.memory.id),
        uiText(translationMemoryDetailPageContentMessages.notFound),
      );
      await expectNothingShown(page, library);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "hides them from an admin of another workspace, by link in either workspace",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const outsider = await provisionWorkspaceIdentity();
      await loginAsIdentity(page, outsider);
      const ownSlug = outsider.organizationSlug;

      // An admin sees every glossary and memory of their own workspace, but none of another's.
      await expectNotFound(
        page,
        glossaryPath(ownSlug, library.glossary.id),
        uiText(glossaryDetailPageContentMessages.notFound),
      );
      await expectNothingShown(page, library);
      await expectNotFound(
        page,
        memoryPath(ownSlug, library.memory.id),
        uiText(translationMemoryDetailPageContentMessages.notFound),
      );
      await expectNothingShown(page, library);

      // A link into the other workspace sends them back to their own.
      for (const path of [
        glossaryPath(library.owner.organizationSlug, library.glossary.id),
        memoryPath(library.owner.organizationSlug, library.memory.id),
      ]) {
        await page.goto(e2eUrl(path), { waitUntil: "domcontentloaded", timeout: 60_000 });
        await page.waitForURL((url) => url.pathname.endsWith(`/org/${ownSlug}/dashboard`), {
          timeout: 30_000,
        });
        await expectNothingShown(page, library);
      }
    },
    TEST_TIMEOUT_MS,
  );
});
