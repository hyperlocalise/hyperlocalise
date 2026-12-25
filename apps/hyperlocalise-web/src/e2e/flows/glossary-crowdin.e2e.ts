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
// HL-1399: live Crowdin glossaries, who can see and change them, and what happens when Crowdin is
// empty, down and back. Crowdin is docker/crowdin-mock-e2e, reached at its real boundary: the web
// app lists glossaries from it and go-svc reads a glossary, its concepts and terms from it.
//
// Crowdin glossaries are read-only in the app since go-svc took over their reads: every write is
// refused with external_tms_glossary_immutable, for managers too. So where the ticket asks for a
// saved term edit, these flows check that nobody can change one and that Crowdin receives no write.
import type { BrowserContext, Page } from "playwright";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { providerLabel } from "@/packages/glossaries/browsing-glossaries/glossary-list";
import { tmsLiveProjectPickerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/tms-live-project-picker.messages";
import { groupedTableMessages } from "@/components/ui/grouped-table.messages";
import { glossaryDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";
import { glossaryConceptEditorMessages } from "@/packages/glossaries/editing-concepts/glossary-concept-editor.messages";
import { glossaryConceptListMessages } from "@/packages/glossaries/browsing-concepts/glossary-concept-list.messages";
import { glossaryHeaderMessages } from "@/packages/glossaries/editing-glossaries/glossary-header.messages";
import { glossariesPageViewMessages } from "@/packages/glossaries/browsing-glossaries/glossaries-page-view.messages";
import { glossariesTableMessages } from "@/packages/glossaries/browsing-glossaries/listing-glossaries/glossaries-table.messages";
import { workspaceListHeaderMessages } from "@/components/workspace-list-header.messages";
import { loadErrorMessages } from "@/components/ui/load-error.messages";

import { organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsIdentity,
  openPage,
  provisionWorkspaceIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  buildCrowdinAccount,
  countGlossaryRuns,
  countLocalCopies,
  liveGlossaryId,
  readCrowdinRequests,
  seedCrowdinConnection,
  setCrowdinMode,
  type CrowdinAccount,
  type CrowdinMockRequest,
} from "../helpers/crowdin-glossary-fixture";
import {
  callGoSvc,
  captureGoSvcAuth,
  goSvcOrgUrl,
  signInSeparately,
  type GoSvcAuth,
} from "../helpers/glossary-access-fixture";
import { localIds, readGlossary, seedGlossary } from "../helpers/library-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
/** A failed Crowdin read shows after the page's own retries, about seven seconds. */
const UI_TIMEOUT_MS = 45_000;
const CROWDIN = providerLabel("crowdin");

type Session = { context: BrowserContext; page: Page };

type Workspace = Awaited<ReturnType<typeof provisionCrowdinWorkspace>>;

const openSessions: Session[] = [];

/**
 * A workspace connected to its own Crowdin account in the mock, with a native glossary next to
 * the Crowdin ones. A localization manager and a view-only member each sign in in a browser
 * context of their own. Every test makes its own, so a mode or a request log is never shared.
 */
async function provisionCrowdinWorkspace() {
  const owner = await provisionWorkspaceIdentity();
  await loginAsIdentity(getE2ePage(), owner);
  const { organizationId, userId: ownerId } = await localIds(owner);
  const managerIdentity = await provisionWorkspaceMember(owner, "localization_manager");
  const readerIdentity = await provisionWorkspaceMember(owner, "member");
  const manager = await signInSeparately(managerIdentity);
  const reader = await signInSeparately(readerIdentity);
  openSessions.push(manager, reader);

  const account = buildCrowdinAccount();
  const nativeName = `Native brand terms ${account.suffix}`;
  const nativeSource = `Brightlune ${account.suffix}`;
  const native = await seedGlossary(organizationId, {
    name: nativeName,
    concepts: { [nativeSource]: { "en-US": nativeSource, "fr-FR": `${nativeSource} FR` } },
  });
  const connection = await seedCrowdinConnection({
    organizationId,
    userIds: [
      ownerId,
      (await localIds(managerIdentity)).userId,
      (await localIds(readerIdentity)).userId,
    ],
    data: account.data,
  });

  return {
    organizationId,
    organizationSlug: owner.organizationSlug,
    manager: manager.page,
    reader: reader.page,
    account,
    token: connection.token,
    credentialId: connection.credentialId,
    native: { id: native.id, name: nativeName, source: nativeSource },
  };
}

function glossariesPath(workspace: Workspace) {
  return organizationPath(workspace.organizationSlug, "/glossaries");
}

function glossaryPath(workspace: Workspace, glossaryId: string) {
  return organizationPath(workspace.organizationSlug, `/glossaries/${glossaryId}`);
}

async function openGlossaries(page: Page, workspace: Workspace) {
  await openPage(page, glossariesPath(workspace), "page-glossaries");
  await dismissUpdateAnnouncer(page, 1_000);
}

/** The library's link to a glossary, by its name. */
function libraryLink(page: Page, name: string) {
  return page.getByTestId("page-glossaries").getByRole("link", { name, exact: true });
}

/** The library row of a glossary, by its name. */
function libraryRow(page: Page, name: string) {
  return page
    .getByTestId("page-glossaries")
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name, exact: true }) });
}

/** Fails unless the library shows exactly one link to this glossary. */
async function expectListedOnce(page: Page, name: string) {
  const link = libraryLink(page, name);
  await link.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await waitForSettledPage(page);
  expect(await link.count()).toBe(1);
  return link;
}

/** Fails if the library, once its queries settle, shows this glossary. */
async function expectNotListed(page: Page, name: string) {
  await waitForSettledPage(page);
  await vi.waitFor(async () => expect(await libraryLink(page, name).count()).toBe(0), {
    timeout: UI_TIMEOUT_MS,
  });
}

function groupLoadError(page: Page) {
  return page.getByText(uiText(groupedTableMessages.loadFailed), { exact: true });
}

/**
 * Types in the library search. The button renders before the page hydrates, so it clicks until
 * the box opens. The search reaches Crowdin as its `filter`.
 */
async function searchLibrary(page: Page, query: string) {
  const box = page.getByRole("searchbox", {
    name: uiText(workspaceListHeaderMessages.search),
    exact: true,
  });
  const open = page.getByTestId("page-glossaries").getByRole("button", {
    name: uiText(workspaceListHeaderMessages.search),
    exact: true,
  });
  for (let attempt = 0; attempt < 3 && !(await box.isVisible()); attempt += 1) {
    await dismissUpdateAnnouncer(page, 0);
    await open.click();
    await box.waitFor({ state: "visible", timeout: 5_000 }).catch(() => {});
  }
  await box.fill(query);
}

/** Picks a Crowdin project, or all of them, in the library's TMS project filter. */
async function pickCrowdinProject(page: Page, projectName: string) {
  await page
    .getByRole("combobox", { name: uiText(tmsLiveProjectPickerMessages.fieldLabel), exact: true })
    .click();
  await page.getByRole("option", { name: projectName, exact: true }).click();
}

/** Opens a live Crowdin glossary's page and waits for its name. */
async function openCrowdinGlossary(page: Page, workspace: Workspace) {
  const { glossary } = workspace.account;
  await openPage(page, glossaryPath(workspace, liveGlossaryId(glossary)), "page-provider-glossary");
  await page
    .getByRole("heading", { name: glossary.name })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Fails unless the glossary page lists exactly these concepts, by source term. */
async function expectConcepts(page: Page, sources: readonly string[]) {
  const table = page.getByTestId("page-provider-glossary").getByRole("table");
  for (const source of sources) {
    await table.getByRole("link", { name: source, exact: true }).waitFor({
      state: "visible",
      timeout: UI_TIMEOUT_MS,
    });
  }
  expect(await table.getByRole("link").count()).toBe(sources.length);
}

/**
 * Fails if the page offers any way to change, import into or delete the glossary. The concept page
 * shows its controls greyed out to people who cannot edit, so only enabled ones count.
 */
async function expectNoGlossaryControls(page: Page) {
  await waitForSettledPage(page);
  for (const name of [glossaryHeaderMessages.editName, glossaryHeaderMessages.moreActions]) {
    expect(
      await page.getByRole("textbox", { name: uiText(name), exact: true, disabled: false }).count(),
    ).toBe(0);
    expect(
      await page.getByRole("button", { name: uiText(name), exact: true, disabled: false }).count(),
    ).toBe(0);
  }
  for (const name of [
    glossaryHeaderMessages.addTermAction,
    glossaryConceptListMessages.importGlossary,
    glossaryHeaderMessages.exportGlossary,
    glossaryHeaderMessages.deleteGlossary,
    glossaryConceptEditorMessages.saveChanges,
  ]) {
    expect(
      await page.getByRole("button", { name: uiText(name), exact: true, disabled: false }).count(),
    ).toBe(0);
    expect(
      await page
        .getByRole("menuitem", { name: uiText(name), exact: true, disabled: false })
        .count(),
    ).toBe(0);
  }
}

/** Opens a Crowdin concept from the glossary page and checks its terms and that it is read-only. */
async function openCrowdinConcept(page: Page, concept: CrowdinAccount["concepts"][number]) {
  await page
    .getByTestId("page-provider-glossary")
    .getByRole("link", { name: concept.source, exact: true })
    .click();
  const conceptPage = page.getByTestId("page-glossary-concept");
  await conceptPage
    .getByRole("heading", { name: concept.source })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  for (const term of [concept.german, concept.french]) {
    await expect
      .poll(async () => conceptPage.getByText(term, { exact: true }).count(), {
        timeout: UI_TIMEOUT_MS,
      })
      .toBeGreaterThan(0);
  }
  await expectNoGlossaryControls(page);
}

/** Every request Crowdin received was a read. */
function expectOnlyReads(requests: readonly CrowdinMockRequest[]) {
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.filter((request) => request.method !== "GET")).toEqual([]);
}

/** The paths of Crowdin requests about one glossary: `/glossaries/{id}` and below. */
function glossaryPaths(requests: readonly CrowdinMockRequest[], glossaryId: number) {
  return requests
    .map((request) => request.path)
    .filter(
      (path) =>
        path === `/glossaries/${glossaryId}` || path.startsWith(`/glossaries/${glossaryId}/`),
    );
}

/** The person's go-svc token, taken from the request their glossary page makes. */
async function goSvcAuthFor(page: Page, workspace: Workspace): Promise<GoSvcAuth> {
  // The client percent-encodes the id in the path.
  return captureGoSvcAuth(page, /\/glossaries\/crowdin(:|%3A)glossary(:|%3A)\d+$/i, () =>
    openCrowdinGlossary(page, workspace),
  );
}

/** Every write the glossary routes take, aimed at the live Crowdin glossary. */
async function tryCrowdinGlossaryWrites(auth: GoSvcAuth, workspace: Workspace) {
  const id = liveGlossaryId(workspace.account.glossary);
  const url = (...segments: string[]) =>
    goSvcOrgUrl(auth, workspace.organizationSlug, "glossaries", id, ...segments);
  return Promise.all([
    callGoSvc(auth, "PATCH", url(), { name: "Renamed from Hyperlocalise" }),
    callGoSvc(auth, "DELETE", url()),
    callGoSvc(auth, "POST", url("concepts"), {
      primaryTerm: "Injected",
      terms: [{ locale: "en-US", term: "Injected" }],
    }),
    callGoSvc(auth, "PATCH", url("concepts", "1"), { definition: "Changed from Hyperlocalise" }),
    callGoSvc(auth, "DELETE", url("concepts", "1")),
  ]);
}

describe("Crowdin glossary access and outage recovery (HL-1399)", () => {
  useE2eBrowser();

  afterEach(async () => {
    for (const session of openSessions.splice(0)) {
      await session.context.close().catch(() => {});
    }
  });

  // @journey term.crowdin
  it(
    "a manager finds the Crowdin glossary by name and project, reads its terms, and the native glossary stays manageable",
    async () => {
      const workspace = await provisionCrowdinWorkspace();
      const page = workspace.manager;
      const { glossary, otherGlossary, storefront, support, concepts } = workspace.account;

      await openGlossaries(page, workspace);
      // Both Crowdin glossaries and the native one, each once.
      await expectListedOnce(page, workspace.native.name);
      await expectListedOnce(page, otherGlossary.name);
      const link = await expectListedOnce(page, glossary.name);
      // Its link carries the Crowdin glossary id, and the row its provider and linked project.
      expect(await link.getAttribute("href")).toMatch(
        new RegExp(`/glossaries/${liveGlossaryId(glossary)}$`),
      );
      const row = libraryRow(page, glossary.name);
      await expect.poll(async () => row.innerText(), { timeout: UI_TIMEOUT_MS }).toContain(CROWDIN);
      await row
        .getByRole("img", { name: uiText(glossariesTableMessages.sourceViewOnly), exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await row.innerText()).toContain(storefront.name);

      // Each project shows only the Crowdin glossaries linked to it.
      await pickCrowdinProject(page, support.name);
      await expectListedOnce(page, otherGlossary.name);
      await expectNotListed(page, glossary.name);
      await pickCrowdinProject(page, storefront.name);
      await expectListedOnce(page, glossary.name);
      await expectNotListed(page, otherGlossary.name);
      await pickCrowdinProject(page, uiText(tmsLiveProjectPickerMessages.allProjects));

      // The search goes to Crowdin as its name filter.
      await searchLibrary(page, glossary.name);
      await expectNotListed(page, otherGlossary.name);
      await (await expectListedOnce(page, glossary.name)).click();
      await page.getByTestId("page-provider-glossary").waitFor({ state: "visible" });
      await page
        .getByRole("heading", { name: glossary.name })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page
        .getByText(uiText(detailMessages.providerReadOnly), { exact: true })
        .waitFor({ state: "visible" });
      await expectConcepts(
        page,
        concepts.map((concept) => concept.source),
      );
      await expectNoGlossaryControls(page);
      await openCrowdinConcept(page, concepts[0]!);

      const requests = await readCrowdinRequests(workspace.token);
      expectOnlyReads(requests);
      expect(
        requests.some(
          (request) => request.path === "/glossaries" && request.query.filter === glossary.name,
        ),
      ).toBe(true);
      // go-svc read this glossary, and only this one, by its Crowdin id.
      expect(glossaryPaths(requests, glossary.id)).toEqual(
        expect.arrayContaining([
          `/glossaries/${glossary.id}`,
          `/glossaries/${glossary.id}/concepts`,
          `/glossaries/${glossary.id}/terms`,
        ]),
      );
      expect(glossaryPaths(requests, otherGlossary.id)).toEqual([]);

      // A manager cannot change a Crowdin glossary either, and Crowdin receives no write.
      const auth = await goSvcAuthFor(page, workspace);
      for (const result of await tryCrowdinGlossaryWrites(auth, workspace)) {
        expect(result.status).toBe(403);
        expect(result.text).toContain("external_tms_glossary_immutable");
      }
      expectOnlyReads(await readCrowdinRequests(workspace.token));
      expect(await countLocalCopies(workspace.organizationId, glossary.id)).toBe(0);

      // Back on the native glossary, the manager can still rename, import, export, delete and add.
      await openPage(page, glossaryPath(workspace, workspace.native.id), "page-glossary");
      await page
        .getByRole("textbox", { name: uiText(glossaryHeaderMessages.editName), exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("button", { name: uiText(glossaryHeaderMessages.addTermAction), exact: true })
        .waitFor({ state: "visible" });
      await page
        .getByRole("button", { name: uiText(glossaryHeaderMessages.moreActions), exact: true })
        .click();
      for (const item of [
        glossaryConceptListMessages.importGlossary,
        glossaryHeaderMessages.exportGlossary,
        glossaryHeaderMessages.deleteGlossary,
      ]) {
        await page
          .getByRole("menuitem", { name: uiText(item), exact: true })
          .waitFor({ state: "visible" });
      }
      await page.keyboard.press("Escape");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.crowdin.roles
  it(
    "a view-only member cannot edit, import or delete a Crowdin glossary, and nothing reaches Crowdin or makes a local copy",
    async () => {
      const workspace = await provisionCrowdinWorkspace();
      const page = workspace.reader;
      const { glossary, concepts } = workspace.account;
      const nativeBefore = await readGlossary(workspace.native.id);

      await openGlossaries(page, workspace);
      await (await expectListedOnce(page, glossary.name)).click();
      await page.getByTestId("page-provider-glossary").waitFor({ state: "visible" });
      await expectConcepts(
        page,
        concepts.map((concept) => concept.source),
      );
      await expectNoGlossaryControls(page);
      await openCrowdinConcept(page, concepts[1]!);

      const auth = await goSvcAuthFor(page, workspace);
      for (const result of await tryCrowdinGlossaryWrites(auth, workspace)) {
        expect(result.status).toBe(403);
      }
      // Importing the Crowdin glossary into a native one is a write the member may not make.
      const imported = await callGoSvc(
        auth,
        "POST",
        goSvcOrgUrl(
          auth,
          workspace.organizationSlug,
          "glossaries",
          workspace.native.id,
          "concepts",
          "import",
          "from-tms",
        ),
        { credentialId: workspace.credentialId, externalId: String(glossary.id) },
      );
      expect(imported.status).toBe(403);

      const requests = await readCrowdinRequests(workspace.token);
      expectOnlyReads(requests);
      // An import would export the glossary from Crowdin first.
      expect(requests.filter((request) => request.path.includes("/exports"))).toEqual([]);
      expect(await countLocalCopies(workspace.organizationId, glossary.id)).toBe(0);
      expect(await countGlossaryRuns(workspace.organizationId)).toBe(0);
      expect(await readGlossary(workspace.native.id)).toEqual(nativeBefore);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.crowdin.down
  it(
    "an empty Crowdin account reads as empty, a failing one as a load error, and native glossaries stay usable in both",
    async () => {
      const workspace = await provisionCrowdinWorkspace();
      const page = workspace.reader;
      const { glossary, otherGlossary } = workspace.account;
      const emptyTitle = uiText(glossariesPageViewMessages.externalEmptyTitle, {
        provider: CROWDIN,
      });
      const nativeBefore = await readGlossary(workspace.native.id);

      await setCrowdinMode(workspace.token, "empty");
      await openGlossaries(page, workspace);
      await page.getByText(emptyTitle, { exact: true }).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      await expectListedOnce(page, workspace.native.name);
      expect(await groupLoadError(page).count()).toBe(0);
      await expectNotListed(page, glossary.name);

      await setCrowdinMode(workspace.token, "fail");
      await openGlossaries(page, workspace);
      await groupLoadError(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("button", { name: uiText(groupedTableMessages.retry), exact: true })
        .waitFor({ state: "visible" });
      // A failure is not shown as an empty account, and the native glossary still opens.
      expect(await page.getByText(emptyTitle, { exact: true }).count()).toBe(0);
      await expectNotListed(page, otherGlossary.name);
      await (await expectListedOnce(page, workspace.native.name)).click();
      await page
        .getByTestId("page-glossary")
        .getByText(workspace.native.source, { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      expect(await readGlossary(workspace.native.id)).toEqual(nativeBefore);
      expectOnlyReads(await readCrowdinRequests(workspace.token));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.crowdin.down
  it(
    "when Crowdin comes back, retry and reload show the Crowdin glossary once with its terms",
    async () => {
      const workspace = await provisionCrowdinWorkspace();
      const page = workspace.manager;
      const { glossary, concepts } = workspace.account;
      const nativeBefore = await readGlossary(workspace.native.id);

      // The glossary page: an outage is a load error to retry, not a missing glossary.
      await setCrowdinMode(workspace.token, "fail");
      await openPage(
        page,
        glossaryPath(workspace, liveGlossaryId(glossary)),
        "page-provider-glossary",
      );
      await page
        .getByText(uiText(detailMessages.loadGlossaryFailed), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await page.getByText(uiText(detailMessages.notFound), { exact: true }).count()).toBe(
        0,
      );
      await setCrowdinMode(workspace.token, "normal");
      await page
        .getByRole("button", { name: uiText(loadErrorMessages.retry), exact: true })
        .click();
      await page
        .getByRole("heading", { name: glossary.name })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await expectConcepts(
        page,
        concepts.map((concept) => concept.source),
      );

      // The library: the native glossary stays while Crowdin fails, then Retry brings Crowdin back.
      await setCrowdinMode(workspace.token, "fail");
      await openGlossaries(page, workspace);
      await groupLoadError(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await expectListedOnce(page, workspace.native.name);
      await expectNotListed(page, glossary.name);
      await setCrowdinMode(workspace.token, "normal");
      await page
        .getByRole("button", { name: uiText(groupedTableMessages.retry), exact: true })
        .click();
      await expectListedOnce(page, glossary.name);
      await vi.waitFor(async () => expect(await groupLoadError(page).count()).toBe(0), {
        timeout: UI_TIMEOUT_MS,
      });

      // A reload shows it once too, with the right terms behind it.
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.getByTestId("page-glossaries").waitFor({ state: "visible" });
      await (await expectListedOnce(page, glossary.name)).click();
      await page.getByTestId("page-provider-glossary").waitFor({ state: "visible" });
      await expectConcepts(
        page,
        concepts.map((concept) => concept.source),
      );
      await openCrowdinConcept(page, concepts[0]!);

      expect(await readGlossary(workspace.native.id)).toEqual(nativeBefore);
      expectOnlyReads(await readCrowdinRequests(workspace.token));
      expect(await countLocalCopies(workspace.organizationId, glossary.id)).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
