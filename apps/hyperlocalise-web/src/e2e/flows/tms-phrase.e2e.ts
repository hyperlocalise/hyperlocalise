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
// A Phrase OAuth connection can't list projects (HL-2159), so no test opens one.
import { eq } from "drizzle-orm";
import type { Locator } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { getTmsUserOAuthErrorCopy } from "@/lib/providers/credentials/tms-user-oauth-error-copy";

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
  linkPhraseAccount,
  loadPhraseAccount,
  PHRASE,
  readPhraseRequests,
  setPhraseMode,
} from "../helpers/phrase-fixture";
import { openIntegrations } from "../helpers/pipes-fixture";
import {
  disconnectTms,
  linkTmsAccountButton,
  saveTmsOAuthApp,
  tmsRow,
} from "../helpers/tms-connection-fixture";
import { importTmsGlossary } from "../helpers/tms-glossary-fixture";
import { copyTmsMemory, listTmsMemories } from "../helpers/tms-memory-fixture";
import { openMemoryPage, readMemoryContent } from "../helpers/translation-memory-fixture";

const TEST_TIMEOUT_MS = 240_000;
const UI_WAIT = { timeout: 45_000 };

/** Phrase's language codes, and the locales a copy has for them. */
const LOCALES: Record<string, string> = { en_us: "en-US", fr_fr: "fr-FR", de_de: "de-DE" };

type Phrase = ReturnType<typeof buildPhraseAccount>;

async function openWorkspace(change?: (phrase: Phrase) => void) {
  const page = getE2ePage();
  const owner = await provisionWorkspaceIdentity();
  await loginAsIdentity(page, owner);
  const phrase = buildPhraseAccount();
  change?.(phrase);
  return { page, owner, phrase, ...(await localIds(owner)) };
}

async function shows(locator: Locator) {
  await locator.first().waitFor({ state: "visible", ...UI_WAIT });
}

async function readLinks(organizationId: string) {
  return db
    .select()
    .from(schema.phraseUserConnections)
    .where(eq(schema.phraseUserConnections.organizationId, organizationId));
}

describe("Phrase TMS (HL-2024)", () => {
  useE2eBrowser();

  // @journey connect.phrase
  it(
    "connects Phrase, keeps its secrets encrypted, and disconnects it",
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
      const links = await readLinks(organizationId);
      expect(links).toMatchObject([{ email: account.user.email }]);
      const stored = JSON.stringify([apps, links]);
      expect(stored).not.toContain(account.clientSecret);
      expect(stored).not.toContain("phrase-access-");
      expect(stored).not.toContain("phrase-refresh-");

      await openIntegrations(page, owner);
      await tmsRow(page, PHRASE).manage.waitFor({ state: "visible", ...UI_WAIT });
      expect(await page.content()).not.toContain(account.clientSecret);
      await disconnectTms(page, PHRASE);
      expect(await readApps()).toEqual([]);
      expect(await readLinks(organizationId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.phrase.refused
  it(
    "says why it could not link an account with a wrong client secret, and keeps nothing of it",
    async () => {
      const { page, owner, phrase, organizationId } = await openWorkspace();
      const { account } = phrase;
      await loadPhraseAccount(account);
      await openIntegrations(page, owner);
      await saveTmsOAuthApp(page, PHRASE, {
        displayName: PHRASE,
        clientId: account.clientId,
        clientSecret: "not-the-secret",
      });
      await linkPhraseAccount(page, account);
      const { title, description } = getTmsUserOAuthErrorCopy("phrase_user_oauth_exchange_failed")!;
      await shows(page.getByText(title, { exact: true }));
      await shows(page.getByText(description, { exact: true }));
      await shows(linkTmsAccountButton(page, PHRASE));
      expect(await readLinks(organizationId)).toEqual([]);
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
  it(
    "copies a Phrase translation memory with a new access token, and says why it could not",
    async () => {
      // Every call needs a new token, because the last one has already run out.
      const { page, owner, phrase, organizationId } = await openWorkspace(({ account }) => {
        account.accessTokenSeconds = 1;
      });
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
      expect(await readPhraseRequests(account)).toContainEqual(
        expect.objectContaining({ path: "/oauth/token", body: { grant_type: "refresh_token" } }),
      );
    },
    TEST_TIMEOUT_MS,
  );
});
