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
import { randomInt, randomUUID } from "node:crypto";

// HL-2106: copying a Crowdin translation memory into a native one. The app has no button for it, so
// the tests start it through go-svc as the signed-in person, and read the result on the pages. go-svc
// exports the memory from docker/crowdin-mock-e2e as TMX, and the interchange worker imports it.
import { describe, expect, it } from "vite-plus/test";

import { tmImportAttemptDetailMessages as reportMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/imports/[attemptId]/_components/tm-import-attempt-detail.messages";
import { tmImportOutcomeMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/imports/[attemptId]/_components/tm-import-outcome.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  signInMember,
} from "../helpers/content-editor-fixture";
import {
  readCrowdinRequests,
  seedCrowdinConnection,
  setCrowdinMode,
  type CrowdinMockMemory,
} from "../helpers/crowdin-glossary-fixture";
import {
  matchPercent,
  openEditorTool,
  tmMatch,
  waitForTmMatch,
} from "../helpers/editor-glossary-tm-fixture";
import { attachMemory, localIds, seedMemory } from "../helpers/library-fixture";
import { seedRoleMemory } from "../helpers/memory-role-fixture";
import {
  copyTmsMemory,
  listTmsMemories,
  openImportReport,
  startTmsMemoryCopy,
} from "../helpers/tms-memory-fixture";
import {
  countAttempts,
  openMemoryPage,
  readDiagnostics,
  readMemoryContent,
  seedEntries,
  snapshotEntries,
} from "../helpers/translation-memory-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;

/** The locales the copy has for Crowdin's language ids. The project translates into fr-FR. */
const LOCALES: Record<string, string> = { fr: "fr-FR", de: "de-DE", ar: "ar-SA" };

/** A Crowdin memory of three segments with a placeholder, a line break and right-to-left text. */
function buildCrowdinMemory(): CrowdinMockMemory {
  const id = randomInt(100_000, 900_000);
  return {
    id,
    name: `Crowdin storefront memory ${id}`,
    languageId: "en",
    languageIds: ["en", "fr", "de", "ar"],
    segments: [
      {
        id: id * 10 + 1,
        texts: {
          en: "Your parcel is on its way",
          fr: "Votre colis est en route",
          de: "Ihr Paket ist unterwegs",
          ar: "طردك في الطريق",
        },
      },
      {
        id: id * 10 + 2,
        texts: {
          en: "Hello {name}, you have {count} parcels & <b>one</b> letter",
          fr: "Bonjour {name}, vous avez {count} colis et <b>une</b> lettre",
          de: "Hallo {name}, Sie haben {count} Pakete und <b>einen</b> Brief",
        },
      },
      {
        id: id * 10 + 3,
        texts: { en: "First line\nSecond line", fr: "Première ligne\nDeuxième ligne" },
      },
    ],
  };
}

/** What each segment becomes: an approved entry for every language it is translated in. */
function copyOf(memory: CrowdinMockMemory) {
  return memory.segments
    .flatMap(({ texts: { en, ...translations } }) =>
      Object.entries(translations).map(
        ([languageId, text]) => `en-US ${en} > ${LOCALES[languageId]} ${text} (approved)`,
      ),
    )
    .sort();
}

async function readEntries(memoryId: string) {
  return (await readMemoryContent(memoryId))
    .map(
      (entry) =>
        `${entry.sourceLocale} ${entry.sourceText} > ${entry.targetLocale} ${entry.targetText} (${entry.reviewStatus})`,
    )
    .sort();
}

/**
 * A new admin's workspace connected to its own Crowdin account, with a project from en-US to fr-FR
 * whose strings are the first segment's text and one more, and an empty memory attached to it.
 */
async function provisionWorkspace(adjust: (memory: CrowdinMockMemory) => void = () => {}) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const crowdinMemory = buildCrowdinMemory();
  adjust(crowdinMemory);
  const { project, file } = await provisionEditorFixture(identity, [
    { key: "parcel.sent", sourceText: "Your parcel is on its way" },
    { key: "parcel.lost", sourceText: "We could not find that address" },
  ]);
  const memory = await seedMemory(project.organizationId);
  await attachMemory(project, memory.id);
  const connection = await seedCrowdinConnection({
    organizationId: project.organizationId,
    userIds: [project.userId],
    data: { projects: [], glossaries: [], memories: [crowdinMemory] },
  });
  const auth = await openMemoryPage(page, identity.organizationSlug, memory.id);
  return {
    page,
    identity,
    organizationSlug: identity.organizationSlug,
    project,
    file,
    memoryId: memory.id,
    crowdinMemory,
    connection,
    auth,
    source: { credentialId: connection.credentialId, externalId: String(crowdinMemory.id) },
    filename: `crowdin-memory-${crowdinMemory.id}.tmx`,
  };
}

type Workspace = Awaited<ReturnType<typeof provisionWorkspace>>;

function copy({ auth, organizationSlug, memoryId, source }: Workspace) {
  return copyTmsMemory(auth, organizationSlug, memoryId, source);
}

/** What the app asked of Crowdin's memories, as `METHOD path`, without the ids of the exports. */
async function readMemoryRequests({ connection }: Workspace) {
  const requests = await readCrowdinRequests(connection.token);
  return requests
    .filter(({ path }) => path.startsWith("/tms"))
    .map(({ method, path }) => `${method} ${path.replace(/exports\/[^/]+/, "exports/{id}")}`);
}

describe("copying a Crowdin translation memory into a native one (HL-2106)", () => {
  useE2eBrowser();

  // @journey tm.import.system
  it(
    "copies every language as approved entries, offers them in the editor, and adds nothing twice",
    async () => {
      const workspace = await provisionWorkspace();
      const { page, auth, organizationSlug, memoryId, crowdinMemory } = workspace;

      expect(await listTmsMemories(auth, organizationSlug)).toEqual({
        connection: {
          credentialId: workspace.connection.credentialId,
          providerKind: "crowdin",
          displayName: "Crowdin",
        },
        memories: [
          {
            externalId: String(crowdinMemory.id),
            name: crowdinMemory.name,
            sourceLocale: "en",
            targetLocales: ["fr", "de", "ar"],
            segmentCount: 3,
          },
        ],
      });

      expect(await copy(workspace)).toMatchObject({
        operation: "import",
        mode: "apply",
        status: "completed",
        format: "tmx",
        sourceFilename: workspace.filename,
        counts: { totalRead: 6, created: 6, updated: 0, skipped: 0, failed: 0 },
      });
      expect(await readEntries(memoryId)).toEqual(copyOf(crowdinMemory));

      // The history leads to a report with the same numbers. The copy never waits for a confirm.
      const { report } = await openImportReport(
        page,
        organizationSlug,
        memoryId,
        workspace.filename,
      );
      await report
        .getByText(uiText(tmImportOutcomeMessages.completeDescription, { saved: 6 }), {
          exact: true,
        })
        .waitFor({ state: "visible", timeout: 30_000 });
      expect(
        await report.getByRole("button", { name: uiText(reportMessages.importEntries) }).count(),
      ).toBe(0);

      await openContentEditor(page, workspace.project, workspace.file.sourcePath);
      await openRow(editorRow(page, "Your parcel is on its way"));
      await openEditorTool(page, "tm");
      const match = await waitForTmMatch(page, "Votre colis est en route");
      await matchPercent(match, 100).waitFor({ state: "visible" });
      expect(await tmMatch(page, "Votre colis est en route").count()).toBe(1);

      const before = await snapshotEntries(memoryId);
      expect(await copy(workspace)).toMatchObject({
        status: "completed",
        // Crowdin's unit ids find the entries of the first copy.
        counts: { totalRead: 6, created: 0, updated: 6, variantCreated: 0, skipped: 0 },
      });
      expect(Object.keys(await snapshotEntries(memoryId))).toEqual(Object.keys(before));
      expect(await readEntries(memoryId)).toEqual(copyOf(crowdinMemory));
      expect(await countAttempts(memoryId)).toBe(2);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.import.system
  // HL-2117: the copy replaced it.
  it(
    "keeps the text of entries the memory already has",
    async () => {
      const workspace = await provisionWorkspace();
      const { memoryId, crowdinMemory } = workspace;
      await seedEntries(memoryId, [
        { sourceText: "Your parcel is on its way", targetText: "Votre colis arrive" },
      ]);
      const before = await snapshotEntries(memoryId);

      const attempt = await copy(workspace);
      expect(attempt).toMatchObject({
        status: "completed",
        counts: { totalRead: 6, created: 5, updated: 0, skipped: 1, warned: 1 },
      });
      expect(await readDiagnostics(attempt.id)).toEqual([
        "warning source_exists_with_different_translation",
      ]);
      expect(await snapshotEntries(memoryId)).toMatchObject(before);
      const own = "en-US Your parcel is on its way > fr-FR Votre colis arrive (approved)";
      const fromCrowdin = copyOf(crowdinMemory).filter(
        (entry) => !entry.includes("Votre colis est en route"),
      );
      expect(await readEntries(memoryId)).toEqual([own, ...fromCrowdin].sort());
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.import.system
  it(
    "waits for a slow export, and says why a failed one brought nothing",
    async () => {
      const workspace = await provisionWorkspace((memory) => {
        memory.exportPolls = 3;
      });
      const { page, memoryId, organizationSlug, connection, crowdinMemory } = workspace;
      const expectFailure = async (attempt: Awaited<ReturnType<typeof copy>>, reason: string) => {
        expect(attempt).toMatchObject({
          status: "failed",
          failureCode: "tms_export_failed",
          failureMessage: reason,
        });
        expect(await readEntries(memoryId)).toEqual([]);
      };

      await setCrowdinMode(connection.token, "export-fail");
      await expectFailure(await copy(workspace), "Crowdin: the export failed");
      const { report } = await openImportReport(
        page,
        organizationSlug,
        memoryId,
        workspace.filename,
      );
      await report
        .getByText("Crowdin: the export failed", { exact: true })
        .waitFor({ state: "visible" });

      // A token that may read memories but not export them, a memory that is gone, and an outage.
      await setCrowdinMode(connection.token, "export-forbidden");
      await expectFailure(
        await copy(workspace),
        "Crowdin: Endpoint isn't available for your account",
      );
      await setCrowdinMode(connection.token, "normal");
      await expectFailure(
        await copy({ ...workspace, source: { ...workspace.source, externalId: "1" } }),
        "Crowdin: TM Not Found",
      );
      await setCrowdinMode(connection.token, "fail");
      await expectFailure(await copy(workspace), "Crowdin: Service Unavailable");

      await setCrowdinMode(connection.token, "normal");
      const asked = (await readMemoryRequests(workspace)).length;
      expect(await copy(workspace)).toMatchObject({ status: "completed" });
      expect(await readEntries(memoryId)).toEqual(copyOf(crowdinMemory));
      const path = `/tms/${crowdinMemory.id}/exports`;
      expect((await readMemoryRequests(workspace)).slice(asked)).toEqual([
        `POST ${path}`,
        `GET ${path}/{id}`,
        `GET ${path}/{id}`,
        `GET ${path}/{id}`,
        `GET ${path}/{id}/download`,
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.import.system
  it(
    "completes with nothing for an empty Crowdin memory",
    async () => {
      const workspace = await provisionWorkspace((memory) => {
        memory.segments = [];
      });
      expect(await copy(workspace)).toMatchObject({
        status: "completed",
        failureCode: null,
        counts: { totalRead: 0, created: 0 },
      });
      expect(await readEntries(workspace.memoryId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.import.system
  it(
    "refuses an old or foreign connection, people who cannot import, and memories that are not ours to edit",
    async () => {
      const stranger = await provisionWorkspace();
      const workspace = await provisionWorkspace();
      const { page, identity, organizationSlug, memoryId, auth, crowdinMemory } = workspace;
      const { organizationId, userId } = await localIds(identity);
      const start = (input: Partial<Pick<Workspace, "auth" | "memoryId" | "source">>) =>
        startTmsMemoryCopy(
          input.auth ?? auth,
          organizationSlug,
          input.memoryId ?? memoryId,
          input.source ?? workspace.source,
        );
      const notConnected = {
        status: 409,
        body: {
          error: "tms_not_connected",
          message: "That TMS is no longer connected to this workspace",
        },
      };

      expect(
        await start({
          source: { ...workspace.source, credentialId: stranger.connection.credentialId },
        }),
      ).toMatchObject(notConnected);

      const newer = await seedCrowdinConnection({
        organizationId,
        userIds: [userId],
        data: { projects: [], glossaries: [], memories: [crowdinMemory] },
      });
      expect(await start({})).toMatchObject(notConnected);
      const source = { ...workspace.source, credentialId: newer.credentialId };

      const archived = await seedRoleMemory(organizationId, { status: "archived" });
      expect(await start({ memoryId: archived.id, source })).toMatchObject({
        status: 403,
        body: { error: "memory_action_archived" },
      });
      const external = await seedRoleMemory(organizationId, { source: "external_tms" });
      expect(await start({ memoryId: external.id, source })).toMatchObject({
        status: 403,
        body: { error: "external_tms_memory_immutable" },
      });

      await signInMember(page, identity, "translator");
      const translator = await openMemoryPage(page, organizationSlug, memoryId);
      expect(await start({ auth: translator, source })).toMatchObject({
        status: 403,
        body: { error: "forbidden" },
      });

      for (const id of [memoryId, archived.id, external.id]) {
        expect(await countAttempts(id)).toBe(0);
        expect(await readEntries(id)).toEqual([]);
      }
      expect(await readCrowdinRequests(newer.token)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
