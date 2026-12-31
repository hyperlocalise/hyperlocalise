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
// HL-2024: connecting Phrase TMS, and copying a term base and a translation memory. Phrase is
// docker/phrase-mock-e2e, reached at its real boundary. Each test has its own workspace and account.
// Phrase projects can't be opened in the app, by design, so no test opens one.
import { eq } from "drizzle-orm";
import type { Locator } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import {
  getE2ePage,
  loginAsIdentity,
  provisionWorkspaceIdentity,
  useE2eBrowser,
} from "../fixtures/browser";
import { readTermStates } from "../helpers/glossary-interchange-fixture";
import { localIds, seedGlossary, seedMemory } from "../helpers/library-fixture";
import {
  buildPhraseAccount,
  connectPhrase,
  PHRASE,
  setPhraseMode,
} from "../helpers/phrase-fixture";
import { openIntegrations } from "../helpers/pipes-fixture";
import { disconnectTms, tmsRow } from "../helpers/tms-connection-fixture";
import { importTmsGlossary } from "../helpers/tms-glossary-fixture";
import { copyTmsMemory, listTmsMemories } from "../helpers/tms-memory-fixture";
import { openMemoryPage, readMemoryContent } from "../helpers/translation-memory-fixture";

const TEST_TIMEOUT_MS = 240_000;
const UI_WAIT = { timeout: 45_000 };

/** Phrase's language codes, and the locales a copy has for them. */
const LOCALES: Record<string, string> = { en_us: "en-US", fr_fr: "fr-FR", de_de: "de-DE" };

async function openWorkspace() {
  const page = getE2ePage();
  const owner = await provisionWorkspaceIdentity();
  await loginAsIdentity(page, owner);
  const phrase = buildPhraseAccount();
  return { page, owner, phrase, ...(await localIds(owner)) };
}

async function shows(locator: Locator) {
  await locator.first().waitFor({ state: "visible", ...UI_WAIT });
}

describe("Phrase TMS (HL-2024)", () => {
  useE2eBrowser();

  // @journey connect.phrase
  it(
    "connects Phrase, keeps no secret of it, and disconnects it",
    async () => {
      const { page, owner, phrase, organizationId } = await openWorkspace();
      const { account } = phrase;
      await connectPhrase(page, owner, account);
      const readApps = () =>
        db
          .select()
          .from(schema.organizationExternalTmsProviderCredentials)
          .where(
            eq(schema.organizationExternalTmsProviderCredentials.organizationId, organizationId),
          );
      const apps = await readApps();
      expect(apps).toMatchObject([{ providerKind: "phrase", authMode: "oauth" }]);
      expect(apps[0]!.ciphertext).toBe("");

      await openIntegrations(page, owner);
      await tmsRow(page, PHRASE).manage.waitFor({ state: "visible", ...UI_WAIT });
      await disconnectTms(page, PHRASE);
      expect(await readApps()).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.phrase
  it(
    "copies a Phrase term base into a native glossary",
    async () => {
      const { page, owner, phrase, organizationId } = await openWorkspace();
      const { account, termBase } = phrase;
      const native = await seedGlossary(organizationId, {
        localeCoverage: ["fr-FR", "de-DE"],
        concepts: {},
      });
      await connectPhrase(page, owner, account);

      const { preview, run } = await importTmsGlossary(
        page,
        owner.organizationSlug,
        native.id,
        termBase.name,
      );
      expect(preview).toMatchObject({
        sourceFilename: `phrase-glossary-${termBase.uid}.tbx`,
        counts: { concepts: 2, terms: 5, new: 2 },
      });
      expect(run.counts).toMatchObject({ concepts: 2, terms: 5, conceptsCreated: 2 });
      const terms = (await readTermStates(native.id)).map((concept) => [...concept].sort());
      expect(terms).toHaveLength(2);
      expect(terms).toEqual(
        expect.arrayContaining(
          termBase.concepts.map((concept) =>
            Object.entries(concept.terms)
              .map(([lang, text]) => `${LOCALES[lang]}: ${text} | draft | approved`)
              .sort(),
          ),
        ),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.import.system
  // @journey connect.phrase.refused
  it(
    "copies a Phrase translation memory, and says why it could not",
    async () => {
      const { page, owner, phrase, organizationId } = await openWorkspace();
      const { account, memory } = phrase;
      const native = await seedMemory(organizationId);
      await connectPhrase(page, owner, account);
      const slug = owner.organizationSlug;
      const auth = await openMemoryPage(page, slug, native.id);

      const { connection, memories } = await listTmsMemories(auth, slug);
      expect(connection).toMatchObject({ providerKind: "phrase" });
      expect(memories).toEqual([
        {
          externalId: memory.uid,
          name: memory.name,
          sourceLocale: "en_us",
          targetLocales: ["fr_fr", "de_de"],
        },
      ]);
      const source = { credentialId: connection!.credentialId, externalId: memory.uid };

      await setPhraseMode(account, "fail");
      expect(await copyTmsMemory(auth, slug, native.id, source)).toMatchObject({
        status: "failed",
        failureMessage: expect.stringContaining(PHRASE),
      });
      expect(await readMemoryContent(native.id)).toEqual([]);

      await setPhraseMode(account, "normal");
      expect(await copyTmsMemory(auth, slug, native.id, source)).toMatchObject({
        status: "completed",
        sourceFilename: `phrase-memory-${memory.uid}.tmx`,
        counts: { totalRead: 3, created: 3, failed: 0 },
      });
      const entries = (await readMemoryContent(native.id)).map(
        (entry) =>
          `${entry.sourceText} > ${entry.targetLocale} ${entry.targetText} (${entry.reviewStatus})`,
      );
      expect(entries.sort()).toEqual(
        memory.segments
          .flatMap(({ texts: { en_us: text, ...translations } }) =>
            Object.entries(translations).map(
              ([lang, translation]) => `${text} > ${LOCALES[lang]} ${translation} (approved)`,
            ),
          )
          .sort(),
      );
    },
    TEST_TIMEOUT_MS,
  );
});
