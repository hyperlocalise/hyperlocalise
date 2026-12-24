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
// HL-1284: a Crowdin project from connect to disconnect. Crowdin is docker/crowdin-mock-e2e, reached
// at its real boundary: nothing of the project is in our database, so what the app shows came from
// Crowdin, and an edit arrives there. Each test has its own workspace and Crowdin account.
import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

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
import { expectFailure } from "../helpers/alerts";
import {
  editorRow,
  isSave,
  openContentEditor,
  rowText,
  SAVED,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import {
  buildCrowdinPerson,
  connectCrowdin,
  CROWDIN,
  enableCrowdinTokens,
  linkCrowdinAccount,
  pasteCrowdinToken,
  type CrowdinPerson,
} from "../helpers/crowdin-connect-fixture";
import {
  loadCrowdinAccount,
  readCrowdinProjects,
  readCrowdinRequests,
} from "../helpers/crowdin-glossary-fixture";
import { CROWDIN_TARGET_LOCALE } from "../helpers/crowdin-project-fixture";
import { expectToast } from "../helpers/job-page-fixture";
import { localIds } from "../helpers/library-fixture";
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

async function openWorkspace(change?: (person: CrowdinPerson) => void) {
  const page = getE2ePage();
  const owner = await provisionWorkspaceIdentity();
  await loginAsIdentity(page, owner);
  const person = buildCrowdinPerson();
  change?.(person);
  const { organizationId, userId } = await localIds(owner);
  const project = {
    organizationId,
    organizationSlug: owner.organizationSlug,
    projectId: person.projectId,
    projectName: person.project.name,
    userId,
  };
  const openEditor = (tab: Page) =>
    openContentEditor(tab, project, person.appPath, undefined, CROWDIN_TARGET_LOCALE);
  return { page, owner, person, organizationId, userId, project, openEditor };
}

async function shows(locator: Locator) {
  await locator.first().waitFor({ state: "visible", ...UI_WAIT });
}

/** Presses the button that saves a row to Crowdin, and returns the app's answer. */
async function saveToCrowdin(page: Page, row: Locator) {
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

/** The French text Crowdin holds for a string. */
async function readFrench(person: CrowdinPerson, string: { id: number }) {
  const [held] = await readCrowdinProjects(person.token);
  return held!.translations.find(
    ({ stringId, languageId }) => stringId === string.id && languageId === CROWDIN_TARGET_LOCALE,
  )?.text;
}

/** What our database keeps of the workspace's Crowdin: its connection, and each person's account. */
async function readSaved(organizationId: string) {
  const { organizationExternalTmsProviderCredentials: apps, crowdinUserConnections: links } =
    schema;
  return {
    apps: await db.select().from(apps).where(eq(apps.organizationId, organizationId)),
    links: await db.select().from(links).where(eq(links.organizationId, organizationId)),
  };
}

describe("Crowdin from connect to disconnect (HL-1284)", () => {
  useE2eBrowser();

  // @journey connect.crowdin > connect.crowdin.connect > connect.crowdin.disconnect
  it(
    "signs in to Crowdin, saves an edit there, and loses access once it is disconnected",
    async () => {
      const { page, owner, person, organizationId, userId, project, openEditor } =
        await openWorkspace();
      const { oauthApp, strings, user } = person;
      const ownProject = await seedOwnProject({ organizationId, userId }, person.suffix);
      await connectCrowdin(page, owner, person);
      const saved = await readSaved(organizationId);
      expect(saved.apps).toMatchObject([{ providerKind: "crowdin", authMode: "oauth" }]);
      expect(saved.links).toMatchObject([
        { userId, authMode: "oauth", crowdinUserId: user.id, email: user.email },
      ]);
      const stored = JSON.stringify(saved);
      expect(stored).not.toContain(oauthApp.clientSecret);
      expect(stored).not.toContain("crowdin-access-");
      expect(stored).not.toContain("crowdin-refresh-");

      await openPage(page, organizationProjectsPath(owner.organizationSlug), "page-projects");
      await shows(page.getByText(person.project.name, { exact: true }));
      await openFilesPage(page, project, person.appPath);
      await shows(fileRow(page, person.emailPath));
      await openEditor(page);
      const row = editorRow(page, strings.untranslated.text);
      await typeTranslation(page, row, "Panier vide");
      expect((await saveToCrowdin(page, row)).status()).toBe(200);
      expect(await readFrench(person, strings.untranslated)).toBe("Panier vide");

      // The editor stays open in its tab while Crowdin is disconnected in another.
      const settings = await page.context().newPage();
      await openIntegrations(settings, owner);
      await tmsRow(settings, CROWDIN).manage.waitFor({ state: "visible", ...UI_WAIT });
      expect(await settings.content()).not.toContain(oauthApp.clientSecret);
      await disconnectTms(settings, CROWDIN);
      expect(await readSaved(organizationId)).toEqual({ apps: [], links: [] });
      const requestsBefore = (await readCrowdinRequests(person.token)).length;

      await typeTranslation(page, row, "Le panier est vide");
      const refused = await saveToCrowdin(page, row);
      const refusal = (await refused.json()) as { error: string; message: string };
      expect(refusal.error).toBe("no_active_tms_provider");
      await expectFailure(page, refusal.message);
      expect(await rowText(row)).toBe("Le panier est vide");

      await openPage(settings, organizationProjectsPath(owner.organizationSlug), "page-projects");
      await shows(settings.getByText(ownProject, { exact: true }));
      expect(await settings.getByText(person.project.name).count()).toBe(0);
      // Nothing asked Crowdin again, so it holds the text from before.
      expect(await readCrowdinRequests(person.token)).toHaveLength(requestsBefore);
      expect(await readFrench(person, strings.untranslated)).toBe("Panier vide");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.crowdin.connect
  it(
    "gets a new access token when the old one ran out",
    async () => {
      const { page, owner, person, openEditor } = await openWorkspace(({ oauthApp }) => {
        oauthApp.accessTokenSeconds = 1;
      });
      await connectCrowdin(page, owner, person);
      await openEditor(page);
      const row = editorRow(page, person.strings.untranslated.text);
      await typeTranslation(page, row, "Panier vide");
      expect((await saveToCrowdin(page, row)).status()).toBe(200);
      expect(await readFrench(person, person.strings.untranslated)).toBe("Panier vide");
      expect(await readCrowdinRequests(person.token)).toContainEqual(
        expect.objectContaining({ path: "/oauth/token", body: { grant_type: "refresh_token" } }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.crowdin.connect
  it(
    "says why it could not link an account with a wrong client secret, and keeps nothing of it",
    async () => {
      const { page, owner, person, organizationId } = await openWorkspace();
      await loadCrowdinAccount(person.token, person.data);
      await openIntegrations(page, owner);
      await saveTmsOAuthApp(page, CROWDIN, {
        displayName: CROWDIN,
        clientId: person.oauthApp.clientId,
        clientSecret: "not-the-secret",
      });
      await linkCrowdinAccount(page, person);
      const { title, description } = getTmsUserOAuthErrorCopy(
        "crowdin_user_oauth_exchange_failed",
      )!;
      await shows(page.getByText(title, { exact: true }));
      await shows(page.getByText(description, { exact: true }));
      await shows(linkTmsAccountButton(page, CROWDIN));
      expect((await readSaved(organizationId)).links).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.crowdin.connect > connect.crowdin.disconnect
  it(
    "connects with a personal access token, refuses a wrong one, and disconnects",
    async () => {
      const { page, owner, person, organizationId, userId, project } = await openWorkspace();
      await loadCrowdinAccount(person.token, person.data);
      await openIntegrations(page, owner);
      await enableCrowdinTokens(page);

      const wrong = await pasteCrowdinToken(page, "not-a-token");
      expect(wrong.response.status()).toBe(400);
      await expectToast(page, ((await wrong.response.json()) as { message: string }).message);
      expect(await wrong.dialog.isVisible()).toBe(true);
      expect((await readSaved(organizationId)).links).toEqual([]);

      const right = await pasteCrowdinToken(page, person.token);
      expect(right.response.status()).toBe(200);
      await right.dialog.waitFor({ state: "hidden", ...UI_WAIT });
      await linkTmsAccountButton(page, CROWDIN).waitFor({ state: "detached", ...UI_WAIT });
      const saved = await readSaved(organizationId);
      expect(saved.apps).toMatchObject([{ providerKind: "crowdin", authMode: "pat" }]);
      expect(saved.links).toMatchObject([
        { userId, authMode: "pat", crowdinUserId: person.user.id },
      ]);
      expect(JSON.stringify(saved)).not.toContain(person.token);
      await openFilesPage(page, project, person.appPath);

      await openIntegrations(page, owner);
      await disconnectTms(page, CROWDIN);
      expect(await readSaved(organizationId)).toEqual({ apps: [], links: [] });
      await openPage(page, organizationProjectsPath(owner.organizationSlug), "page-projects");
      await vi.waitFor(
        async () => expect(await page.getByText(person.project.name).count()).toBe(0),
        SAVED,
      );
    },
    TEST_TIMEOUT_MS,
  );
});
