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
// HL-2024: working on Lokalise projects. Lokalise is docker/lokalise-mock-e2e, reached at its real
// boundary: nothing of a project is in our database, so every file, string and translation shown
// here came from Lokalise, and every save went to it. Each test has its own workspace and account.
import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { contentEditorConflictNoticeMessages } from "@/components/content-editor/conflicts/content-editor-conflict-notice.messages";
import { useContentEditorMutationsMessages } from "@/components/content-editor/project-file/use-content-editor-mutations.messages";
import { projectFileCatMapperMessages } from "@/components/content-editor/project-file/project-file-content-editor-mapper.messages";
import { db, schema } from "@/lib/database/client";
import { getTmsUserOAuthErrorCopy } from "@/lib/providers/credentials/tms-user-oauth-error-copy";

import { organizationProjectsPath } from "../constants";
import {
  getE2ePage,
  loginAsIdentity,
  openPage,
  provisionWorkspaceIdentity,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  editorRow,
  isSave,
  openContentEditor,
  openRow,
  rowText,
  SAVED,
  signInMember,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { openPanel } from "../helpers/editor-actions";
import { expectToast } from "../helpers/job-page-fixture";
import { localIds } from "../helpers/library-fixture";
import {
  buildLokaliseAccount,
  connectLokalise,
  linkLokaliseAccount,
  loadLokaliseAccount,
  LOKALISE,
  LOKALISE_TARGET_LOCALE,
  readLokaliseFrench,
  readLokaliseWrites,
  setLokaliseMode,
  translateInLokalise,
} from "../helpers/lokalise-fixture";
import { openIntegrations } from "../helpers/pipes-fixture";
import { fileRow, openFilesPage } from "../helpers/project-files";
import {
  disconnectTms,
  linkTmsAccountButton,
  saveTmsOAuthApp,
  seedOwnProject,
  tmsRow,
} from "../helpers/tms-connection-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI_WAIT = { timeout: 45_000 };

type Lokalise = ReturnType<typeof buildLokaliseAccount>;

async function openWorkspace(change?: (lokalise: Lokalise) => void) {
  const page = getE2ePage();
  const owner = await provisionWorkspaceIdentity();
  await loginAsIdentity(page, owner);
  const lokalise = buildLokaliseAccount();
  change?.(lokalise);
  return { page, owner, lokalise, ...(await localIds(owner)) };
}

async function openConnectedWorkspace(change?: (lokalise: Lokalise) => void) {
  const workspace = await openWorkspace(change);
  const { page, owner, lokalise, organizationId, userId } = workspace;
  await connectLokalise(page, owner, lokalise.account);
  const project = {
    organizationId,
    organizationSlug: owner.organizationSlug,
    projectId: lokalise.projectId,
    projectName: lokalise.project.name,
    userId,
  };
  const openEditor = () =>
    openContentEditor(page, project, lokalise.appPath, undefined, LOKALISE_TARGET_LOCALE);
  return { ...workspace, project, openEditor };
}

async function shows(locator: Locator) {
  await locator.first().waitFor({ state: "visible", ...UI_WAIT });
}

/** Presses the button that saves a row to Lokalise, and returns the app's answer. */
async function saveToLokalise(page: Page, row: Locator) {
  const [response] = await Promise.all([
    page.waitForResponse((answer) => isSave(answer.request()), UI_WAIT),
    row
      .getByRole("button", {
        name: uiText(projectFileCatMapperMessages.saveToProvider),
        exact: true,
      })
      .click(),
  ]);
  return response;
}

describe("Lokalise projects (HL-2024)", () => {
  useE2eBrowser();

  // @journey connect.lokalise.connect
  it(
    "connects Lokalise, lists its projects and files, and disconnects it",
    async () => {
      const { page, owner, lokalise, project, organizationId, userId } =
        await openConnectedWorkspace();
      const { account } = lokalise;
      const ownProject = await seedOwnProject({ organizationId, userId }, lokalise.suffix);
      const [saved] = await db
        .select()
        .from(schema.organizationExternalTmsProviderCredentials)
        .where(
          eq(schema.organizationExternalTmsProviderCredentials.organizationId, organizationId),
        );
      expect(saved).toMatchObject({ providerKind: "lokalise", authMode: "oauth" });
      expect(JSON.stringify(saved)).not.toContain(account.clientSecret);

      await openPage(page, organizationProjectsPath(owner.organizationSlug), "page-projects");
      await shows(page.getByText(lokalise.project.name, { exact: true }));
      await openFilesPage(page, project, lokalise.appPath);
      await shows(fileRow(page, lokalise.emailPath));

      await openIntegrations(page, owner);
      await tmsRow(page, LOKALISE).manage.waitFor({ state: "visible", ...UI_WAIT });
      expect(await page.content()).not.toContain(account.clientSecret);
      await disconnectTms(page, LOKALISE);
      await openPage(page, organizationProjectsPath(owner.organizationSlug), "page-projects");
      await shows(page.getByText(ownProject, { exact: true }));
      expect(await page.getByText(lokalise.project.name).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.lokalise
  it(
    "saves new and changed translations and a comment to Lokalise",
    async () => {
      const { page, lokalise, openEditor } = await openConnectedWorkspace();
      const { account, keys, suffix } = lokalise;
      await openEditor();
      // Only the open file's strings.
      await shows(editorRow(page, "Empty cart"));
      expect(await editorRow(page, "Hello there").count()).toBe(0);

      await openRow(editorRow(page, "Hello {name}"));
      const comment = `Is this a button? ${suffix}`;
      await openPanel(page, "comments");
      await page
        .getByPlaceholder(uiText(contentEditorEditorPanelMessages.commentPlaceholder), {
          exact: true,
        })
        .fill(comment);
      await page
        .getByRole("button", {
          name: uiText(contentEditorEditorPanelMessages.addComment),
          exact: true,
        })
        .click();
      await vi.waitFor(async () => {
        expect((await readLokaliseWrites(account)).at(-1)).toMatchObject({
          method: "POST",
          path: `/projects/${lokalise.project.id}/keys/${keys.placeholder.id}/comments`,
          body: { comments: [{ comment }] },
        });
      }, SAVED);
      await shows(page.getByText(comment, { exact: true }));

      const edits = [
        { key: keys.untranslated, source: "Empty cart", text: "Panier vide" },
        { key: keys.translated, source: "Pay now", text: "Payer tout de suite" },
        { key: keys.placeholder, source: "Hello {name}", text: "Bonjour {name}" },
      ];
      for (const { key, source, text } of edits) {
        const row = editorRow(page, source);
        await typeTranslation(page, row, text);
        expect((await saveToLokalise(page, row)).status()).toBe(200);
        // Lokalise shows a translation saved here as reviewed.
        expect(await readLokaliseFrench(account, key)).toEqual({
          text,
          reviewed: true,
          unverified: false,
        });
      }

      // A fresh editor shows what Lokalise holds.
      await openEditor();
      for (const { source, text } of edits) {
        const row = editorRow(page, source);
        await openRow(row);
        await vi.waitFor(async () => expect(await rowText(row)).toBe(text), SAVED);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.lokalise
  it(
    "keeps the forms of a plural string",
    async () => {
      const { page, lokalise, openEditor } = await openConnectedWorkspace();
      const { account, keys } = lokalise;
      await openEditor();
      const row = editorRow(page, "%d items");
      await openRow(row);
      const forms = { one: "%d article", other: "%d articles" };
      await typeTranslation(page, row, JSON.stringify(forms));
      expect((await saveToLokalise(page, row)).status()).toBe(200);
      expect((await readLokaliseFrench(account, keys.plural))?.text).toEqual(forms);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.lokalise.changed
  it(
    "refuses a save over a text that changed in Lokalise meanwhile, and shows that text",
    async () => {
      const { page, lokalise, openEditor } = await openConnectedWorkspace();
      const { account, keys } = lokalise;
      await openEditor();
      const row = editorRow(page, "Pay now");
      const inLokalise = async () => (await readLokaliseFrench(account, keys.translated))?.text;
      const notice = row.getByTestId("content-editor-conflict-notice");
      const savedText = (text: string) => notice.getByText(text, { exact: true });

      await openRow(row);
      await vi.waitFor(async () => expect(await rowText(row)).not.toBe(""), SAVED);
      await translateInLokalise(account, keys.translated, { text: "Régler" });
      await typeTranslation(page, row, "Payer tout de suite");
      const refused = await saveToLokalise(page, row);
      expect(refused.status()).toBe(409);
      expect(await refused.json()).toMatchObject({ error: "stale_base" });
      await expectToast(
        page,
        uiText(useContentEditorMutationsMessages.translationChangedSinceLoaded),
      );
      await shows(savedText("Régler"));
      expect(await rowText(row)).toBe("Payer tout de suite");
      expect(await inLokalise()).toBe("Régler");

      // The person has seen the other text now, so saving again replaces it.
      expect((await saveToLokalise(page, row)).status()).toBe(200);
      expect(await inLokalise()).toBe("Payer tout de suite");
      await notice.waitFor({ state: "hidden", ...UI_WAIT });

      // Or they take the other text.
      await translateInLokalise(account, keys.translated, { text: "Passer au paiement" });
      await typeTranslation(page, row, "Payer ici");
      expect((await saveToLokalise(page, row)).status()).toBe(409);
      await shows(savedText("Passer au paiement"));
      await notice
        .getByRole("button", { name: uiText(contentEditorConflictNoticeMessages.takeTheirs) })
        .click();
      await vi.waitFor(async () => expect(await rowText(row)).toBe("Passer au paiement"), SAVED);
      expect(await inLokalise()).toBe("Passer au paiement");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.lokalise.refused
  it(
    "says why it could not link an account with a wrong client secret, and keeps nothing of it",
    async () => {
      const { page, owner, lokalise, organizationId } = await openWorkspace();
      const { account } = lokalise;
      await loadLokaliseAccount(account);
      await openIntegrations(page, owner);
      await saveTmsOAuthApp(page, LOKALISE, {
        displayName: LOKALISE,
        clientId: account.clientId,
        clientSecret: "not-the-secret",
      });
      await linkLokaliseAccount(page, account);
      const { title, description } = getTmsUserOAuthErrorCopy(
        "lokalise_user_oauth_exchange_failed",
      )!;
      await shows(page.getByText(title, { exact: true }));
      await shows(page.getByText(description, { exact: true }));
      await shows(linkTmsAccountButton(page, LOKALISE));
      const links = await db
        .select({ id: schema.lokaliseUserConnections.id })
        .from(schema.lokaliseUserConnections)
        .where(eq(schema.lokaliseUserConnections.organizationId, organizationId));
      expect(links).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.lokalise.refused
  it(
    "gets a new access token when the old one ran out, and says when Lokalise refuses the app",
    async () => {
      const { page, lokalise, openEditor } = await openConnectedWorkspace(({ account }) => {
        account.accessTokenSeconds = 1;
      });
      const { account, keys } = lokalise;
      await openEditor();
      const row = editorRow(page, "Empty cart");
      await typeTranslation(page, row, "Panier vide");
      expect((await saveToLokalise(page, row)).status()).toBe(200);
      expect((await readLokaliseFrench(account, keys.untranslated))?.text).toBe("Panier vide");
      expect(await readLokaliseWrites(account)).toContainEqual(
        expect.objectContaining({ path: "/oauth2/token", body: { grant_type: "refresh_token" } }),
      );

      await setLokaliseMode(account, "revoked");
      await typeTranslation(page, row, "Le panier est vide");
      const refused = await saveToLokalise(page, row);
      expect(refused.status()).toBeGreaterThanOrEqual(400);
      await expectToast(page, ((await refused.json()) as { message: string }).message);
      expect(await rowText(row)).toBe("Le panier est vide");
      expect((await readLokaliseFrench(account, keys.untranslated))?.text).toBe("Panier vide");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.lokalise.refused
  it(
    "keeps unsaved text in the editor when Lokalise is down, and saves it once it is back",
    async () => {
      const { page, lokalise, openEditor } = await openConnectedWorkspace();
      const { account, keys } = lokalise;
      await openEditor();
      const row = editorRow(page, "Empty cart");
      await openRow(row);
      await setLokaliseMode(account, "fail");
      await typeTranslation(page, row, "Panier vide");
      const refused = await saveToLokalise(page, row);
      expect(refused.status()).toBe(503);
      await expectToast(page, ((await refused.json()) as { message: string }).message);
      expect(await rowText(row)).toBe("Panier vide");

      await setLokaliseMode(account, "normal");
      expect((await saveToLokalise(page, row)).status()).toBe(200);
      expect((await readLokaliseFrench(account, keys.untranslated))?.text).toBe("Panier vide");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.lokalise
  it(
    "lets a translator with a Lokalise account translate, but not connect Lokalise",
    async () => {
      const { page, owner, lokalise, openEditor } = await openConnectedWorkspace();
      const { account, keys } = lokalise;
      await signInMember(page, owner, "translator");
      const translatorAccount = {
        ...account,
        id: `${account.id}-translator`,
        user: { ...account.user, id: account.user.id + 1, email: `t-${account.user.email}` },
      };
      await loadLokaliseAccount(translatorAccount);
      await openPage(page, organizationProjectsPath(owner.organizationSlug), "page-projects");
      await linkLokaliseAccount(page, translatorAccount);
      await openEditor();
      const row = editorRow(page, "Empty cart");
      await typeTranslation(page, row, "Panier vide");
      expect((await saveToLokalise(page, row)).status()).toBe(200);
      expect((await readLokaliseFrench(translatorAccount, keys.untranslated))?.text).toBe(
        "Panier vide",
      );
      await page.goto(page.url().replace(/\/projects.*/, "/integrations"));
      expect(await tmsRow(page, LOKALISE).connect.count()).toBe(0);
      expect(await tmsRow(page, LOKALISE).manage.count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
