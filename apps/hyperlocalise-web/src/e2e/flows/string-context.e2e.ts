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
 * HL-2027: a translator who does not understand a string gets its context from the code, through
 * Find context, or from a colleague's note, and the next translator sees it too. What is known about
 * a string also goes to the AI that translates it. Questions to the agent in a query are in
 * query-agent-replies.e2e.ts.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { CONTENT_EDITOR_CONTEXT_NOTES_STORAGE_KEY } from "@/components/content-editor/workspace/content-editor-density";
import { contentEditorRowSizeMessages } from "@/packages/content-editor/choosing-row-size/row-size.messages";
import { contentEditorViewMenuMessages as viewMenuMessages } from "@/packages/content-editor/using-toolbar/view-menu.messages";
import { contentEditorAgentContextMessages as contextMessages } from "@/packages/content-editor/describing-keys/agent-context.messages";
import { contentEditorKeyContextEditorMessages as noteMessages } from "@/packages/content-editor/describing-keys/key-context-editor.messages";
import { contentEditorKeyDetailsMessages as detailsMessages } from "@/packages/content-editor/describing-keys/key-details.messages";
import { findContextButtonMessages } from "../../packages/content-editor/describing-keys/find-context-button.messages";

import { e2eUrl } from "../constants";
import { getE2ePage, loginAsAdmin, loginAsIdentity, useE2eBrowser } from "../fixtures/browser";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import {
  editorRow,
  openContentEditor,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  signInMember,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { startAiTranslation, tickAllLoaded, writeContextNote } from "../helpers/editor-actions";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createTeam, setProjectTeam } from "../helpers/library-fixture";
import {
  gotoFilesPage,
  pickUploadFile,
  uploadPickedFile,
  waitForImport,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import {
  AGENT_ANSWER,
  connectRepository,
  editContextNote,
  keyDetailsButton,
  linkRepository,
  openKeyDetails,
  pressFindContext,
  readSavedContexts,
  readStringNote,
} from "../helpers/string-context-fixture";
import { uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 600_000;
const FRENCH = "fr-FR";
const DESIGN = "https://www.figma.com/file/checkout";
const NEW_DESIGN = "https://design.example.com/checkout-2";

/** Text that no other test sends to the AI mock. */
const unique = (text: string) => `${text} ${randomUUID().slice(0, 8)} now`;

async function signInAdmin() {
  const page = getE2ePage();
  await page.context().clearCookies();
  return { page, admin: await loginAsAdmin(page) };
}

/** Waits until the open string's details say this. */
async function expectInDetails(page: Page, text: string) {
  await page
    .getByText(text, { exact: true })
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Waits until the search for the open string has ended with an answer. */
async function expectSearched(page: Page) {
  await page
    .getByText(uiText(contextMessages.searched), { exact: true })
    .first()
    .waitFor({ state: "visible", timeout: AGENT_ANSWER.timeout });
}

/** Asks the web app itself for a string's context, as the signed-in person. */
async function requestContext(
  page: Page,
  project: { organizationSlug: string; projectId: string },
  body: { sourcePath: string; key: string; text: string; cachedOnly?: boolean },
) {
  const response = await page.request.post(
    e2eUrl(
      `/api/orgs/${project.organizationSlug}/projects/${project.projectId}/files/string-context`,
    ),
    { data: body, timeout: AGENT_ANSWER.timeout },
  );
  return { status: response.status(), text: await response.text() };
}

describe("the context of a string", () => {
  useE2eBrowser();

  // @journey query.find
  it(
    "is found in the code once, saved, and shown to the next translator without another search",
    async () => {
      const { page, admin } = await signInAdmin();
      const basket = unique("Basket total");
      const next = unique("Continue");
      const missing = unique("Loyalty tier");
      const { project, file } = await provisionEditorFixture(admin, [
        { key: "cart.total", sourceText: basket },
        { key: "next", sourceText: next },
        { key: "loyalty", sourceText: missing },
      ]);
      const repository = await connectRepository(page, admin, {
        "README.md": "# Shop\n",
        "src/cart.tsx": `export function Cart() {\n  return <h2>${basket}</h2>;\n}\n`,
        "src/checkout.tsx": `export const label = "${next}";\n`,
        "src/onboarding.tsx": `// First step\nexport const label = "${next}";\n`,
      });
      await linkRepository(page, project, repository);

      await openContentEditor(page, project, file.sourcePath);
      await openKeyDetails(page, basket);
      await expectInDetails(page, uiText(contextMessages.notSearched));
      await pressFindContext(page);
      await expectSearched(page);
      await expectInDetails(page, "src/cart.tsx:2");

      // Used in several places: each one is named.
      await openKeyDetails(page, next);
      await pressFindContext(page);
      await expectSearched(page);
      await expectInDetails(page, "src/checkout.tsx:1");
      await expectInDetails(page, "src/onboarding.tsx:2");

      // Not in the code: the answer says what was searched.
      await openKeyDetails(page, missing);
      await pressFindContext(page);
      await page
        .getByText(`No evidence for this string was found in ${repository.fullName}.`)
        .first()
        .waitFor({ state: "visible", timeout: AGENT_ANSWER.timeout });

      expect(await readSavedContexts(project.projectId)).toEqual([
        {
          key: "cart.total",
          repository: repository.fullName,
          status: "found",
          summary: expect.stringContaining("`src/cart.tsx:2`"),
        },
        {
          key: "loyalty",
          repository: repository.fullName,
          status: "not_found",
          summary: expect.stringContaining(missing),
        },
        {
          key: "next",
          repository: repository.fullName,
          status: "found",
          summary: expect.stringContaining("Number of places that use it: 2."),
        },
      ]);

      // The next translator only opens the string.
      const searches = (await aiRequestsWithText(basket)).length;
      expect(searches).toBeGreaterThan(0);
      await signInMember(page, admin, "translator");
      await openContentEditor(page, project, file.sourcePath);
      await openKeyDetails(page, basket);
      await expectSearched(page);
      await expectInDetails(page, "src/cart.tsx:2");
      expect(await aiRequestsWithText(basket)).toHaveLength(searches);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.find.repository
  it(
    "cannot be searched without a repository, and the button says to connect one",
    async () => {
      const { page, admin } = await signInAdmin();
      const text = unique("Gift card");
      const { project, file } = await provisionEditorFixture(admin, [
        { key: "gift", sourceText: text },
      ]);
      await openContentEditor(page, project, file.sourcePath);
      await openKeyDetails(page, text);
      const find = keyDetailsButton(page, findContextButtonMessages.findContext);
      await find.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const reason = page.locator('[data-slot="tooltip-content"]').filter({
        hasText: uiText(findContextButtonMessages.findContextNoRepositoryTitle),
      });
      await vi.waitFor(async () => {
        await page.mouse.move(0, 0);
        await find.hover();
        await reason.waitFor({ state: "visible", timeout: 2_000 });
      }, SAVED);
      expect(await find.getAttribute("aria-disabled")).toBe("true");
      expect(await readSavedContexts(project.projectId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.find.refused
  it(
    "of a project they cannot open is refused to a translator, saved or not",
    async () => {
      const { page, admin } = await signInAdmin();
      const text = unique("Launch name");
      const { project, file } = await provisionEditorFixture(admin, [
        { key: "launch", sourceText: text },
      ]);
      const repository = await connectRepository(page, admin, {
        "src/launch.ts": `export const name = "${text}";\n`,
      });
      await linkRepository(page, project, repository);
      const body = { sourcePath: file.sourcePath, key: "launch", text };
      const found = await requestContext(page, project, body);
      expect(found.status, found.text).toBe(200);
      expect(found.text).toContain("src/launch.ts:1");

      await setProjectTeam(
        project.projectId,
        await createTeam(project.organizationId, "Launch team"),
      );
      const searches = (await aiRequestsWithText(text)).length;
      await signInMember(page, admin, "translator");
      for (const cachedOnly of [true, false]) {
        const refused = await requestContext(page, project, { ...body, cachedOnly });
        expect(refused.status).toBe(404);
        expect(refused.text).not.toContain("src/launch.ts");
      }
      expect(await aiRequestsWithText(text)).toHaveLength(searches);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.note
  it(
    "comes from a colleague's note and design link, which the next translator sees as they are now",
    async () => {
      const { page, admin } = await signInAdmin();
      const text = unique("Charge");
      const { project, file } = await provisionEditorFixture(admin, [
        { key: "charge", sourceText: text },
      ]);
      const { projectId } = project;
      const expectNote = (note: { context: string | null; designUrl: string | null }) =>
        vi.waitFor(
          async () => expect(await readStringNote(projectId, "charge")).toEqual(note),
          SAVED,
        );
      const design = page.getByRole("textbox", {
        name: uiText(detailsMessages.designUrlLabel),
        exact: true,
      });
      const openAs = async (identity: EmulatorIdentity | "translator") => {
        if (identity === "translator") await signInMember(page, admin, "translator");
        else {
          await page.context().clearCookies();
          await loginAsIdentity(page, identity);
        }
        await openContentEditor(page, project, file.sourcePath);
        await openKeyDetails(page, text);
      };

      await openContentEditor(page, project, file.sourcePath);
      await writeContextNote(page, editorRow(page, text), "A fee, not electricity.");
      await expectNote({ context: "A fee, not electricity.", designUrl: null });
      await editContextNote(page, "A fee on the invoice.");
      await keyDetailsButton(page, detailsMessages.addDesignUrl).click();
      // An address that a browser cannot open is not saved.
      await design.fill("ftp://design.example.com");
      await design.press("Enter");
      await expectInDetails(page, uiText(detailsMessages.invalidDesignUrl));
      await design.fill(DESIGN);
      await design.press("Enter");
      await expectNote({ context: "A fee on the invoice.", designUrl: DESIGN });
      await keyDetailsButton(page, detailsMessages.editDesignUrl).click();
      await design.fill(NEW_DESIGN);
      await design.press("Enter");
      await expectNote({ context: "A fee on the invoice.", designUrl: NEW_DESIGN });

      await openAs("translator");
      await expectInDetails(page, "A fee on the invoice.");
      expect(await page.getByText("A fee, not electricity.").count()).toBe(0);
      const link = page.getByRole("link", {
        name: uiText(detailsMessages.openDesign, { name: "design.example.com" }),
        exact: true,
      });
      expect(await link.getAttribute("href")).toBe(NEW_DESIGN);

      // Both are taken away again, and so they are for the next one who opens the string.
      await openAs(admin);
      await keyDetailsButton(page, noteMessages.removeContext).click({ timeout: UI_TIMEOUT_MS });
      await expectNote({ context: null, designUrl: NEW_DESIGN });
      await keyDetailsButton(page, detailsMessages.removeDesignUrl).click();
      await expectNote({ context: null, designUrl: null });
      await openAs("translator");
      await expectInDetails(page, uiText(contextMessages.notSearched));
      expect(await page.getByText("A fee on the invoice.").count()).toBe(0);
      expect(await link.count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.note.list
  it(
    "shows under the source of every string that has one, once the translator turns notes on",
    async () => {
      const { page, admin } = await signInAdmin();
      const noted = unique("Charge");
      const other = unique("Balance");
      const plain = unique("Credit");
      const { project, file } = await provisionEditorFixture(admin, [
        { key: "noted", sourceText: noted },
        { key: "other", sourceText: other },
        { key: "plain", sourceText: plain },
      ]);
      const notes = page.locator('[data-segment-row] [data-slot="context-note"]');
      const noteOf = (text: string) => editorRow(page, text).locator('[data-slot="context-note"]');
      const showNotes = async () => {
        await page
          .getByRole("button", { name: uiText(viewMenuMessages.triggerAria), exact: true })
          .click({ timeout: UI_TIMEOUT_MS });
        await page
          .getByRole("switch", { name: uiText(contentEditorRowSizeMessages.contextNotes) })
          .click();
        await page.keyboard.press("Escape");
      };

      await openContentEditor(page, project, file.sourcePath);
      await showNotes();
      await writeContextNote(page, editorRow(page, noted), "A fee, not electricity.");
      // The list gets the new note without a reload.
      await noteOf(noted).getByText("A fee, not electricity.").waitFor({ timeout: UI_TIMEOUT_MS });
      await writeContextNote(page, editorRow(page, other), "Money left on the card.");
      await vi.waitFor(
        async () =>
          expect((await readStringNote(project.projectId, "other"))?.context).toBe(
            "Money left on the card.",
          ),
        SAVED,
      );

      // The choice is kept in the browser, so the translator starts without it.
      await page.evaluate(
        (key) => localStorage.removeItem(key),
        CONTENT_EDITOR_CONTEXT_NOTES_STORAGE_KEY,
      );
      await signInMember(page, admin, "translator");
      await openContentEditor(page, project, file.sourcePath);
      await editorRow(page, plain).waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await notes.count()).toBe(0);
      await showNotes();
      await noteOf(noted).getByText("A fee, not electricity.").waitFor({ timeout: UI_TIMEOUT_MS });
      await noteOf(other).getByText("Money left on the card.").waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await notes.count()).toBe(2);

      await page.reload();
      await noteOf(noted).waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await notes.count()).toBe(2);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.note.ai
  it(
    "goes to the AI that translates it, but not a note that was removed or a search that found nothing",
    async () => {
      const { page, admin } = await signInAdmin();
      const noted = unique("Charge");
      const cleared = unique("Balance");
      const inCode = unique("Basket total");
      const missing = unique("Loyalty tier");
      const strings: SeededString[] = [
        { key: "noted", sourceText: noted },
        { key: "cleared", sourceText: cleared },
        { key: "code", sourceText: inCode },
        { key: "missing", sourceText: missing },
      ];
      const { project, file } = await provisionEditorFixture(admin, strings);
      const repository = await connectRepository(page, admin, {
        "src/cart.tsx": `export const title = "${inCode}";\n`,
      });
      await linkRepository(page, project, repository);

      await openContentEditor(page, project, file.sourcePath);
      await writeContextNote(page, editorRow(page, noted), "A fee on the invoice.");
      await writeContextNote(page, editorRow(page, cleared), "Money left on the card.");
      await keyDetailsButton(page, noteMessages.removeContext).click({ timeout: UI_TIMEOUT_MS });
      await vi.waitFor(async () => {
        expect((await readStringNote(project.projectId, "noted"))?.context).toBe(
          "A fee on the invoice.",
        );
        expect((await readStringNote(project.projectId, "cleared"))?.context).toBeNull();
      }, SAVED);
      for (const text of [inCode, missing]) {
        await openKeyDetails(page, text);
        await pressFindContext(page);
        await expectSearched(page);
      }

      await tickAllLoaded(page);
      await startAiTranslation(page, { all: [FRENCH], wanted: [FRENCH] });
      await vi.waitFor(async () => {
        expect(Object.keys(await readTranslations(project.projectId, FRENCH)).toSorted()).toEqual(
          strings.map(({ key }) => key).toSorted(),
        );
      }, BACKGROUND_WORK);

      expect(await aiRequestsWithText(noted, "A fee on the invoice.")).not.toEqual([]);
      expect(await aiRequestsWithText(cleared)).not.toEqual([]);
      expect(await aiRequestsWithText(cleared, "Money left on the card.")).toEqual([]);
      // Only the finished answers have these words, never the search itself.
      expect(await aiRequestsWithText(inCode, "Number of places that use it: 1.")).not.toEqual([]);
      // The editor's own suggestion gets what the panel shows, so only that request may have it.
      const nothingFound = [missing, "Searched every file for"] as const;
      expect(await aiRequestsWithText(...nothingFound)).toEqual(
        await aiRequestsWithText(...nothingFound, "Reviewer display locale"),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.note.upload
  it(
    "keeps a note that a person wrote or removed when the source file is uploaded again",
    async () => {
      const { page, admin } = await signInAdmin();
      const project = await provisionNativeProjectFixture(admin, "Notes E2E");
      const { projectId } = project;
      const upload = async (version: string) => {
        const strings = {
          charge: "Charge",
          balance: "Balance",
          credit: "Credit",
        };
        const content = Object.fromEntries(
          Object.entries(strings).flatMap(([key, text]) => [
            [key, `${text} ${version}`],
            [`@${key}`, { description: `${version} note of the file` }],
          ]),
        );
        await waitForImport(projectId, "app_en.arb", undefined, async () => {
          await gotoFilesPage(page, project);
          await pickUploadFile(page, {
            name: "app_en.arb",
            mimeType: "application/json",
            content: JSON.stringify({ "@@locale": "en", ...content }, null, 2),
          });
          await uploadPickedFile(page, "app_en.arb");
        });
      };
      const notes = async () =>
        Promise.all(
          ["charge", "balance", "credit"].map(
            async (key) => (await readStringNote(projectId, key))?.context,
          ),
        );

      await upload("First");
      expect(await notes()).toEqual(Array(3).fill("First note of the file"));
      await openContentEditor(page, project, "app_en.arb");
      await openKeyDetails(page, "Charge First");
      await editContextNote(page, "A fee on the invoice.");
      await openKeyDetails(page, "Balance First");
      await keyDetailsButton(page, noteMessages.removeContext).click({ timeout: UI_TIMEOUT_MS });
      const edited = ["A fee on the invoice.", null];
      await vi.waitFor(
        async () => expect(await notes()).toEqual([...edited, "First note of the file"]),
        SAVED,
      );

      await upload("Second");
      expect(await notes()).toEqual([...edited, "Second note of the file"]);
      await signInMember(page, admin, "translator");
      await openContentEditor(page, project, "app_en.arb");
      await openKeyDetails(page, "Charge Second");
      await expectInDetails(page, "A fee on the invoice.");
    },
    TEST_TIMEOUT_MS,
  );
});
