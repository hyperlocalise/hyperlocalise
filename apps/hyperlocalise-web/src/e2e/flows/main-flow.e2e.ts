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
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { projectDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/project-dialog.messages";
import { projectsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/projects-page-content.messages";
import { createTranslationJobDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/create-translation-job-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { contentEditorSegmentActionsMessages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import {
  contentEditorLockedStringMessages,
  contentEditorTargetEditorMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { organizationProjectsPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openDialog,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  approveButton,
  approveTranslation,
  editorRow,
  openContentEditor,
  provisionEditorFixture,
  readTranslations,
  saveDraft,
  type SeededString,
} from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  chooseFileAction,
  downloadApprovedTranslations,
  openFilesPage,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

/** Time for a save to reach the database after the click. */
const SAVED = { timeout: 15_000, interval: 250 };
const TEST_TIMEOUT_MS = 180_000;
/** Importing and translating a file each wait for background work. */
const MAIN_FLOW_TIMEOUT_MS = 420_000;

const SOURCE_FILE_NAME = "storefront.json";

/**
 * What a download can get wrong: keys that are not in alphabetical order, nested keys, a
 * placeholder, an accent, an emoji, an ampersand, and values that are not text.
 */
const SOURCE_FILE = `{
  "welcome": "Welcome back, {name}",
  "account": {
    "signOut": "Sign out of your account",
    "legal": "Terms & conditions"
  },
  "taxRate": 1.50,
  "cart": {
    "shipped": "Your order is on its way 🎉",
    "pickup": "Collect it at the café"
  },
  "showBanner": true
}
`;

/** The strings the import must find in the file above. */
const SOURCE_STRINGS = {
  welcome: "Welcome back, {name}",
  "account.signOut": "Sign out of your account",
  "account.legal": "Terms & conditions",
  "cart.shipped": "Your order is on its way 🎉",
  "cart.pickup": "Collect it at the café",
};

const EDITED_TEXT = "Conditions générales & mentions légales";

/** Written by hand, not worked out from the source file, so the test also checks the format. */
const APPROVED_FRENCH_FILE = `{
  "welcome": "[fr-FR] Welcome back, {name}",
  "account": {
    "signOut": "[fr-FR] Sign out of your account",
    "legal": "Conditions générales & mentions légales"
  },
  "taxRate": 1.50,
  "cart": {
    "shipped": "[fr-FR] Your order is on its way 🎉",
    "pickup": "[fr-FR] Collect it at the café"
  },
  "showBanner": true
}
`;

/** Creates a project on the projects page, with the languages the dialog suggests. */
async function createProject(page: Page, identity: EmulatorIdentity) {
  const name = `Main flow E2E ${Date.now()}`;
  await openPage(page, organizationProjectsPath(identity.organizationSlug), "page-projects");
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: uiText(projectsPageContentMessages.createProject) }),
    uiText(projectsPageContentMessages.createProjectTitle),
  );
  await dialog.getByRole("textbox", { name: uiText(projectDialogMessages.nameLabel) }).fill(name);
  await dialog.getByRole("button", { name: uiText(projectDialogMessages.saveProject) }).click();
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });

  const [project] = await db
    .select({
      projectId: schema.projects.id,
      organizationId: schema.projects.organizationId,
      userId: schema.projects.createdByUserId,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(eq(schema.projects.name, name));
  expect(project?.targetLocales).toContain("fr-FR");
  return {
    organizationId: project!.organizationId,
    organizationSlug: identity.organizationSlug,
    projectId: project!.projectId,
    projectName: name,
    userId: project!.userId!,
  } satisfies NativeProjectFixture;
}

/** The source text of every string in a project, by key. */
async function readSourceStrings(projectId: string) {
  const rows = await db
    .select({
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
    })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.projectId, projectId));
  return Object.fromEntries(rows.map(({ key, sourceText }) => [key, sourceText]));
}

/** A new workspace with one translated file, whose project other people can join. */
async function provisionSharedProject(strings: SeededString[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(owner, strings);

  /** Signs in as a new member of the project's team and opens the file in the editor. */
  const openEditorAs = async (role: OrganizationMembershipRole) => {
    const member = await provisionWorkspaceMember(owner, role);
    const [user] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.workosUserId, member.workosUserId));
    await ensureDefaultWorkspaceTeamMembership({
      organizationId: project.organizationId,
      userId: user!.id,
    });
    await page.context().clearCookies();
    await loginAsIdentity(page, member);
    await openContentEditor(page, project, file.sourcePath);
    return { userId: user!.id };
  };
  return { page, project, file, openEditorAs };
}

describe("main flow", () => {
  useE2eBrowser();

  it(
    "goes from an uploaded file to a download of its approved translations",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const project = await createProject(page, identity);
      const { projectId } = project;

      await uploadFileInBrowser(page, project, {
        name: SOURCE_FILE_NAME,
        mimeType: "application/json",
        content: SOURCE_FILE,
      });
      await vi.waitFor(async () => {
        expect(await readSourceStrings(projectId)).toEqual(SOURCE_STRINGS);
      }, BACKGROUND_WORK);

      await openFilesPage(page, project, SOURCE_FILE_NAME);
      await chooseFileAction(
        page,
        SOURCE_FILE_NAME,
        projectFileTreeContextMenuMessages.translateWithAgent,
      );
      const translateDialog = page.getByRole("dialog", {
        name: uiText(createTranslationJobDialogMessages.title),
      });
      await translateDialog
        .getByRole("button", { name: uiText(createTranslationJobDialogMessages.submit) })
        .click();
      await translateDialog.waitFor({ state: "hidden", timeout: 30_000 });
      // The AI mock puts the target language in front of the source text.
      const translated = Object.fromEntries(
        Object.entries(SOURCE_STRINGS).map(([key, text]) => [
          key,
          { text: `[fr-FR] ${text}`, status: "needs_review" },
        ]),
      );
      await vi.waitFor(async () => {
        expect(await readTranslations(projectId)).toEqual(translated);
      }, BACKGROUND_WORK);

      await openContentEditor(page, project, SOURCE_FILE_NAME);
      await saveDraft(page, editorRow(page, SOURCE_STRINGS["account.legal"]), EDITED_TEXT);
      await vi.waitFor(async () => {
        expect(await readTranslations(projectId)).toEqual({
          ...translated,
          "account.legal": { text: EDITED_TEXT, status: "draft" },
        });
      }, SAVED);

      // From top to bottom, because the editor opens the next row after it approves one.
      const rows = page.locator("[data-segment-row]");
      const stringCount = Object.keys(SOURCE_STRINGS).length;
      expect(await rows.count()).toBe(stringCount);
      for (let index = 0; index < stringCount; index += 1) {
        await approveTranslation(rows.nth(index));
        await vi.waitFor(async () => {
          const saved = Object.values(await readTranslations(projectId));
          expect(saved.filter(({ status }) => status === "approved")).toHaveLength(index + 1);
        }, SAVED);
      }

      await openFilesPage(page, project, SOURCE_FILE_NAME);
      const download = await downloadApprovedTranslations(page, SOURCE_FILE_NAME, "fr-FR");
      expect(download.filename).toBe("storefront-fr-FR.json");
      // The text first, for a readable difference. Reading bytes as text can hide one.
      expect(download.content.toString("utf8")).toBe(APPROVED_FRENCH_FILE);
      expect(download.content.equals(Buffer.from(APPROVED_FRENCH_FILE))).toBe(true);
    },
    MAIN_FLOW_TIMEOUT_MS,
  );

  it(
    "lets a translator save a draft that a reviewer then approves",
    async () => {
      const { page, project, openEditorAs } = await provisionSharedProject([
        { key: "cart.open", sourceText: "Open the cart", text: "[fr-FR] Open the cart" },
      ]);
      const draft = "Ouvrir le panier";

      await openEditorAs("translator");
      const translatorRow = editorRow(page, "Open the cart");
      await saveDraft(page, translatorRow, draft);
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          "cart.open": { text: draft, status: "draft" },
        });
      }, SAVED);
      // The row is open and shows its other actions, so a button to approve would show too.
      await translatorRow
        .getByRole("button", { name: uiText(contentEditorSegmentActionsMessages.triggerAria) })
        .waitFor({ state: "visible" });
      expect(await approveButton(translatorRow).count()).toBe(0);

      const reviewer = await openEditorAs("reviewer");
      // Found by the translator's text: what the reviewer approves is what they were shown.
      await approveTranslation(editorRow(page, draft));
      await vi.waitFor(async () => {
        expect(
          await db
            .select({
              text: schema.projectTranslations.text,
              status: schema.projectTranslations.status,
              reviewedByUserId: schema.projectTranslations.reviewedByUserId,
            })
            .from(schema.projectTranslations)
            .where(eq(schema.projectTranslations.projectId, project.projectId)),
        ).toEqual([{ text: draft, status: "approved", reviewedByUserId: reviewer.userId }]);
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "keeps a translator from approving, and from changing approved or locked text",
    async () => {
      const { page, project, file, openEditorAs } = await provisionSharedProject([
        { key: "cart.open", sourceText: "Open the cart", text: "Ouvrir le panier" },
        { key: "cart.title", sourceText: "Your basket", text: "Votre panier", status: "approved" },
        { key: "cart.terms", sourceText: "Sales terms", text: "Conditions de vente", locked: true },
      ]);
      const before = await readTranslations(project.projectId);
      await openEditorAs("translator");

      const lockedRow = editorRow(page, "Sales terms");
      await lockedRow.click({ timeout: 30_000 });
      await lockedRow
        .getByText(uiText(contentEditorLockedStringMessages.lockedBanner))
        .waitFor({ state: "visible" });
      expect(
        await lockedRow
          .getByRole("textbox", {
            name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
          })
          .count(),
      ).toBe(0);

      const [refused] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response.request().method() === "POST" &&
            new URL(response.url()).pathname.endsWith("/files/detail/cat/translations"),
          { timeout: 30_000 },
        ),
        saveDraft(page, editorRow(page, "Your basket"), "Mon panier"),
      ]);
      expect(refused.status()).toBe(409);
      expect(await refused.json()).toMatchObject({ error: "cat_translation_approved" });
      expect(await readTranslations(project.projectId)).toEqual(before);

      // The editor does not offer the other two, so send them as this translator would without it.
      const { authorization } = await refused.request().allHeaders();
      const save = async (key: string, input: { text: string; approve: boolean }) => {
        const response = await fetch(refused.url(), {
          method: "POST",
          headers: { Authorization: authorization!, "Content-Type": "application/json" },
          body: JSON.stringify({
            sourcePath: file.sourcePath,
            targetLocale: "fr-FR",
            externalStringId: file.keyIds[key],
            ...input,
          }),
        });
        const body = (await response.json()) as { error?: string };
        return { status: response.status, error: body.error };
      };

      expect(await save("cart.open", { text: "Ouvrir le panier", approve: true })).toEqual({
        status: 403,
        error: "forbidden",
      });
      expect(await save("cart.title", { text: "Mon panier", approve: false })).toEqual({
        status: 409,
        error: "cat_translation_approved",
      });
      expect(await save("cart.terms", { text: "Nos conditions", approve: false })).toEqual({
        status: 409,
        error: "cat_segment_locked",
      });
      expect(await readTranslations(project.projectId)).toEqual(before);

      // The same request without approval works, so it was the approval that was refused.
      expect(await save("cart.open", { text: "Voir le panier", approve: false })).toEqual({
        status: 200,
        error: undefined,
      });
      expect(await readTranslations(project.projectId)).toEqual({
        ...before,
        "cart.open": { text: "Voir le panier", status: "draft" },
      });
    },
    TEST_TIMEOUT_MS,
  );
});
