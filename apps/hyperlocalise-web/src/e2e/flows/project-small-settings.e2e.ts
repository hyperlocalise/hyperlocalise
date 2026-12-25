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
import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createJobHumanStepsSectionMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/create-job-human-steps-section.messages";
import { projectNativeConnectCliPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-native-connect-cli-panel.messages";
import { defaultJobTemplateSelectMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/default-job-template-select.messages";
import { projectsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/projects-page-content.messages";
import { jobTemplatesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/job-templates-page-content.messages";
import { db, schema } from "@/lib/database/client";
import { projectIconPickerMessages } from "@/packages/projects/choosing-project-icons/project-icon-picker.messages";

import { e2eUrl, organizationPath, organizationProjectsPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { captureClipboard, readCapturedClipboard } from "../helpers/clipboard";
import {
  SAVED,
  seedSourceFile,
  seedTranslations,
  signInMember,
} from "../helpers/content-editor-fixture";
import {
  CHECKOUT,
  CLI_INSTALL_TIMEOUT_MS,
  createHlWorkspace,
  installHl,
  runHlReport,
} from "../helpers/hl-cli";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  addTeammate,
  chooseOption,
  createTemplate,
  openCreateJobDialog,
  openJobTemplatesPage,
  readChain,
  readTemplate,
  submitCreateJob,
  templateCard,
  templatePicker,
} from "../helpers/job-template-fixture";
import { createApiKey, PUBLIC_API_URL, waitForStrings } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_WAIT = { state: "visible", timeout: 30_000 } as const;

async function openSettings(page: Page, project: NativeProjectFixture, section: "general" | "cli") {
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/settings?section=${section}`,
    ),
    "page-project-settings",
  );
  await waitForSettledPage(page);
}

async function readProject(projectId: string) {
  const [project] = await db
    .select({
      name: schema.projects.name,
      icon: schema.projects.icon,
      defaultJobTemplateId: schema.projects.defaultJobTemplateId,
    })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId));
  return project!;
}

function defaultTemplateSelect(page: Page) {
  return page.getByRole("combobox", {
    name: uiText(defaultJobTemplateSelectMessages.label),
    exact: true,
  });
}

function iconButton(page: Page) {
  return page.getByRole("button", {
    name: uiText(projectIconPickerMessages.triggerLabel),
    exact: true,
  });
}

/** The colored tile that shows a project's icon. */
function iconTile(scope: Locator) {
  return scope.locator('[data-slot="project-icon-tile"]');
}

/** What a project's icon shows: its color, and the emoji or an empty text for a drawn icon. */
async function readTile(scope: Locator) {
  const tile = iconTile(scope);
  await tile.waitFor(UI_WAIT);
  return { color: await tile.getAttribute("data-color"), emoji: await tile.innerText() };
}

describe("small project settings", () => {
  useE2eBrowser();

  beforeAll(() => installHl(CHECKOUT), CLI_INSTALL_TIMEOUT_MS);

  // @journey project.edit.jobtemplate
  it(
    "start new jobs with the project's default job template, until it is archived",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Default template E2E");
      const other = await provisionNativeProjectFixture(admin, "No default template E2E");
      const { organizationId, organizationSlug, projectId } = project;
      const names = { firstName: "Default", lastName: "Editor" };
      const editor = await addTeammate(admin, organizationId, "translator", names);
      const proofreader = await addTeammate(admin, organizationId, "reviewer", {
        firstName: "Default",
        lastName: "Proofreader",
      });
      const fileName = "checkout.json";
      for (const target of [project, other]) {
        await seedSourceFile(target, fileName, [{ key: "pay", sourceText: "Pay now" }]);
      }
      const templateName = "House steps E2E";
      await createTemplate(page, organizationSlug, templateName, [editor, proofreader]);
      const template = await readTemplate(organizationId);

      await openSettings(page, project, "general");
      await chooseOption(page, defaultTemplateSelect(page), templateName);
      await vi.waitFor(async () => {
        expect((await readProject(projectId)).defaultJobTemplateId).toBe(template.id);
      }, SAVED);
      await openSettings(page, project, "general");
      await vi.waitFor(async () => {
        expect(await defaultTemplateSelect(page).innerText()).toContain(templateName);
      }, SAVED);

      // Nobody picks the template: the dialog starts with it.
      const dialog = await openCreateJobDialog(page, project, [fileName]);
      await vi.waitFor(async () => {
        expect(await templatePicker(dialog).innerText()).toContain(templateName);
      }, SAVED);
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: 60_000 });
      expect(
        (await readChain(projectId)).map(({ assigneeType, ownerUserId }) => [
          assigneeType,
          ownerUserId,
        ]),
      ).toEqual([
        ["agent", null],
        ["user", editor.userId],
        ["user", proofreader.userId],
      ]);

      const none = uiText(createJobHumanStepsSectionMessages.templateLabel);
      const expectNoTemplate = async (target: NativeProjectFixture) => {
        const plain = await openCreateJobDialog(page, target, [fileName]);
        // The choice changes once the templates are there, so wait for them first.
        await waitForSettledPage(page);
        expect(await templatePicker(plain).innerText()).toMatch(new RegExp(`${none}$`));
      };
      await expectNoTemplate(other);

      const templates = await openJobTemplatesPage(page, organizationSlug);
      await templateCard(templates, templateName)
        .getByRole("button", { name: uiText(jobTemplatesPageContentMessages.archive), exact: true })
        .click();
      await vi.waitFor(async () => {
        expect((await readTemplate(organizationId)).archivedAt).not.toBeNull();
      }, SAVED);
      await expectNoTemplate(project);
      await openSettings(page, project, "general");
      await vi.waitFor(async () => {
        expect(await defaultTemplateSelect(page).innerText()).toContain(
          uiText(defaultJobTemplateSelectMessages.unavailable),
        );
      }, SAVED);
      await chooseOption(
        page,
        defaultTemplateSelect(page),
        uiText(defaultJobTemplateSelectMessages.none),
      );
      await vi.waitFor(async () => {
        expect((await readProject(projectId)).defaultJobTemplateId).toBeNull();
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.edit.icon
  it(
    "show a picked project icon in settings and in the list, and go back to the first one",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Icon E2E");
      const { name } = await readProject(project.projectId);
      const listTile = async () => {
        await openPage(page, organizationProjectsPath(project.organizationSlug), "page-projects");
        return readTile(
          page
            .getByRole("table", { name: uiText(projectsPageContentMessages.pageTitle) })
            .getByRole("row")
            .filter({ hasText: name }),
        );
      };
      const automatic = await listTile();
      expect(automatic.emoji).toBe("");
      expect((await readProject(project.projectId)).icon).toBeNull();

      await openSettings(page, project, "general");
      await iconButton(page).click();
      await page
        .getByRole("tab", { name: uiText(projectIconPickerMessages.emojisTab), exact: true })
        .click();
      await page
        .getByRole("searchbox", { name: uiText(projectIconPickerMessages.searchEmojis) })
        .or(page.getByRole("textbox", { name: uiText(projectIconPickerMessages.searchEmojis) }))
        .fill("rocket");
      await page.getByRole("button", { name: "rocket", exact: true }).click();
      await vi.waitFor(async () => {
        expect((await readProject(project.projectId)).icon).toEqual({
          type: "emoji",
          emoji: "🚀",
          color: automatic.color,
        });
      }, SAVED);
      const color = automatic.color === "sky" ? "mint" : "sky";
      await page
        .getByRole("radio", {
          name: uiText(
            color === "sky"
              ? projectIconPickerMessages.colorSky
              : projectIconPickerMessages.colorMint,
          ),
          exact: true,
        })
        .click();
      const picked = { type: "emoji", emoji: "🚀", color };
      await vi.waitFor(async () => {
        expect((await readProject(project.projectId)).icon).toEqual(picked);
      }, SAVED);
      expect(await listTile()).toEqual({ color, emoji: "🚀" });

      await openSettings(page, project, "general");
      expect(await readTile(iconButton(page))).toEqual({ color, emoji: "🚀" });
      await iconButton(page).click();
      await page
        .getByRole("button", { name: uiText(projectIconPickerMessages.useDefault), exact: true })
        .click();
      await vi.waitFor(async () => {
        expect((await readProject(project.projectId)).icon).toBeNull();
      }, SAVED);
      expect(await listTile()).toEqual(automatic);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.settings > dev.push > dev.pull
  it(
    "give a developer an i18n.yml that hl sync works with as it is",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "CLI settings E2E", {
        targetLocales: ["fr-FR", "de-DE"],
      });
      const { secret } = await createApiKey(page, admin);

      await signInMember(page, admin, "developer");
      await openSettings(page, project, "cli");
      await captureClipboard(page);
      await page
        .getByRole("button", {
          name: uiText(projectNativeConnectCliPanelMessages.copyConfig),
          exact: true,
        })
        .click();
      const copied = await readCapturedClipboard(page);
      expect(copied).toContain(`project_id: ${project.projectId}`);
      expect(copied).toContain("api_key_env: HYPERLOCALISE_API_KEY");

      const workspace = await createHlWorkspace(CHECKOUT, project, {
        "i18n.yml": copied,
        "locales/en-US.json": `{ "pay": "Pay now" }\n`,
      });
      try {
        // A dry run reads the settings and the files, and calls nobody.
        expect(
          await runHlReport(workspace, "", ["sync", "push", "--dry-run", "--output", "json"]),
        ).toMatchObject({ action: "push", plannedFiles: 1 });

        // Only the address is the test's own: the copied one is production.
        await workspace.write(
          "i18n.yml",
          copied.replace(
            "api_base_url: https://hyperlocalise.com/api",
            `api_base_url: ${e2eUrl("/api")}\n  public_api_base_url: ${PUBLIC_API_URL}`,
          ),
        );
        expect(
          await runHlReport(workspace, secret, ["sync", "push", "--output", "json"]),
        ).toMatchObject({ action: "push", complete: true, uploadedFiles: 1 });
        await waitForStrings(secret, project.projectId, "locales/en-US.json", 1);
        await seedTranslations(project, "fr-FR", { pay: { text: "Payer", status: "approved" } });
        await seedTranslations(project, "de-DE", { pay: { text: "Bezahlen", status: "approved" } });
        expect(
          await runHlReport(workspace, secret, ["sync", "pull", "--output", "json"]),
        ).toMatchObject({ action: "pull", complete: true, downloaded: 2 });
        const files = await workspace.readAll();
        expect(JSON.parse(files["locales/fr-FR.json"]!)).toEqual({ pay: "Payer" });
        expect(JSON.parse(files["locales/de-DE.json"]!)).toEqual({ pay: "Bezahlen" });
      } finally {
        await workspace.remove();
      }
    },
    TEST_TIMEOUT_MS,
  );
});
