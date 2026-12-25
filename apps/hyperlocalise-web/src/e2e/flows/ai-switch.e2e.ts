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
/**
 * AI switched off for a workspace, a team or a project. Off wins, so each test checks that the
 * server refuses AI there, whatever the page shows, and that a project outside it goes on.
 */
import type { Page } from "playwright";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { describe, expect, it, vi } from "vite-plus/test";

import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { aiSwitchMessages } from "@/components/ai-switch/ai-switch.messages";
import { chatDockMessages } from "@/components/app-shell/chat-dock/chat-dock.messages";

import { waitForDone } from "../helpers/done-mark";
import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { SAVED } from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createTeam, setProjectTeam } from "../helpers/library-fixture";
import {
  fileMenuItem,
  gotoFilesPage,
  openFileMenu,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { createApiKey, publicApiRequest } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { openGeneralSettings } from "../helpers/workspace-settings";

const TEST_TIMEOUT_MS = 180_000;
const FILE = "messages.json";

type Scope = "workspace" | "team" | "project";

function aiSwitch(page: Page, scope: Scope) {
  return page
    .getByTestId(`ai-switch-${scope}`)
    .getByRole("switch", { name: uiText(aiSwitchMessages.label), exact: true });
}

async function switchAiOff(page: Page, scope: Scope) {
  const control = aiSwitch(page, scope);
  await waitForSettledPage(page);
  await control.click();
  await vi.waitFor(async () => expect(await control.isChecked()).toBe(false), SAVED);
  await waitForDone(page, doneMarkMessages.saved);
}

/** Asks for an AI translation with an API key, and returns the status and the error code. */
async function requestTranslation(apiKey: string, projectId: string) {
  const response = await publicApiRequest(apiKey, "/v1/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "string",
      projectId,
      stringInput: { sourceText: "Save", sourceLocale: "en-US", targetLocales: ["fr-FR"] },
    }),
  });
  const body = (await response.json()) as { error?: string };
  return { status: response.status, error: body.error };
}

const REFUSED = { status: 403, error: "ai_disabled" };

describe("the AI switch", () => {
  useE2eBrowser();

  // @journey people.ai
  // @journey people.ai.back
  it(
    "stops AI in the whole workspace until an admin switches it back on",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "AI switch E2E");
      const { secret } = await createApiKey(page, admin);
      const newChat = page.getByRole("button", {
        name: uiText(chatDockMessages.newChat),
        exact: true,
      });

      await openGeneralSettings(page, admin.organizationSlug);
      await newChat.waitFor({ state: "visible" });
      await switchAiOff(page, "workspace");
      await newChat.waitFor({ state: "hidden" });
      expect(await requestTranslation(secret, project.projectId)).toEqual(REFUSED);

      await page.reload({ waitUntil: "domcontentloaded" });
      await waitForSettledPage(page);
      const control = aiSwitch(page, "workspace");
      expect(await control.isChecked()).toBe(false);

      await control.click();
      await page.getByRole("button", { name: uiText(aiSwitchMessages.cancel) }).click();
      expect(await control.isChecked()).toBe(false);
      expect(await requestTranslation(secret, project.projectId)).toEqual(REFUSED);

      await control.click();
      await page.getByRole("button", { name: uiText(aiSwitchMessages.confirm) }).click();
      await vi.waitFor(async () => expect(await control.isChecked()).toBe(true), SAVED);
      await newChat.waitFor({ state: "visible" });
      expect(await requestTranslation(secret, project.projectId)).toMatchObject({ status: 201 });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.ai.team
  it(
    "stops AI in a team's projects, and in no other team's",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const inTeam = await provisionNativeProjectFixture(admin, "Team AI off E2E");
      const outside = await provisionNativeProjectFixture(admin, "Team AI on E2E");
      const teamId = await createTeam(inTeam.organizationId, "Legal");
      await setProjectTeam(inTeam.projectId, teamId);
      const { secret } = await createApiKey(page, admin);

      await openPage(
        page,
        organizationPath(admin.organizationSlug, `/settings/teams/${teamId}`),
        "ai-switch-team",
      );
      await switchAiOff(page, "team");

      expect(await requestTranslation(secret, inTeam.projectId)).toEqual(REFUSED);
      expect(await requestTranslation(secret, outside.projectId)).toMatchObject({ status: 201 });

      // The project's own switch is still on, and says that the team's wins.
      await openPage(
        page,
        organizationPath(admin.organizationSlug, `/projects/${inTeam.projectId}/settings`),
        "ai-switch-project",
      );
      expect(await aiSwitch(page, "project").isChecked()).toBe(true);
      await page.getByText(uiText(aiSwitchMessages.offForTeam)).waitFor({ state: "visible" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.ai.project
  it(
    "stops AI in one project and takes its AI actions away",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const off = await provisionNativeProjectFixture(admin, "Project AI off E2E");
      const on = await provisionNativeProjectFixture(admin, "Project AI on E2E");
      const { secret } = await createApiKey(page, admin);
      await uploadFileInBrowser(page, off, {
        name: FILE,
        mimeType: "application/json",
        content: JSON.stringify({ save: "Save" }),
      });
      const translate = fileMenuItem(page, projectFileTreeContextMenuMessages.translateWithAgent);
      await openFileMenu(page, FILE);
      await translate.waitFor({ state: "visible" });

      await openPage(
        page,
        organizationPath(admin.organizationSlug, `/projects/${off.projectId}/settings`),
        "ai-switch-project",
      );
      await switchAiOff(page, "project");

      expect(await requestTranslation(secret, off.projectId)).toEqual(REFUSED);
      expect(await requestTranslation(secret, on.projectId)).toMatchObject({ status: 201 });

      await gotoFilesPage(page, off);
      await openFileMenu(page, FILE);
      await fileMenuItem(page, projectFileTreeContextMenuMessages.openEditor).waitFor({
        state: "visible",
      });
      await vi.waitFor(async () => expect(await translate.count()).toBe(0), SAVED);
    },
    TEST_TIMEOUT_MS,
  );
});
