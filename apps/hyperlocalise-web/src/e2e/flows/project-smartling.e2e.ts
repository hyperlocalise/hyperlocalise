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
// HL-2024: connecting Smartling, looking at its projects, and copying a glossary and a translation
// memory. Smartling is docker/smartling-mock-e2e, reached at its real boundary: nothing of a project
// is in our database. Each test has its own workspace and Smartling account.
import { eq } from "drizzle-orm";
import type { Locator } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { projectsTableMessages } from "@/packages/projects/tracking-projects/projects-table.messages";
import { projectFileCatPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-content-editor-page-content.messages";
import { db, schema } from "@/lib/database/client";

import { organizationProjectsPath } from "../constants";
import {
  getE2ePage,
  loginAsIdentity,
  openPage,
  provisionWorkspaceIdentity,
  useE2eBrowser,
} from "../fixtures/browser";
import { readTermStates } from "../helpers/glossary-interchange-fixture";
import { localIds, seedGlossary, seedMemory } from "../helpers/library-fixture";
import { openIntegrations } from "../helpers/pipes-fixture";
import { fileRow, openFilesPage } from "../helpers/project-files";
import {
  buildSmartlingAccount,
  connectSmartling,
  loadSmartlingAccount,
  readSmartlingRequests,
  setSmartlingMode,
  SMARTLING,
  smartlingSecret,
} from "../helpers/smartling-fixture";
import {
  disconnectTms,
  saveTmsSecret,
  seedOwnProject,
  tmsRow,
} from "../helpers/tms-connection-fixture";
import { importTmsGlossary } from "../helpers/tms-glossary-fixture";
import { copyTmsMemory, listTmsMemories } from "../helpers/tms-memory-fixture";
import { openMemoryPage, readMemoryContent } from "../helpers/translation-memory-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI_WAIT = { timeout: 45_000 };

async function openWorkspace() {
  const page = getE2ePage();
  const owner = await provisionWorkspaceIdentity();
  await loginAsIdentity(page, owner);
  return { page, owner, smartling: buildSmartlingAccount(), ...(await localIds(owner)) };
}

async function shows(locator: Locator) {
  await locator.first().waitFor({ state: "visible", ...UI_WAIT });
}

async function readCredentials(organizationId: string) {
  return db
    .select()
    .from(schema.organizationExternalTmsProviderCredentials)
    .where(eq(schema.organizationExternalTmsProviderCredentials.organizationId, organizationId));
}

describe("Smartling (HL-2024)", () => {
  useE2eBrowser();

  // @journey connect.smartling
  it(
    "connects Smartling, lists its projects and files, and disconnects it",
    async () => {
      const { page, owner, smartling, organizationId, userId } = await openWorkspace();
      const { account, project, projectId } = smartling;
      const ownProject = await seedOwnProject({ organizationId, userId }, account.uid);
      await connectSmartling(page, owner, account);
      const saved = await readCredentials(organizationId);
      expect(saved).toMatchObject([{ providerKind: "smartling" }]);
      expect(JSON.stringify(saved)).not.toContain(account.userSecret);

      await openPage(page, organizationProjectsPath(owner.organizationSlug), "page-projects");
      await shows(page.getByText(project.name, { exact: true }));
      await shows(page.getByText(ownProject, { exact: true }));
      const [appFile, emailFile] = project.files;
      const live = {
        organizationId,
        organizationSlug: owner.organizationSlug,
        projectId,
        projectName: project.name,
        userId,
      };
      await openFilesPage(page, live, appFile!.uri);
      await shows(fileRow(page, emailFile!.uri));

      // Smartling's strings can't be edited here, and the page says so.
      const query = new URLSearchParams({ sourcePath: appFile!.uri, locale: "fr-FR" });
      await page.goto(page.url().replace(/\/files.*/, `/files/content-editor?${query}`));
      await shows(
        page.getByText(uiText(projectFileCatPageContentMessages.providerTypeUnsupported)),
      );

      await openIntegrations(page, owner);
      await tmsRow(page, SMARTLING).manage.waitFor({ state: "visible", ...UI_WAIT });
      expect(await page.content()).not.toContain(account.userSecret);
      await disconnectTms(page, SMARTLING);
      expect(await readCredentials(organizationId)).toEqual([]);
      await openPage(page, organizationProjectsPath(owner.organizationSlug), "page-projects");
      await shows(page.getByText(ownProject, { exact: true }));
      expect(await page.getByText(project.name).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.smartling.refused
  it(
    "says why it did not save credentials Smartling refuses or cannot check",
    async () => {
      const { page, owner, smartling, organizationId } = await openWorkspace();
      const { account } = smartling;
      await loadSmartlingAccount(account);
      await openIntegrations(page, owner);

      const attempts = [
        { secret: "only-a-token", mode: "normal", reason: /userIdentifier:userSecret/ },
        {
          secret: smartlingSecret({ ...account, userSecret: "not-the-secret" }),
          mode: "normal",
          reason: /did not accept/,
        },
        { secret: smartlingSecret(account), mode: "fail", reason: /could not check/ },
      ] as const;
      for (const { secret, mode, reason } of attempts) {
        await setSmartlingMode(account, mode);
        await saveTmsSecret(page, SMARTLING, secret);
        await shows(page.getByText(reason));
        expect(await readCredentials(organizationId)).toEqual([]);
      }

      await setSmartlingMode(account, "normal");
      await saveTmsSecret(page, SMARTLING, smartlingSecret(account));
      await tmsRow(page, SMARTLING).manage.waitFor({ state: "visible", ...UI_WAIT });
      expect(await readCredentials(organizationId)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.smartling.refused
  it(
    "says so when Smartling is down or no longer accepts the credentials",
    async () => {
      const { page, owner, smartling } = await openWorkspace();
      const { account, project } = smartling;
      await connectSmartling(page, owner, account);
      await setSmartlingMode(account, "fail");
      await openPage(page, organizationProjectsPath(owner.organizationSlug), "page-projects");
      await shows(page.getByText(/Could not reach Smartling/));
      await setSmartlingMode(account, "revoked");
      await openPage(page, organizationProjectsPath(owner.organizationSlug), "page-projects");
      await shows(page.getByText(/Smartling refused the saved credentials/));
      expect(await page.getByText(uiText(projectsTableMessages.emptyTmsTitle)).count()).toBe(0);
      expect(await page.getByText(project.name).count()).toBe(0);
      await setSmartlingMode(account, "normal");
      await openPage(page, organizationProjectsPath(owner.organizationSlug), "page-projects");
      await shows(page.getByText(project.name, { exact: true }));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.smartling
  it(
    "copies a Smartling glossary into a native one",
    async () => {
      const { page, owner, smartling, organizationId } = await openWorkspace();
      const { account, glossary } = smartling;
      const native = await seedGlossary(organizationId, {
        localeCoverage: ["fr-FR", "de-DE"],
        concepts: {},
      });
      await connectSmartling(page, owner, account);

      const { preview, run } = await importTmsGlossary(
        page,
        owner.organizationSlug,
        native.id,
        glossary.name,
      );
      expect(preview).toMatchObject({
        sourceFilename: `smartling-glossary-${glossary.uid}.tbx`,
        counts: { concepts: 2, terms: 5, new: 2 },
      });
      expect(run.counts).toMatchObject({ concepts: 2, terms: 5, conceptsCreated: 2 });
      const terms = (await readTermStates(native.id)).map((concept) => [...concept].sort());
      expect(terms).toHaveLength(2);
      expect(terms).toEqual(
        expect.arrayContaining(
          glossary.entries.map((entry) =>
            Object.entries(entry.terms)
              .map(([locale, text]) => `${locale}: ${text} | draft | approved`)
              .sort(),
          ),
        ),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.import.system
  it(
    "copies a Smartling translation memory into a native one, and says why it could not",
    async () => {
      const { page, owner, smartling, organizationId } = await openWorkspace();
      const { account, memory } = smartling;
      const native = await seedMemory(organizationId);
      await connectSmartling(page, owner, account);
      const slug = owner.organizationSlug;
      const auth = await openMemoryPage(page, slug, native.id);

      const { connection, memories } = await listTmsMemories(auth, slug);
      expect(connection).toMatchObject({ providerKind: "smartling" });
      expect(memories).toEqual([
        {
          externalId: memory.uid,
          name: memory.name,
          sourceLocale: "en-US",
          targetLocales: ["fr-FR", "de-DE"],
        },
      ]);
      const source = { credentialId: connection!.credentialId, externalId: memory.uid };

      expect(
        await copyTmsMemory(auth, slug, native.id, { ...source, externalId: "gone" }),
      ).toMatchObject({
        status: "failed",
        failureMessage: "That Smartling translation memory no longer exists",
      });
      expect(await readMemoryContent(native.id)).toEqual([]);

      expect(await copyTmsMemory(auth, slug, native.id, source)).toMatchObject({
        status: "completed",
        sourceFilename: `smartling-memory-${memory.uid}.tmx`,
        counts: { totalRead: 3, created: 3, failed: 0 },
      });
      const entries = (await readMemoryContent(native.id)).map(
        (entry) =>
          `${entry.sourceText} > ${entry.targetLocale} ${entry.targetText} (${entry.reviewStatus})`,
      );
      expect(entries.sort()).toEqual(
        memory.entries
          .flatMap(({ texts: { "en-US": text, ...translations } }) =>
            Object.entries(translations).map(
              ([locale, translation]) => `${text} > ${locale} ${translation} (approved)`,
            ),
          )
          .sort(),
      );
      const requests = await readSmartlingRequests(account);
      // The copy only searches and exports: Smartling takes both as GraphQL posts.
      const writes = requests.filter(
        ({ method, path, body }) =>
          method !== "GET" &&
          !path.startsWith("/auth-api") &&
          !/^(query|mutation) (searchTms|createStringSearch|browseStringSearch|bulkExportTmStrings|bulkExportTmStringsStatus)\(/.test(
            String((body as { query?: unknown } | undefined)?.query),
          ),
      );
      expect(writes).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
