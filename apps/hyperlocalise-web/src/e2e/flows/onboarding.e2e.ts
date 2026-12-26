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
import { and, count, eq, inArray } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { onboardingWizardMessages } from "@/app/auth/onboarding/_components/onboarding-wizard.messages";
import { workspaceSetupMessages } from "@/app/auth/setup/[organizationSlug]/_components/workspace-setup.messages";
import { db, schema } from "@/lib/database/client";
import { commonLocaleDisplayNameMessages } from "@/lib/i18n/locale-display-names.messages";

import { e2eUrl, organizationDashboardPath } from "../constants";
import {
  captureOnboardingWorkspace,
  getE2ePage,
  loginAsIdentity,
  loginForOnboarding,
  provisionWorkspaceIdentity,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { uiText } from "../helpers/ui-text";

const STEP_TIMEOUT_MS = 30_000;
// Glossary and memory imports finish on the import workers, after setup moves on.
const IMPORT_TIMEOUT_MS = 90_000;
const IMPORT_POLL_MS = 2_000;

const GLOSSARY_CSV = [
  "conceptId,locale,term",
  "c1,en-US,sign in",
  "c1,es-ES,iniciar sesión",
  "c2,en-US,workspace",
  "c2,es-ES,espacio de trabajo",
].join("\n");

// An unclosed quote: the parser can't read a single concept from it.
const BROKEN_GLOSSARY_CSV = 'conceptId,locale,term\nc1,en-US,"sign in\nc1,es-ES,iniciar';

const MEMORY_CSV = [
  "source_locale,target_locale,source_text,target_text",
  "en-US,es-ES,Welcome back,Bienvenido de nuevo",
  "en-US,es-ES,Save changes,Guardar cambios",
].join("\n");

function csvFile(name: string, content: string) {
  return { name, mimeType: "text/csv", buffer: Buffer.from(content) };
}

async function waitForStep(page: Page, title: string) {
  await page.getByText(title).first().waitFor({ state: "visible", timeout: STEP_TIMEOUT_MS });
}

async function expectStillOn(page: Page, title: string) {
  await waitForSettledPage(page);
  await page.getByText(title).first().waitFor({ state: "visible" });
}

async function signInFresh(page: Page) {
  await page.context().clearCookies();
  return loginForOnboarding(page);
}

async function createWorkspace(page: Page, identity: EmulatorIdentity, workspaceName: string) {
  await page
    .getByRole("heading", { name: uiText(onboardingWizardMessages.title) })
    .waitFor({ state: "visible" });
  await page.getByLabel(uiText(onboardingWizardMessages.workspaceNameLabel)).fill(workspaceName);
  await page
    .getByRole("button", { name: uiText(onboardingWizardMessages.createWorkspace) })
    .click();

  // go-svc creates it, then select-organization marks it active and opens setup.
  await page.waitForURL((url) => url.pathname.startsWith("/auth/setup/"), {
    timeout: STEP_TIMEOUT_MS,
  });
  await waitForStep(page, uiText(workspaceSetupMessages.projectTitle));
  await captureOnboardingWorkspace(identity);
  expect(new URL(page.url()).pathname).toBe(`/auth/setup/${identity.organizationSlug}`);
}

async function addTargetLanguage(page: Page, search: string, option: string) {
  const targets = page.getByRole("combobox", {
    name: uiText(workspaceSetupMessages.targetLanguagesLabel),
  });
  await targets.click();
  await targets.fill(search);
  await page.getByRole("option", { name: option }).click();
  await page.keyboard.press("Escape");
}

async function createProject(page: Page, projectName: string) {
  await page.getByLabel(uiText(workspaceSetupMessages.projectNameLabel)).fill(projectName);
  await page
    .getByRole("button", {
      name: uiText(workspaceSetupMessages.addLocale, {
        language: uiText(commonLocaleDisplayNameMessages.es_ES),
      }),
    })
    .click();
  await addTargetLanguage(
    page,
    uiText(commonLocaleDisplayNameMessages.ja_JP),
    uiText(commonLocaleDisplayNameMessages.ja_JP),
  );
  await page.getByRole("button", { name: uiText(workspaceSetupMessages.createProject) }).click();
  await waitForStep(page, uiText(workspaceSetupMessages.contentTitle, { project: projectName }));
}

async function skipContent(page: Page) {
  await page.getByRole("button", { name: uiText(workspaceSetupMessages.continue) }).click();
  await waitForStep(page, uiText(workspaceSetupMessages.knowledgeTitle));
}

async function waitForDashboard(page: Page, identity: EmulatorIdentity) {
  await page.waitForURL(
    (url) => url.pathname === organizationDashboardPath(identity.organizationSlug),
    { timeout: STEP_TIMEOUT_MS },
  );
  await page.getByTestId("page-dashboard").waitFor({ state: "visible" });
}

async function organizationId(identity: EmulatorIdentity) {
  const [organization] = await db
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, identity.organizationSlug))
    .limit(1);
  if (!organization) throw new Error(`No organization with slug ${identity.organizationSlug}`);
  return organization.id;
}

async function projectsIn(identity: EmulatorIdentity) {
  return db
    .select({
      id: schema.projects.id,
      name: schema.projects.name,
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(eq(schema.projects.organizationId, await organizationId(identity)));
}

async function projectGlossaries(projectId: string) {
  return db
    .select({ id: schema.glossaries.id, name: schema.glossaries.name })
    .from(schema.projectGlossaries)
    .innerJoin(schema.glossaries, eq(schema.glossaries.id, schema.projectGlossaries.glossaryId))
    .where(eq(schema.projectGlossaries.projectId, projectId));
}

async function glossaryTermCount(glossaryId: string) {
  const [row] = await db
    .select({ value: count() })
    .from(schema.glossaryTerms)
    .where(eq(schema.glossaryTerms.glossaryId, glossaryId));
  return row?.value ?? 0;
}

async function memoryEntryCount(memoryId: string) {
  const [row] = await db
    .select({ value: count() })
    .from(schema.memoryEntries)
    .where(eq(schema.memoryEntries.memoryId, memoryId));
  return row?.value ?? 0;
}

async function finishedGlossaryImports(glossaryId: string) {
  return db
    .select({ status: schema.glossaryImportRuns.status })
    .from(schema.glossaryImportRuns)
    .where(
      and(
        eq(schema.glossaryImportRuns.glossaryId, glossaryId),
        eq(schema.glossaryImportRuns.operation, "import"),
        inArray(schema.glossaryImportRuns.status, ["completed", "failed"]),
      ),
    );
}

describe("onboarding", () => {
  useE2eBrowser();

  // @journey people.setup.closed
  it("sends a signed-out visit to setup to sign-in", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    await page.goto(e2eUrl("/auth/setup/any-workspace"), { waitUntil: "domcontentloaded" });
    await page
      .locator('input[name="email"]')
      .waitFor({ state: "visible", timeout: STEP_TIMEOUT_MS });
  });

  // @journey people.setup
  // @journey people.setup.content
  it("creates a workspace and sets it up: project, file, glossary, memory and an invite", async () => {
    const page = getE2ePage();
    const stamp = Date.now();
    const projectName = `E2E Website ${stamp}`;

    const identity = await signInFresh(page);
    await createWorkspace(page, identity, `E2E Workspace ${stamp}`);
    await createProject(page, projectName);

    await page.locator('input[type="file"][accept*=".json"]').setInputFiles({
      name: "app.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ "nav.home": "Home", "nav.settings": "Settings" })),
    });
    await page
      .getByRole("button", { name: uiText(workspaceSetupMessages.uploadAndContinue) })
      .click();
    await waitForStep(page, uiText(workspaceSetupMessages.knowledgeTitle));

    await page
      .locator('input[type="file"][accept*=".tbx"]')
      .setInputFiles(csvFile("brand-terms.csv", GLOSSARY_CSV));
    await page
      .locator('input[type="file"][accept*=".tmx"]')
      .setInputFiles(csvFile("website-memory.csv", MEMORY_CSV));
    await page
      .getByRole("button", { name: uiText(workspaceSetupMessages.importAndContinue) })
      .click();
    await waitForStep(page, uiText(workspaceSetupMessages.teamTitle));

    await page
      .getByLabel(uiText(workspaceSetupMessages.inviteEmailLabel))
      .fill(`e2e-invitee-${stamp}@example.com`);
    await page
      .getByRole("button", { name: uiText(workspaceSetupMessages.addInvite), exact: true })
      .click();
    await page
      .getByRole("button", { name: uiText(workspaceSetupMessages.sendInvites, { count: 1 }) })
      .click();
    await waitForStep(page, uiText(workspaceSetupMessages.doneTitle));

    await page
      .getByText(uiText(workspaceSetupMessages.activityFiles, { count: 1 }))
      .waitFor({ state: "visible" });
    await page
      .getByText(uiText(workspaceSetupMessages.activityGlossary))
      .waitFor({ state: "visible" });
    await page
      .getByText(uiText(workspaceSetupMessages.activityMemory))
      .waitFor({ state: "visible" });
    await page
      .getByText(uiText(workspaceSetupMessages.activityInvites, { count: 1 }))
      .waitFor({ state: "visible" });

    const [project, ...others] = await projectsIn(identity);
    expect(others).toEqual([]);
    expect(project).toMatchObject({ name: projectName, sourceLocale: "en-US" });
    expect(project?.targetLocales).toEqual(expect.arrayContaining(["es-ES", "ja-JP"]));

    const glossaries = await projectGlossaries(project!.id);
    expect(glossaries.map((glossary) => glossary.name)).toEqual(["brand-terms"]);
    await expect
      .poll(() => glossaryTermCount(glossaries[0]!.id), {
        timeout: IMPORT_TIMEOUT_MS,
        interval: IMPORT_POLL_MS,
      })
      .toBe(4);

    const memories = await db
      .select({ id: schema.memories.id, name: schema.memories.name })
      .from(schema.projectMemories)
      .innerJoin(schema.memories, eq(schema.memories.id, schema.projectMemories.memoryId))
      .where(eq(schema.projectMemories.projectId, project!.id));
    // A new project also gets a memory of its own, named after it.
    expect(memories.map((memory) => memory.name).sort()).toEqual(
      [projectName, "website-memory"].sort(),
    );
    const importedMemory = memories.find((memory) => memory.name === "website-memory");
    await expect
      .poll(() => memoryEntryCount(importedMemory!.id), {
        timeout: IMPORT_TIMEOUT_MS,
        interval: IMPORT_POLL_MS,
      })
      .toBe(2);

    await page.getByText(uiText(workspaceSetupMessages.goToDashboard), { exact: true }).click();
    await waitForDashboard(page, identity);
  }, 240_000);

  // @journey people.setup.skip
  it("skips the optional steps and does not run setup again", async () => {
    const page = getE2ePage();
    const stamp = Date.now();

    const identity = await signInFresh(page);
    await createWorkspace(page, identity, `E2E Skip Workspace ${stamp}`);
    await createProject(page, `E2E Skip Project ${stamp}`);

    // A reload after the project step must not start over and create a second project.
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForDashboard(page, identity);
    await page.goto(e2eUrl(`/auth/setup/${identity.organizationSlug}`), {
      waitUntil: "domcontentloaded",
    });
    await waitForDashboard(page, identity);
    expect(await projectsIn(identity)).toHaveLength(1);
  }, 180_000);

  // @journey people.setup.refused
  it("rejects a bad workspace name without creating a workspace", async () => {
    const page = getE2ePage();
    const identity = await signInFresh(page);
    await page
      .getByRole("heading", { name: uiText(onboardingWizardMessages.title) })
      .waitFor({ state: "visible" });
    const name = page.getByLabel(uiText(onboardingWizardMessages.workspaceNameLabel));
    const create = page.getByRole("button", {
      name: uiText(onboardingWizardMessages.createWorkspace),
    });

    await name.fill("a");
    await create.click();
    await page
      .getByText(uiText(onboardingWizardMessages.nameTooShort))
      .waitFor({ state: "visible" });

    await name.fill("Test workspace");
    await create.click();
    await page
      .getByText(uiText(onboardingWizardMessages.nameBlocked))
      .waitFor({ state: "visible" });

    await waitForSettledPage(page);
    expect(new URL(page.url()).pathname).toBe("/auth/onboarding");
    await captureOnboardingWorkspace(identity);
    expect(identity.workosOrganizationId).toBeFalsy();
  }, 120_000);

  // @journey people.setup.refused
  it("keeps the project step until the project has a name and a language", async () => {
    const page = getE2ePage();
    const stamp = Date.now();
    const identity = await signInFresh(page);
    await createWorkspace(page, identity, `E2E Project Errors ${stamp}`);
    const create = page.getByRole("button", { name: uiText(workspaceSetupMessages.createProject) });

    await create.click();
    await page
      .getByText(uiText(workspaceSetupMessages.projectNameRequired))
      .waitFor({ state: "visible" });
    await page
      .getByText(uiText(workspaceSetupMessages.targetLocalesRequired))
      .waitFor({ state: "visible" });

    // The source language is never offered as a target.
    const sourceLanguage = uiText(commonLocaleDisplayNameMessages.en_US);
    const targets = page.getByRole("combobox", {
      name: uiText(workspaceSetupMessages.targetLanguagesLabel),
    });
    await targets.click();
    await targets.fill(sourceLanguage);
    await page
      .getByText(uiText(workspaceSetupMessages.noMatchingLanguages))
      .waitFor({ state: "visible" });
    expect(await page.getByRole("option", { name: sourceLanguage }).count()).toBe(0);
    await page.keyboard.press("Escape");

    await page
      .getByLabel(uiText(workspaceSetupMessages.projectNameLabel))
      .fill(`E2E Project ${stamp}`);
    await create.click();
    await page
      .getByText(uiText(workspaceSetupMessages.targetLocalesRequired))
      .waitFor({ state: "visible" });
    await expectStillOn(page, uiText(workspaceSetupMessages.projectTitle));
    expect(await projectsIn(identity)).toEqual([]);

    // A typed locale code that isn't listed can still be added.
    await addTargetLanguage(
      page,
      "pt-AO",
      uiText(workspaceSetupMessages.addLocaleCode, { code: "pt-AO" }),
    );
    await create.click();
    await waitForStep(
      page,
      uiText(workspaceSetupMessages.contentTitle, { project: `E2E Project ${stamp}` }),
    );
    const [project] = await projectsIn(identity);
    expect(project?.targetLocales).toEqual(["pt-AO"]);
  }, 180_000);

  // @journey people.setup.refused
  it("refuses a wrong file type and starts a broken glossary that then fails", async () => {
    const page = getE2ePage();
    const stamp = Date.now();
    const identity = await signInFresh(page);
    await createWorkspace(page, identity, `E2E Glossary Errors ${stamp}`);
    await createProject(page, `E2E Glossary Project ${stamp}`);
    await skipContent(page);
    const glossaryInput = page.locator('input[type="file"][accept*=".tbx"]');

    await glossaryInput.setInputFiles({
      name: "terms.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.7"),
    });
    await page
      .getByText(uiText(workspaceSetupMessages.glossaryFileUnsupported))
      .waitFor({ state: "visible" });
    await expectStillOn(page, uiText(workspaceSetupMessages.knowledgeTitle));
    expect(await projectGlossaries((await projectsIn(identity))[0]!.id)).toEqual([]);

    // The file is only read on the import worker, so setup can't know yet that it fails.
    await glossaryInput.setInputFiles(csvFile("broken-terms.csv", BROKEN_GLOSSARY_CSV));
    await page
      .getByRole("button", { name: uiText(workspaceSetupMessages.importAndContinue) })
      .click();
    await waitForStep(page, uiText(workspaceSetupMessages.teamTitle));

    await page.getByRole("button", { name: uiText(workspaceSetupMessages.back) }).click();
    await waitForStep(page, uiText(workspaceSetupMessages.knowledgeTitle));
    await page
      .getByText(uiText(workspaceSetupMessages.imported))
      .first()
      .waitFor({ state: "visible" });

    const [glossary] = await projectGlossaries((await projectsIn(identity))[0]!.id);
    expect(glossary?.name).toBe("broken-terms");
    await expect
      .poll(async () => (await finishedGlossaryImports(glossary!.id)).length, {
        timeout: IMPORT_TIMEOUT_MS,
        interval: IMPORT_POLL_MS,
      })
      .toBe(1);
    expect(await glossaryTermCount(glossary!.id)).toBe(0);
  }, 240_000);

  // @journey people.setup.refused
  it("keeps the team step when an invite is invalid or fails", async () => {
    const page = getE2ePage();
    const stamp = Date.now();
    const identity = await signInFresh(page);
    await createWorkspace(page, identity, `E2E Invite Errors ${stamp}`);
    await createProject(page, `E2E Invite Project ${stamp}`);
    await skipContent(page);
    await page.getByRole("button", { name: uiText(workspaceSetupMessages.continue) }).click();
    await waitForStep(page, uiText(workspaceSetupMessages.teamTitle));

    const email = page.getByLabel(uiText(workspaceSetupMessages.inviteEmailLabel));
    const add = page.getByRole("button", {
      name: uiText(workspaceSetupMessages.addInvite),
      exact: true,
    });

    // The browser accepts an address without a top-level domain; the app does not.
    await email.fill("someone@example");
    await add.click();
    await page
      .getByText(uiText(workspaceSetupMessages.inviteEmailInvalid))
      .waitFor({ state: "visible" });

    // Inviting yourself: you are already a member, so go-svc refuses it.
    await email.fill(identity.email);
    await add.click();
    await email.fill(identity.email.toUpperCase());
    await add.click();
    await page
      .getByText(uiText(workspaceSetupMessages.inviteEmailDuplicate))
      .waitFor({ state: "visible" });

    await page
      .getByRole("button", { name: uiText(workspaceSetupMessages.sendInvites, { count: 1 }) })
      .click();
    await page.getByRole("alert").first().waitFor({ state: "visible", timeout: STEP_TIMEOUT_MS });
    await expectStillOn(page, uiText(workspaceSetupMessages.teamTitle));
    expect(
      await page.getByText(uiText(workspaceSetupMessages.inviteSent), { exact: true }).count(),
    ).toBe(0);

    await page.getByRole("button", { name: uiText(workspaceSetupMessages.skipForNow) }).click();
    await waitForStep(page, uiText(workspaceSetupMessages.doneTitle));
    expect(
      await page.getByText(uiText(workspaceSetupMessages.activityInvites, { count: 1 })).count(),
    ).toBe(0);
  }, 180_000);

  // @journey people.setup.closed
  it("keeps setup out of reach without access or the right role", async () => {
    const page = getE2ePage();
    const other = await provisionWorkspaceIdentity();

    // Someone who can't create projects goes straight to their dashboard.
    await page.context().clearCookies();
    const translator = await provisionWorkspaceIdentity("translator");
    await loginAsIdentity(page, translator);
    await page.goto(e2eUrl(`/auth/setup/${translator.organizationSlug}`), {
      waitUntil: "domcontentloaded",
    });
    await waitForDashboard(page, translator);

    // Another workspace's setup is never shown to a non-member.
    await page.goto(e2eUrl(`/auth/setup/${other.organizationSlug}`), {
      waitUntil: "domcontentloaded",
    });
    await page.waitForURL((url) => !url.pathname.startsWith("/auth/setup/"), {
      timeout: STEP_TIMEOUT_MS,
    });
    await waitForSettledPage(page);
    expect(await page.locator("body").innerText()).not.toContain(other.organizationName);
  }, 180_000);
});
