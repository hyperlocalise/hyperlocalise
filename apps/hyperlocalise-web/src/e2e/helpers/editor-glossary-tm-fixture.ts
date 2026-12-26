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
import type { Locator, Page, Request, Route } from "playwright";
import { expect, vi } from "vite-plus/test";

import { contentEditorTmSearchMessages } from "@/packages/content-editor/reusing-translations/tm-search.messages";
import { contentEditorTargetEditorMessages } from "../../packages/content-editor/writing-translations/translation-field.messages";
import { glossaryConceptCardMessages } from "../../packages/content-editor/using-glossaries/glossary-concept-card.messages";
import { glossaryGuidanceMessages } from "../../packages/content-editor/using-glossaries/glossary-guidance.messages";
import { CONTENT_EDITOR_WORKSPACE_ID } from "@/components/content-editor/workspace/content-editor-workspace-dom";
import { contentEditorViewTitleMessages } from "@/packages/content-editor/arranging-panels/panels.messages";
import { matchScoreMessages } from "@/components/ui/match-score.messages";
import { db, schema } from "@/lib/database/client";

import { attachGlossary } from "./glossary-access-fixture";
import { seedConcept, type SeedConceptTerm } from "./glossary-concept-fixture";
import {
  attachMemory,
  createTeam,
  seedGlossary,
  seedMemory,
  seedMemoryEntries,
  setProjectTeam,
} from "./library-fixture";
import { escapeRegExp, uiPattern, uiText } from "./ui-text";

const WORKSPACE = `#${CONTENT_EDITOR_WORKSPACE_ID}`;
const UI_TIMEOUT_MS = 30_000;
/** Time for a lookup, a check or a reload in the editor to show. */
export const SHOWN = { timeout: UI_TIMEOUT_MS, interval: 250 };
/** The path the editor posts a string's glossary and TM lookup to. */
const CONCORDANCE_PATH = "/files/detail/cat/concordance";
/** The path the editor saves a translation to. */
const SAVE_PATH = "/files/detail/cat/translations";

type ProjectRef = { organizationId: string; projectId: string };

/** A concept to seed: its primary term, its terms, each with its own status, and what it says. */
export type EditorConcept = {
  primaryTerm: string;
  definition?: string;
  note?: string;
  terms: SeedConceptTerm[];
};

// ---------------------------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------------------------

/** The team a project belongs to. */
export async function projectTeamId(projectId: string) {
  const [project] = await db
    .select({ teamId: schema.projects.teamId })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId));
  if (!project?.teamId) {
    throw new Error(`Project ${projectId} has no team`);
  }
  return project.teamId;
}

/**
 * Moves the project into a new named team with these people in it, and returns the team. The
 * editor offers Add concept only for teams other than the workspace's default team, which it hides.
 */
export async function seedNamedProjectTeam(project: ProjectRef, memberUserIds: readonly string[]) {
  const teamId = await createTeam(project.organizationId, "Checkout team");
  await setProjectTeam(project.projectId, teamId);
  await addTeamMembers(teamId, memberUserIds);
  return teamId;
}

/** Adds people to a team, leaving their other teams as they are. */
export async function addTeamMembers(teamId: string, userIds: readonly string[]) {
  if (userIds.length === 0) {
    return;
  }
  await db
    .insert(schema.teamMemberships)
    .values(userIds.map((userId) => ({ teamId, userId, role: "member" as const })))
    .onConflictDoNothing();
}

/**
 * Adds a native en-US glossary with these concepts and attaches it to the project. Pass a team to
 * make it that team's glossary, which the editor's Add concept adds to.
 */
export async function seedEditorGlossary(
  project: ProjectRef,
  concepts: readonly EditorConcept[],
  options: { teamId?: string; name?: string } = {},
) {
  const glossary = await seedGlossary(project.organizationId, {
    name: options.name,
    teamId: options.teamId,
  });
  await attachGlossary(project, glossary.id);
  const conceptIds: string[] = [];
  for (const concept of concepts) {
    conceptIds.push(await seedConcept(glossary.id, concept));
  }
  return { ...glossary, conceptIds };
}

/**
 * Adds a native memory with these approved en-US → fr-FR entries, translation by source text,
 * and attaches it to the project: read-only unless `writable`.
 */
export async function seedEditorMemory(
  project: ProjectRef,
  entries: Record<string, string>,
  options: { writable?: boolean; name?: string } = {},
) {
  const memory = await seedMemory(project.organizationId, options.name);
  if (Object.keys(entries).length > 0) {
    await seedMemoryEntries(memory.id, entries);
  }
  await attachMemory(project, memory.id, { writable: options.writable ?? false });
  return memory;
}

// ---------------------------------------------------------------------------------------------
// The editor's tool panels
// ---------------------------------------------------------------------------------------------

/** The right-hand tools these tests read. */
export type EditorTool = "tm" | "glossary" | "qa";

const TOOL_TITLES = {
  tm: contentEditorViewTitleMessages.tm,
  glossary: contentEditorViewTitleMessages.glossary,
  qa: contentEditorViewTitleMessages.qa,
} as const;

function toolTab(page: Page, tool: EditorTool) {
  return page.locator(WORKSPACE).getByRole("tab", { name: uiPattern(TOOL_TITLES[tool]) });
}

/**
 * Opens a tool's tab. The editor remembers open tabs, and a click on the tab that is already open
 * tucks it into its rail, so it clicks only a tab that is not open.
 */
export async function openEditorTool(page: Page, tool: EditorTool) {
  const tab = toolTab(page, tool).first();
  await tab.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  const isOpen = await tab.evaluate(
    (element) =>
      element.hasAttribute("data-tab-selected") &&
      !element.closest("[data-tabset-id]")?.hasAttribute("data-tabset-collapsed"),
  );
  if (!isOpen) {
    await tab.click({ timeout: UI_TIMEOUT_MS });
  }
}

/** The panel that holds a tool's tab and its content. */
export function toolPanel(page: Page, tool: EditorTool) {
  return page
    .locator(`${WORKSPACE} [data-tabset-id]`)
    .filter({ has: page.locator(`[data-tab][data-tab-id="${tool}"]`) });
}

// ---------------------------------------------------------------------------------------------
// Glossary
// ---------------------------------------------------------------------------------------------

/** The docked glossary guidance of the Glossary tab. */
export function glossaryGuidance(page: Page) {
  return page.getByRole("region", {
    name: uiText(glossaryGuidanceMessages.glossaryGuidance),
    exact: true,
  });
}

/** A concept's card in the glossary guidance, by its primary term. */
export function conceptCard(page: Page, primaryTerm: string) {
  return glossaryGuidance(page)
    .getByRole("article")
    .filter({ has: page.getByText(primaryTerm, { exact: true }) });
}

/**
 * The visible row of one term in an open concept card, with its status badge. Each row is the
 * innermost box holding both the term's text and a copy button, so its badge is the term's own.
 */
export function conceptTermRow(card: Locator, term: string) {
  return card
    .locator("div")
    .filter({ visible: true })
    .filter({ has: card.page().getByText(term, { exact: true }) })
    .filter({
      has: card.page().getByRole("button", {
        name: uiText(glossaryConceptCardMessages.copyGlossaryTerm),
        exact: true,
      }),
    })
    .last();
}

/** Waits until a concept card shows a term with this status badge. */
export async function expectTermStatus(card: Locator, term: string, status: string) {
  await conceptTermRow(card, term)
    .getByText(status, { exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

// ---------------------------------------------------------------------------------------------
// QA checks
// ---------------------------------------------------------------------------------------------

/** The QA tab's checks on the open string. */
export function qaChecks(page: Page) {
  return page.locator(`${WORKSPACE} [data-qa-details]`);
}

/** A check's whole label or message. A label comes after its status, which only screen readers get. */
function qaCheckText(page: Page, text: string) {
  return qaChecks(page).getByText(new RegExp(`(?:^|\\s)${escapeRegExp(text)}$`));
}

/** Waits until the QA tab shows a check with this text, its label or its message. */
export async function expectQaCheck(page: Page, text: string) {
  await qaCheckText(page, text).first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** How many checks with this text the QA tab shows now. */
export function countQaChecks(page: Page, text: string) {
  return qaCheckText(page, text).count();
}

// ---------------------------------------------------------------------------------------------
// Translation memory
// ---------------------------------------------------------------------------------------------

/** A match in the TM tab, by its translation. */
export function tmMatch(page: Page, targetText: string) {
  return toolPanel(page, "tm").getByRole("listitem").filter({ hasText: targetText });
}

/** Waits until the TM tab lists a match with this translation, and returns it. */
export async function waitForTmMatch(page: Page, targetText: string) {
  const match = tmMatch(page, targetText).first();
  await match.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return match;
}

/** A match's quality chip, such as `100%`. */
export function matchPercent(match: Locator, percent: number) {
  return match.getByText(uiText(matchScoreMessages.matchPercentShort, { matchPercent: percent }), {
    exact: true,
  });
}

/** The text of each item the TM tab lists, top to bottom. */
export function tmMatchTexts(page: Page) {
  return toolPanel(page, "tm").getByRole("listitem").allInnerTexts();
}

/** A result of the TM search, by its translation. */
export function tmSearchResult(page: Page, targetText: string) {
  return toolPanel(page, "tm").getByTestId("tm-search-result").filter({ hasText: targetText });
}

/**
 * Asks for a TM search with Mod+Shift+F from wherever the focus is, waits for the search box to
 * take the focus, then searches for this phrase.
 */
export async function searchTranslationMemory(page: Page, phrase: string) {
  await page.keyboard.press("ControlOrMeta+Shift+KeyF");
  const box = page
    .getByRole("searchbox", { name: uiText(contentEditorTmSearchMessages.inputLabel), exact: true })
    .filter({ visible: true })
    .first();
  await vi.waitFor(
    async () =>
      expect(await box.evaluate((element) => element === document.activeElement)).toBe(true),
    SHOWN,
  );
  await box.fill(phrase);
  await box.press("Enter");
}

// ---------------------------------------------------------------------------------------------
// The grid row's translation
// ---------------------------------------------------------------------------------------------

/** The translation box of an open grid row. */
export function targetBox(row: Locator) {
  return row.getByRole("textbox", {
    name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
  });
}

/** The text in an open row's translation box. */
export async function targetText(row: Locator) {
  return (await targetBox(row).innerText()).replace(/\n$/, "");
}

// ---------------------------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------------------------

/** Whether a request is the editor's glossary and TM lookup for one string. */
function isConcordance(url: URL) {
  return url.pathname.endsWith(CONCORDANCE_PATH);
}

/**
 * Makes every glossary and TM lookup of the editor fail with a 503 and this message, as a TM
 * service that is down would. Call `stop` once the test no longer needs it.
 */
export async function failConcordance(page: Page, message: string) {
  let failed = 0;
  const handler = async (route: Route) => {
    const request = route.request();
    if (request.method() !== "POST") {
      await route.fallback();
      return;
    }
    failed += 1;
    const origin = (await request.headerValue("origin")) ?? "*";
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      headers: { "access-control-allow-origin": origin },
      body: JSON.stringify({ error: "concordance_unavailable", message }),
    });
  };
  await page.route(isConcordance, handler);
  return { failedCount: () => failed, stop: () => page.unroute(isConcordance, handler) };
}

/** Records every translation save the page sends from now on, including those a route answers. */
export function recordTranslationSaves(page: Page) {
  const saves: Request[] = [];
  const onRequest = (request: Request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname.endsWith(SAVE_PATH)) {
      saves.push(request);
    }
  };
  page.on("request", onRequest);
  return { saves, stop: () => page.off("request", onRequest) };
}
