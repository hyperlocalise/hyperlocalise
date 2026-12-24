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
 * HL-2033: the command menu, and that it only finds what the person may open.
 *
 * The menu finds projects, jobs, queries, glossaries, memories, dictionaries, automations and
 * pages. It does not find files or strings: those have their own search on the project's pages.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { dictionariesPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dictionaries/_components/dictionaries-page-view.messages";
import { glossaryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";
import { glossariesPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/_components/glossaries-page-view.messages";
import { issueSheetCreateIssueDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/issue-sheet-create-issue-dialog.messages";
import { projectsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/projects-page-content.messages";
import { settingsItemMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/settings-nav-items";
import { translationMemoriesPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/_components/translation-memories-page-view.messages";
import { appShellCommandMenuMessages as messages } from "@/components/app-shell/app-shell-command-menu.messages";
import { commandMenuMessages } from "@/components/ui/command-menu/command-menu.messages";
import { workspaceListHeaderMessages } from "@/components/workspace-list-header.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";

import { organizationPath } from "../constants";
import { getE2ePage, openPage, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import { shareProjectWithPerson } from "../helpers/access-fixture";
import { seedUploadAutomation } from "../helpers/automation-fixture";
import {
  closeCommandMenu,
  COMMAND_MENU_KEYS,
  commandMenu,
  commandMenuInput,
  expectFound,
  expectNothingFound,
  menuLinks,
  menuOption,
  openCommandMenu,
} from "../helpers/command-menu";
import {
  editorRow,
  openContentEditor,
  openRow,
  rowText,
  rowTextBox,
  seedSourceFile,
} from "../helpers/content-editor-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { switchTo, type Teammate } from "../helpers/job-template-fixture";
import {
  createTeam,
  moveToTeam,
  seedGlossary,
  seedMemory,
  setProjectTeam,
} from "../helpers/library-fixture";
import { openMembersPage } from "../helpers/members";
import { requestAs, seedPersonTasks } from "../helpers/person-task-fixture";
import { addQuery, signInWithProject } from "../helpers/query-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
/** In the name of everything a test adds, and in nothing else the menu lists. */
const WORD = "Zephyrine";

/** Something with a name: its page in the app, and where go-svc serves it. */
type Named = { link: string; api: string };

const orgPage = ({ organizationSlug }: NativeProjectFixture, suffix: string) =>
  `/org/${organizationSlug}${suffix}`;

async function renameProject(project: NativeProjectFixture, name: string): Promise<Named> {
  await db.update(schema.projects).set({ name }).where(eq(schema.projects.id, project.projectId));
  project.projectName = name;
  return {
    link: orgPage(project, `/projects/${project.projectId}`),
    api: `/projects/${project.projectId}`,
  };
}

async function nameQuery(
  project: NativeProjectFixture,
  title: string,
  targetLocale?: string,
): Promise<Named> {
  const { id } = await addQuery(project, { title, targetLocale });
  return { link: orgPage(project, `/issues/${id}`), api: `/issue-sheet/${id}` };
}

async function nameJob(
  project: NativeProjectFixture,
  title: string,
  options: { ownerUserId?: string; targetLocale?: string } = {},
): Promise<Named> {
  const [task] = await seedPersonTasks(
    project,
    project.userId,
    [{ title, ownerUserId: options.ownerUserId }],
    options.targetLocale,
  );
  const path = `/projects/${project.projectId}/jobs/${task!.id}`;
  return { link: orgPage(project, path), api: path };
}

/** Adds a glossary, for one team when a team is named. */
async function nameGlossary(
  project: NativeProjectFixture,
  name: string,
  teamId?: string,
): Promise<Named & { id: string }> {
  const { id } = await seedGlossary(project.organizationId, { name, teamId });
  return { id, link: orgPage(project, `/glossaries/${id}`), api: `/glossaries/${id}` };
}

async function nameMemory(project: NativeProjectFixture, name: string): Promise<Named> {
  const { id } = await seedMemory(project.organizationId, name);
  return {
    link: orgPage(project, `/translation-memories/${id}`),
    api: `/translation-memories/${id}`,
  };
}

async function nameDictionary(project: NativeProjectFixture, name: string): Promise<Named> {
  const [dictionary] = await db
    .insert(schema.spellcheckDictionaries)
    .values({ organizationId: project.organizationId, name })
    .returning({ id: schema.spellcheckDictionaries.id });
  return {
    link: orgPage(project, `/dictionaries/${dictionary!.id}`),
    api: `/dictionaries/${dictionary!.id}`,
  };
}

const links = (items: readonly Named[]) => items.map(({ link }) => link);

/**
 * Searches as this person for the word everything has, and compares what the menu finds with what
 * go-svc lets them open by its address.
 */
async function expectFindsWhatOpens(
  page: Page,
  person: Teammate,
  { open, closed }: { open: readonly Named[]; closed: readonly Named[] },
) {
  for (const { api } of open) {
    expect((await requestAs(person, "GET", api)).status, `GET ${api}`).toBe(200);
  }
  for (const { api } of closed) {
    expect([403, 404], `GET ${api}`).toContain((await requestAs(person, "GET", api)).status);
  }
  const menu = await openCommandMenu(page);
  await expectFound(page, menu, WORD, links(open));
}

/** The dialog each Create command opens, by the page it opens it on. */
const CREATE_DIALOGS = {
  projects: { command: messages.newProject, title: projectsPageContentMessages.createProjectTitle },
  issues: { command: messages.newQuery, title: issueSheetCreateIssueDialogMessages.title },
  glossaries: {
    command: messages.newGlossary,
    title: glossariesPageViewMessages.createDialogTitle,
  },
  "translation-memories": {
    command: messages.newTranslationMemory,
    title: translationMemoriesPageViewMessages.createDialogTitle,
  },
  dictionaries: {
    command: messages.newDictionary,
    title: dictionariesPageViewMessages.createDialogTitle,
  },
} as const satisfies Record<string, { command: MessageDescriptor; title: MessageDescriptor }>;
type CreatePage = keyof typeof CREATE_DIALOGS;

type SettingsItem = keyof typeof settingsItemMessages;
/** Settings that every member of a workspace may open. */
const OPEN_SETTINGS = [
  "account",
  "preferences",
  "general",
  "members",
  "ai-engine",
  "domains",
  "hyperlab",
  "api-keys",
  "project-templates",
  "job-templates",
] as const satisfies SettingsItem[];

describe("command menu: find and open", () => {
  useE2eBrowser();

  // @journey home.command.find
  it(
    "opens a project found by name, with the keyboard only",
    async () => {
      const { page, admin, project } = await signInWithProject();
      const named = await renameProject(project, `${WORD} Bakery shop`);
      await provisionNativeProjectFixture(admin.identity, "Unrelated");

      const menu = await openCommandMenu(page);
      await expect
        .poll(() =>
          commandMenuInput(menu).evaluate((element) => element === document.activeElement),
        )
        .toBe(true);
      // Not the whole name, and in another case.
      await page.keyboard.type("zephyrine shop");
      await expect.poll(() => menuLinks(menu), { timeout: UI_TIMEOUT_MS }).toEqual([named.link]);
      await page.keyboard.press("Enter");
      await page.getByTestId("page-project-overview").waitFor({ timeout: UI_TIMEOUT_MS });
      expect(new URL(page.url()).pathname).toBe(`/en${named.link}`);
      await menu.waitFor({ state: "hidden" });

      // The next visit offers it before anything is typed.
      const again = await openCommandMenu(page);
      await again
        .getByRole("group", { name: uiText(commandMenuMessages.recent), exact: true })
        .getByRole("option", { name: project.projectName })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      await page.keyboard.press("Escape");
      await again.waitFor({ state: "hidden" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.command.find
  it(
    "finds a job, a query, a glossary, a memory, a dictionary and an automation",
    async () => {
      const { page, admin, project } = await signInWithProject();
      const automationId = await seedUploadAutomation(project, `${WORD} upload`);
      const named = [
        await nameJob(project, `${WORD} post-edit`),
        await nameQuery(project, `${WORD} tone of voice`),
        await nameGlossary(project, `${WORD} terms`),
        await nameMemory(project, `${WORD} memory`),
        await nameDictionary(project, `${WORD} words`),
      ];
      const automation = orgPage(project, `/automations/${automationId}`);

      const menu = await openCommandMenu(page);
      await expectFound(page, menu, WORD, [...links(named), automation]);
      for (const { api } of named) {
        expect((await requestAs(admin, "GET", api)).status, `GET ${api}`).toBe(200);
      }

      await expectFound(page, menu, `${WORD} terms`, [named[2]!.link]);
      await page.keyboard.press("Enter");
      await page.getByTestId("page-glossary").waitFor({ timeout: UI_TIMEOUT_MS });
      expect(new URL(page.url()).pathname).toBe(`/en${named[2]!.link}`);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.command.act
  it(
    "opens a settings page, and starts a new project",
    async () => {
      const { page, project } = await signInWithProject();
      const menu = await openCommandMenu(page);
      await commandMenuInput(menu).fill(uiText(settingsItemMessages["job-templates"]));
      await expect
        .poll(async () => (await menuLinks(menu))[0], { timeout: UI_TIMEOUT_MS })
        .toBe(orgPage(project, "/settings/job-templates"));
      await page.keyboard.press("Enter");
      await page.getByTestId("page-job-templates").waitFor({ timeout: UI_TIMEOUT_MS });

      const again = await openCommandMenu(page);
      await commandMenuInput(again).fill(uiText(messages.newProject));
      await expect
        .poll(async () => (await menuLinks(again))[0], { timeout: UI_TIMEOUT_MS })
        .toBe(orgPage(project, "/projects?create=1"));
      await page.keyboard.press("Enter");
      await page
        .getByRole("dialog", {
          name: uiText(projectsPageContentMessages.createProjectTitle),
          exact: true,
        })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      // A reload must not open the dialog again.
      expect(new URL(page.url()).search).toBe("");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.command.act
  it(
    "puts the open project's pages first",
    async () => {
      const { page, project } = await signInWithProject();
      const projectQa = orgPage(project, `/projects/${project.projectId}/qa`);
      const workspaceQa = orgPage(project, "/qa");
      const qaLinks = async () =>
        (await menuLinks(commandMenu(page))).filter((link) =>
          [projectQa, workspaceQa].includes(link),
        );

      await openPage(
        page,
        organizationPath(project.organizationSlug, "/projects"),
        "page-projects",
      );
      await commandMenuInput(await openCommandMenu(page)).fill("QA");
      await expect.poll(qaLinks, { timeout: UI_TIMEOUT_MS }).toEqual([workspaceQa]);

      await openPage(
        page,
        organizationPath(project.organizationSlug, `/projects/${project.projectId}`),
        "page-project-overview",
      );
      const menu = await openCommandMenu(page);
      expect((await menu.getByRole("group").first().innerText()).split("\n")[0]).toBe(
        uiText(messages.thisProject),
      );
      // A job starts from the menu only where its project is known.
      expect(await menuLinks(menu)).toContain(
        orgPage(project, `/projects/${project.projectId}/jobs?create=1`),
      );
      await commandMenuInput(menu).fill("QA");
      await expect.poll(qaLinks, { timeout: UI_TIMEOUT_MS }).toEqual([projectQa, workspaceQa]);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("command menu: only what the person may open", () => {
  useE2eBrowser();

  // @journey home.command.access
  it(
    "hides another team's work from a translator and a member, and shows it to an admin",
    async () => {
      const { page, admin, project, add } = await signInWithProject();
      const secret = await provisionNativeProjectFixture(admin.identity, "Secret");
      const secretTeam = await createTeam(project.organizationId, "Secret team");
      await setProjectTeam(secret.projectId, secretTeam);
      const translator = await add("translator", "Tilda");
      const member = await add("member", "Mona");

      const open = [
        await renameProject(project, `${WORD} website`),
        await nameQuery(project, `${WORD} tone`),
        await nameJob(project, `${WORD} post-edit`, { ownerUserId: translator.userId }),
        await nameGlossary(project, `${WORD} terms`),
        await nameMemory(project, `${WORD} memory`),
      ];
      const closed = [
        await renameProject(secret, `${WORD} secret`),
        await nameQuery(secret, `${WORD} secret query`),
        await nameJob(secret, `${WORD} secret job`),
        await nameGlossary(secret, `${WORD} secret terms`, secretTeam),
      ];

      await expectFindsWhatOpens(page, admin, { open: [...open, ...closed], closed: [] });
      for (const person of [translator, member]) {
        await switchTo(page, person);
        await expectFindsWhatOpens(page, person, { open, closed });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.command.access
  it(
    "shows a person with a project shared in French only that project's work",
    async () => {
      const { page, admin, project, add } = await signInWithProject();
      await db
        .update(schema.projects)
        .set({ targetLocales: ["fr-FR", "de-DE"] })
        .where(eq(schema.projects.id, project.projectId));
      const other = await provisionNativeProjectFixture(admin.identity, "Other");
      const guest = await add("translator", "Gisela");
      await moveToTeam(guest.userId, await createTeam(project.organizationId, "Guests"));
      const authorization = await openMembersPage(page, admin.identity);
      await shareProjectWithPerson(authorization, project.organizationSlug, {
        projectId: project.projectId,
        workosUserId: guest.identity.workosUserId,
        locales: ["fr-FR"],
      });

      const open = [
        await renameProject(project, `${WORD} website`),
        await nameJob(project, `${WORD} French post-edit`, { ownerUserId: guest.userId }),
        // A share's languages limit the texts of a project, not the list of its jobs.
        await nameJob(project, `${WORD} German post-edit`, { targetLocale: "de-DE" }),
      ];
      const closed = [
        await renameProject(other, `${WORD} other`),
        await nameQuery(other, `${WORD} other query`),
        await nameJob(other, `${WORD} other post-edit`),
      ];
      await switchTo(page, guest);
      await expectFindsWhatOpens(page, guest, { open, closed });
    },
    TEST_TIMEOUT_MS,
  );

  const ROLES: Record<
    Exclude<OrganizationMembershipRole, "admin">,
    { create: CreatePage[]; settings: SettingsItem[] }
  > = {
    localization_manager: {
      create: ["projects", "issues", "glossaries", "translation-memories", "dictionaries"],
      settings: [...OPEN_SETTINGS, "billing", "activity-logs", "integrations", "webhooks"],
    },
    developer: {
      create: ["projects", "issues"],
      settings: [...OPEN_SETTINGS, "integrations"],
    },
    // Reviewers connect their own Linear account on Integrations.
    reviewer: { create: ["issues"], settings: [...OPEN_SETTINGS, "integrations"] },
    translator: { create: ["issues"], settings: OPEN_SETTINGS },
    member: { create: [], settings: OPEN_SETTINGS },
  };

  // @journey home.command.access
  it.each(Object.keys(ROLES) as (keyof typeof ROLES)[])(
    "offers a %s only the settings and the Create commands of that role",
    async (role) => {
      const { page, project, add } = await signInWithProject();
      const person = await add(role, "Robin");
      await switchTo(page, person);

      const menu = await openCommandMenu(page);
      const creates = (await menuLinks(menu)).filter((link) => link.endsWith("?create=1"));
      expect(creates.toSorted()).toEqual(
        ROLES[role].create.map((name) => orgPage(project, `/${name}?create=1`)).toSorted(),
      );
      await commandMenuInput(menu).fill(uiText(messages.settings));
      const settingsPath = orgPage(project, "/settings");
      await expect
        .poll(
          async () =>
            [
              ...new Set((await menuLinks(menu)).filter((link) => link.startsWith(settingsPath))),
            ].toSorted(),
          { timeout: UI_TIMEOUT_MS },
        )
        .toEqual(
          ROLES[role].settings
            .map((name) => (name === "general" ? settingsPath : `${settingsPath}/${name}`))
            .toSorted(),
        );
      await closeCommandMenu(page);

      for (const name of ROLES[role].create) {
        await menuOption(await openCommandMenu(page), CREATE_DIALOGS[name].command).click();
        const dialog = page.getByRole("dialog", {
          name: uiText(CREATE_DIALOGS[name].title),
          exact: true,
        });
        await dialog.waitFor({ timeout: UI_TIMEOUT_MS });
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
      }
    },
    TEST_TIMEOUT_MS,
  );
});

describe("command menu: what people type", () => {
  useE2eBrowser();

  // @journey home.command.type
  it(
    "finds accents, Japanese, and signs that a database reads as wildcards",
    async () => {
      const { page, project } = await signInWithProject();
      const plain = await nameGlossary(project, "Discount rates");
      const percent = await nameGlossary(project, "Up to 50% off");
      const underscore = await nameGlossary(project, "legal_terms");
      const accents = await nameGlossary(project, "Café crème");
      const japanese = await nameGlossary(project, "用語集マーケティング");
      const percentQuery = await nameQuery(project, "Is 50% off right?");
      await nameQuery(project, "Are 5000 seats enough?");
      const japaneseQuery = await nameQuery(project, "見出しの用語集はどこですか");

      const menu = await openCommandMenu(page);
      await expectFound(page, menu, "50%", links([percent, percentQuery]));
      await expectFound(page, menu, "l_t", links([underscore]));
      await expectFound(page, menu, "%%", []);
      await expectFound(page, menu, "Café crème", links([accents]));
      await expectFound(page, menu, "用語集", links([japanese, japaneseQuery]));
      await expectFound(page, menu, "Discount", links([plain]));

      // Long pasted text finds nothing, and is no error either. Each of these is three bytes.
      await expectNothingFound(page, menu, "用".repeat(60));
      await expectNothingFound(page, menu, "Qwxzy");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.command.type
  it(
    "searches content from the second letter on",
    async () => {
      const { page, project } = await signInWithProject();
      await nameGlossary(project, "用語集");
      const searches: string[] = [];
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (url.pathname.endsWith("/glossaries") && url.searchParams.has("search")) {
          searches.push(url.searchParams.get("search")!);
        }
      });
      const menu = await openCommandMenu(page);
      await expectNothingFound(page, menu, "用");
      expect(searches).toEqual([]);
      await commandMenuInput(menu).fill("用語");
      await expect.poll(() => searches, { timeout: UI_TIMEOUT_MS }).toEqual(["用語"]);
      await menu.getByRole("option", { name: "用語集" }).waitFor({ timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.command.type
  it(
    "shows the results of the last word typed, when an earlier answer comes later",
    async () => {
      const { page, project } = await signInWithProject();
      await nameGlossary(project, "Slow terms");
      const last = await nameGlossary(project, "Quick terms");
      const isSearch = (url: URL) =>
        url.pathname.endsWith(`/orgs/${project.organizationSlug}/glossaries`) &&
        url.searchParams.has("search");
      let held = false;
      let release = () => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(isSearch, async (route) => {
        if (new URL(route.request().url()).searchParams.get("search") === "Slow") {
          held = true;
          await released;
        }
        // The app drops the request it no longer needs.
        await route.continue().catch(() => {});
      });

      const menu = await openCommandMenu(page);
      await commandMenuInput(menu).fill("Slow");
      await expect.poll(() => held, { timeout: UI_TIMEOUT_MS }).toBe(true);
      await commandMenuInput(menu).fill("Quick");
      await expect.poll(() => menuLinks(menu), { timeout: UI_TIMEOUT_MS }).toEqual([last.link]);
      release();
      await waitForSettledPage(page);
      expect(await menuLinks(menu)).toEqual([last.link]);
      await page.unroute(isSearch);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.command.gone
  it(
    "says that a result is gone when it was deleted meanwhile",
    async () => {
      const { page, project } = await signInWithProject();
      const glossary = await nameGlossary(project, `${WORD} terms`);
      const menu = await openCommandMenu(page);
      await expectFound(page, menu, WORD, [glossary.link]);
      await db.delete(schema.glossaries).where(eq(schema.glossaries.id, glossary.id));

      await page.keyboard.press("Enter");
      await page
        .getByText(uiText(glossaryDetailPageContentMessages.notFound), { exact: true })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      await expectNothingFound(page, await openCommandMenu(page), WORD);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("command menu: next to other text boxes", () => {
  useE2eBrowser();

  // @journey home.command.type
  it(
    "keeps what a person typed in a search field and in a translation",
    async () => {
      const { page, project } = await signInWithProject();
      await openPage(
        page,
        organizationPath(project.organizationSlug, "/glossaries"),
        "page-glossaries",
      );
      await nameGlossary(project, `${WORD} terms`);
      await page.reload();
      const glossaries = page.getByTestId("page-glossaries");
      await waitForSettledPage(page);
      await glossaries
        .getByRole("button", { name: uiText(workspaceListHeaderMessages.search), exact: true })
        .click();
      const search = glossaries.getByRole("searchbox");
      await search.fill("half a wo");
      await openCommandMenu(page);
      await page.keyboard.type("rd");
      await page.keyboard.press(COMMAND_MENU_KEYS);
      await commandMenu(page).waitFor({ state: "hidden" });
      expect(await search.inputValue()).toBe("half a wo");
      await expect
        .poll(() => search.evaluate((element) => element === document.activeElement))
        .toBe(true);

      // In the editor these keys look up the string's context, and the button opens the menu.
      const file = await seedSourceFile(project, "locales/menu.json", [
        { key: "pay", sourceText: "Pay now" },
      ]);
      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, "Pay now");
      await openRow(row);
      await rowTextBox(row).click();
      await page.keyboard.type("Payer main");
      await page.keyboard.press(COMMAND_MENU_KEYS);
      await waitForSettledPage(page);
      expect(await commandMenu(page).count()).toBe(0);
      expect(await rowText(row)).toBe("Payer main");

      await page
        .getByRole("button", { name: uiText(commandMenuMessages.trigger), exact: true })
        .first()
        .click();
      await commandMenu(page).waitFor();
      await page.keyboard.press("Escape");
      await commandMenu(page).waitFor({ state: "hidden" });
      expect(await rowText(row)).toBe("Payer main");
    },
    TEST_TIMEOUT_MS,
  );
});
