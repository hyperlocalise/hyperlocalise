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
 * HL-2375: a Notion page as a guideline. A manager picks pages, AI and the guideline check use their
 * text, and a change in Notion reaches the guideline by itself. When the page can't be read any more,
 * the guideline keeps its text and the managers hear about it.
 *
 * Notion is docker/notion-mock-e2e/server.mjs. The hourly check is started by hand.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { guidelineDocumentDetailMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-document-detail-content.messages";
import { guidelineDocumentsSectionMessages as listMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-documents-section.messages";
import { guidelineNotionDialogMessages as pickerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-notion-dialog.messages";
import { guidelineSourcePanelMessages as panelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-source-panel.messages";
import { guidelineTextDocumentDialogMessages as editMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-text-document-dialog.messages";
import { knowledgeUploadSectionMessages as uploadMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/knowledge-upload-section.messages";
import { inboxBellMessages } from "@/components/app-shell/inbox-bell/inbox-bell.messages";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { guidelineSourceMessages as sourceMessages } from "@/components/guideline-source/guideline-source.messages";
import { notionPagePickerMessages as pagePickerMessages } from "@/components/notion-page-picker/notion-page-picker.messages";
import type { GuidelineCheckResult } from "@/lib/go-svc/go-svc-guidelines-api";

import { organizationPath } from "../constants";
import { getE2ePage, openDialog, openPage, useE2eBrowser } from "../fixtures/browser";
import { waitForDone } from "../helpers/done-mark";
import { callGoSvc, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import {
  assignedProjectIds,
  guidelineRow,
  guidelineUse,
  type GuidelineWorld,
  openKnowledge,
  provisionGuidelineWorld,
  waitUntilIndexed,
} from "../helpers/guideline-fixture";
import { inboxRow, openInbox, readInbox } from "../helpers/inbox-fixture";
import {
  changeNotionPage,
  checkLinkedGuidelines,
  connectNotion,
  linkedGuideline,
  type NotionAccount,
  type NotionPage,
  notionPage,
  notionPageLink,
  setNotionMode,
  stopSharingNotionPage,
} from "../helpers/notion-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_WAIT = { timeout: 30_000 };
const VISIBLE = { state: "visible", ...UI_WAIT } as const;

const paragraphs = (...text: string[]) => text.join("\n\n");

/** The text of the guideline that a page becomes: its title, then its content. */
const guidelineText = ({ title }: NotionPage, ...text: string[]) =>
  paragraphs(`# ${title}`, ...text);

/** Opens the page that adds a guideline to a project, and the picker of Notion pages on it. */
async function openNotionPicker(page: Page, world: GuidelineWorld) {
  await openPage(
    page,
    organizationPath(world.slug, `/knowledge/upload?project=${world.projectA.projectId}`),
    "page-guideline-upload",
  );
  return openDialog(
    page,
    page.getByRole("button", { name: uiText(uploadMessages.notion), exact: true }),
    uiText(pickerMessages.title),
  );
}

/** Opens the page of a guideline, and returns the panel about the page it follows. */
async function openLinkedGuideline(page: Page, world: GuidelineWorld, documentId: string) {
  await openPage(
    page,
    organizationPath(world.slug, `/knowledge/${documentId}`),
    "page-guideline-document",
  );
  return page.getByTestId("page-guideline-document");
}

describe("Guidelines from Notion", () => {
  useE2eBrowser();

  // @journey guide.notion > guide.notion.change
  it(
    "makes guidelines of a page and its subpage, uses them, and follows a change in Notion",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const { organizationId, projectA } = world;
      const forbidden = `Vexqil${randomUUID().slice(0, 8)}`;
      const style = notionPage(
        `Checkout style ${world.word}`,
        paragraphs('<h1 color="blue">Buttons</h1>', world.content),
      );
      const names = notionPage(
        `Old names ${world.word}`,
        `Never use the old product name. MOCK_AI_FORBID_${forbidden}`,
        style,
      );
      const account: NotionAccount = {
        id: randomUUID(),
        pages: [style, names, notionPage("Holiday plan", "Not a guideline.")],
      };
      const auth = await openKnowledge(page, world);

      // Without a connection the picker says where to make one.
      const picker = await openNotionPicker(page, world);
      await picker
        .getByRole("link", { name: uiText(pagePickerMessages.openIntegrations), exact: true })
        .waitFor(VISIBLE);
      await connectNotion(world.identity, account);

      await openNotionPicker(page, world);
      await picker.getByRole("checkbox", { name: "Holiday plan" }).waitFor(VISIBLE);
      // A link copied in Notion finds its page.
      await picker
        .getByRole("searchbox")
        .or(picker.getByRole("textbox"))
        .fill(notionPageLink(style));
      await picker
        .getByRole("checkbox", { name: "Holiday plan" })
        .waitFor({ state: "hidden", ...UI_WAIT });
      await picker.getByRole("checkbox", { name: style.title }).click(UI_WAIT);
      await picker
        .getByRole("button", { name: uiText(pickerMessages.submit, { count: 1 }), exact: true })
        .click();

      const subpages = page.getByRole("dialog", { name: uiText(pickerMessages.subpagesTitle) });
      await subpages.getByRole("checkbox", { name: names.title }).click(UI_WAIT);
      await subpages
        .getByRole("button", { name: uiText(pickerMessages.submit, { count: 1 }), exact: true })
        .click();
      await page.getByTestId("page-guidelines").waitFor(VISIBLE);
      await guidelineRow(page, style.title)
        .getByRole("link", {
          name: uiText(sourceMessages.openInNotion, { title: style.title }),
          exact: true,
        })
        .waitFor(VISIBLE);

      const styleGuide = (await linkedGuideline(organizationId, style.title))!;
      const nameGuide = (await linkedGuideline(organizationId, names.title))!;
      const styleText = guidelineText(style, "# Buttons", world.content, names.title);
      expect(styleGuide.content).toBe(styleText);
      for (const { id } of [styleGuide, nameGuide]) {
        expect(await assignedProjectIds(id)).toEqual([projectA.projectId]);
      }

      // AI finds the page's text for a string, and a check cites it.
      await waitUntilIndexed(styleGuide.id, styleText);
      await waitUntilIndexed(nameGuide.id, guidelineText(names, names.markdown));
      expect(await guidelineUse(world, projectA, styleGuide.id)).toBeDefined();
      const check = await callGoSvc(
        auth,
        "POST",
        goSvcOrgUrl(auth, world.slug, "guidelines", "check"),
        {
          projectId: projectA.projectId,
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
          segments: [{ id: "pay", source: "Pay now", target: `Payer avec ${forbidden}` }],
          checks: ["target"],
        },
      );
      expect(check.status, check.text).toBe(200);
      const { findings, passages } = JSON.parse(check.text) as GuidelineCheckResult;
      expect(findings).toHaveLength(1);
      expect(passages.find(({ id }) => id === findings[0]!.passageId)).toMatchObject({
        documentId: `doc:${nameGuide.id}`,
        text: names.markdown,
      });

      // A page is a guideline once.
      const again = await openNotionPicker(page, world);
      await again.getByRole("checkbox", { name: style.title }).click(UI_WAIT);
      await again
        .getByRole("button", { name: uiText(pickerMessages.submit, { count: 1 }), exact: true })
        .click();
      await again.getByRole("link", { name: style.title, exact: true }).waitFor(VISIBLE);

      // Someone edits the page in Notion, and nobody does anything here.
      const newRule = `Never shorten ${world.word} on checkout buttons.`;
      await changeNotionPage(account, style, { markdown: newRule });
      await checkLinkedGuidelines(organizationId);
      expect(await linkedGuideline(organizationId, style.title)).toMatchObject({
        id: styleGuide.id,
        content: guidelineText(style, newRule, names.title),
        version: styleGuide.version + 1,
        errorCode: null,
      });
      await waitUntilIndexed(styleGuide.id, guidelineText(style, newRule, names.title));
      expect(await guidelineUse(world, projectA, styleGuide.id)).toMatchObject({
        version: styleGuide.version + 1,
      });

      // The same text makes no new version.
      const guideline = await openLinkedGuideline(page, world, styleGuide.id);
      await guideline.getByText(newRule).waitFor(VISIBLE);
      const checkNow = guideline.getByRole("button", {
        name: uiText(panelMessages.checkNow),
        exact: true,
      });
      await checkNow.click();
      await waitForDone(page, panelMessages.unchanged);
      const finalRule = `Write ${world.word} in full.`;
      await changeNotionPage(account, style, { markdown: finalRule });
      await checkNow.click();
      await waitForDone(page, doneMarkMessages.updated);
      await guideline.getByText(finalRule).waitFor(VISIBLE);
      expect((await linkedGuideline(organizationId, style.title))?.version).toBe(
        styleGuide.version + 2,
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.notion.lost > guide.notion.unlink
  it(
    "keeps the text and tells the managers when the page is lost, and unlinks it",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const { organizationId, identity } = world;
      const tone = notionPage(`Tone ${world.word}`, "Write to one person.");
      const account: NotionAccount = { id: randomUUID(), pages: [tone] };
      await connectNotion(identity, account);
      const auth = await openKnowledge(page, world);
      const linked = await callGoSvc(
        auth,
        "POST",
        goSvcOrgUrl(auth, world.slug, "guidelines", "documents", "links"),
        { provider: "notion", externalId: tone.id, isGlobal: true },
      );
      expect(linked.status, linked.text).toBe(201);
      const { id } = (await linkedGuideline(organizationId, tone.title))!;
      const notices = async () =>
        (await readInbox(world.projectA.userId)).filter(
          ({ type }) => type === "guideline_source_failed",
        );

      // An outage is not a lost page: the next check may work.
      await setNotionMode(account, "fail");
      await checkLinkedGuidelines(organizationId);
      expect(await linkedGuideline(organizationId, tone.title)).toMatchObject({ errorCode: null });
      expect(await notices()).toHaveLength(0);

      await setNotionMode(account, "normal");
      await stopSharingNotionPage(account, tone);
      await checkLinkedGuidelines(organizationId);
      await checkLinkedGuidelines(organizationId);
      expect(await linkedGuideline(organizationId, tone.title)).toMatchObject({
        content: guidelineText(tone, tone.markdown),
        version: 1,
        errorCode: "source_not_found",
      });
      expect(await notices()).toHaveLength(1);

      await openPage(page, organizationPath(world.slug, "/knowledge"), "page-guidelines");
      await guidelineRow(page, tone.title)
        .getByText(uiText(sourceMessages.notFound), { exact: true })
        .waitFor(VISIBLE);
      await openInbox(page, world.slug);
      await inboxRow(page, tone.title).click(UI_WAIT);
      await page
        .getByRole("link", { name: uiText(inboxBellMessages.openGuideline), exact: true })
        .click(UI_WAIT);
      const guideline = page.getByTestId("page-guideline-document");
      await guideline.getByText(uiText(sourceMessages.notFound), { exact: true }).waitFor(VISIBLE);

      // The page comes back in the trash, and then for good.
      const checkNow = guideline.getByRole("button", {
        name: uiText(panelMessages.checkNow),
        exact: true,
      });
      await changeNotionPage(account, tone, { ...tone, trashed: true });
      await checkNow.click();
      await guideline.getByText(uiText(sourceMessages.trashed), { exact: true }).waitFor(VISIBLE);
      await changeNotionPage(account, tone, { trashed: false });
      await checkNow.click();
      await waitForDone(page, panelMessages.unchanged);
      expect(await linkedGuideline(organizationId, tone.title)).toMatchObject({ errorCode: null });

      // The text can only be edited here once the guideline is unlinked.
      const edit = guideline.getByRole("button", { name: uiText(listMessages.edit), exact: true });
      const dialogName = uiText(editMessages.editTitle);
      const readOnly = await openDialog(page, edit, dialogName);
      await readOnly.getByText(uiText(editMessages.linkedHint), { exact: true }).waitFor(VISIBLE);
      await readOnly
        .getByRole("button", { name: uiText(editMessages.cancel), exact: true })
        .click();
      await guideline
        .getByRole("button", { name: uiText(panelMessages.unlink), exact: true })
        .click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: uiText(panelMessages.unlink), exact: true })
        .click();
      await waitForDone(page, detailMessages.unlinked);
      await vi.waitFor(async () => expect(await checkNow.count()).toBe(0), UI_WAIT);
      const editable = await openDialog(page, edit, dialogName);
      await editable.getByText(tone.markdown).waitFor(VISIBLE);

      await changeNotionPage(account, tone, { markdown: "Not for the guideline any more." });
      await checkLinkedGuidelines(organizationId);
      expect(await linkedGuideline(organizationId, tone.title)).toMatchObject({
        id,
        content: guidelineText(tone, tone.markdown),
        linkedTo: null,
      });
    },
    TEST_TIMEOUT_MS,
  );
});
