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
import { and, count, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { organizationDashboardPath } from "../constants";
import {
  captureOnboardingWorkspace,
  getE2ePage,
  loginForOnboarding,
  useE2eBrowser,
} from "../fixtures/browser";

const STEP_TIMEOUT_MS = 30_000;
// Memory imports run on the import worker, after the setup screen moves on.
const MEMORY_IMPORT_TIMEOUT_MS = 90_000;

const GLOSSARY_CSV = [
  "conceptId,locale,term",
  "c1,en-US,sign in",
  "c1,es-ES,iniciar sesión",
  "c2,en-US,workspace",
  "c2,es-ES,espacio de trabajo",
].join("\n");

const MEMORY_CSV = [
  "source_locale,target_locale,source_text,target_text",
  "en-US,es-ES,Welcome back,Bienvenido de nuevo",
  "en-US,es-ES,Save changes,Guardar cambios",
].join("\n");

async function waitForStep(page: Page, title: string) {
  await page.getByText(title).first().waitFor({ state: "visible", timeout: STEP_TIMEOUT_MS });
}

async function createWorkspace(page: Page, workspaceName: string) {
  await page.getByRole("heading", { name: "Create your workspace" }).waitFor({ state: "visible" });
  await page.getByLabel("Workspace name").fill(workspaceName);
  await page.getByRole("button", { name: "Create workspace" }).click();

  // go-svc creates it, then select-organization marks it active and opens setup.
  await page.waitForURL((url) => url.pathname.startsWith("/auth/setup/"), {
    timeout: STEP_TIMEOUT_MS,
  });
  await waitForStep(page, "Create your first project.");
}

async function createProject(page: Page, projectName: string) {
  await page.getByLabel("Project name").fill(projectName);
  await page.getByRole("button", { name: "Add Spanish (Spain)" }).click();

  const targets = page.getByLabel("Translate into");
  await targets.click();
  await targets.fill("Japanese");
  await page.getByRole("option", { name: /Japanese \(Japan\)/ }).click();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Create project" }).click();
  await waitForStep(page, "Bring your terminology.");
}

async function findOrganizationId(slug: string) {
  const [organization] = await db
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, slug))
    .limit(1);
  if (!organization) throw new Error(`No organization with slug ${slug}`);
  return organization.id;
}

async function memoryEntryCount(memoryId: string) {
  const [row] = await db
    .select({ value: count() })
    .from(schema.memoryEntries)
    .where(eq(schema.memoryEntries.memoryId, memoryId));
  return row?.value ?? 0;
}

describe("onboarding", () => {
  useE2eBrowser();

  it("creates a workspace and sets it up: project, glossary, memory and an invite", async () => {
    const page = getE2ePage();
    const stamp = Date.now();
    const workspaceName = `E2E Workspace ${stamp}`;
    const projectName = `E2E Website ${stamp}`;
    const inviteEmail = `e2e-invitee-${stamp}@example.com`;

    const identity = await loginForOnboarding(page);
    await createWorkspace(page, workspaceName);
    await captureOnboardingWorkspace(identity);
    expect(new URL(page.url()).pathname).toBe(`/auth/setup/${identity.organizationSlug}`);

    await createProject(page, projectName);

    await page.locator('input[type="file"][accept*=".tbx"]').setInputFiles({
      name: "brand-terms.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(GLOSSARY_CSV),
    });
    await page.locator('input[type="file"][accept*=".tmx"]').setInputFiles({
      name: "website-memory.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(MEMORY_CSV),
    });
    await page.getByRole("button", { name: "Import and continue" }).click();
    await waitForStep(page, "Bring your team.");

    await page.getByLabel("Invite by email").fill(inviteEmail);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByRole("button", { name: "Send 1 invite" }).click();
    await waitForStep(page, "You're all set.");

    await page.getByText("Imported a glossary").waitFor({ state: "visible" });
    await page.getByText("Imported a translation memory").waitFor({ state: "visible" });
    await page.getByText("Invited 1 person").waitFor({ state: "visible" });

    const organizationId = await findOrganizationId(identity.organizationSlug);
    const [project] = await db
      .select({
        id: schema.projects.id,
        sourceLocale: schema.projects.sourceLocale,
        targetLocales: schema.projects.targetLocales,
      })
      .from(schema.projects)
      .where(
        and(
          eq(schema.projects.organizationId, organizationId),
          eq(schema.projects.name, projectName),
        ),
      );
    expect(project).toMatchObject({ sourceLocale: "en-US" });
    expect(project?.targetLocales).toEqual(expect.arrayContaining(["es-ES", "ja-JP"]));

    const glossaries = await db
      .select({ id: schema.glossaries.id, name: schema.glossaries.name })
      .from(schema.projectGlossaries)
      .innerJoin(schema.glossaries, eq(schema.glossaries.id, schema.projectGlossaries.glossaryId))
      .where(eq(schema.projectGlossaries.projectId, project!.id));
    expect(glossaries.map((glossary) => glossary.name)).toEqual(["brand-terms"]);
    const [terms] = await db
      .select({ value: count() })
      .from(schema.glossaryTerms)
      .where(eq(schema.glossaryTerms.glossaryId, glossaries[0]!.id));
    expect(terms?.value).toBe(4);

    const memories = await db
      .select({ id: schema.memories.id, name: schema.memories.name })
      .from(schema.projectMemories)
      .innerJoin(schema.memories, eq(schema.memories.id, schema.projectMemories.memoryId))
      .where(eq(schema.projectMemories.projectId, project!.id));
    expect(memories.map((memory) => memory.name)).toEqual(["website-memory"]);
    await expect
      .poll(() => memoryEntryCount(memories[0]!.id), {
        timeout: MEMORY_IMPORT_TIMEOUT_MS,
        interval: 2_000,
      })
      .toBe(2);

    await page.getByText("Go to dashboard", { exact: true }).click();
    await page.waitForURL(
      (url) => url.pathname === organizationDashboardPath(identity.organizationSlug),
      { timeout: STEP_TIMEOUT_MS },
    );
    await page.getByRole("heading", { name: "Overview" }).waitFor({ state: "visible" });
  }, 240_000);

  it("skips the optional steps and still lands on the dashboard", async () => {
    const page = getE2ePage();
    const stamp = Date.now();

    const identity = await loginForOnboarding(page);
    await createWorkspace(page, `E2E Skip Workspace ${stamp}`);
    await captureOnboardingWorkspace(identity);
    await createProject(page, `E2E Skip Project ${stamp}`);

    await page.getByRole("button", { name: "Skip for now" }).click();
    await waitForStep(page, "Bring your team.");
    await page.getByRole("button", { name: "Skip for now" }).click();
    await waitForStep(page, "You're all set.");
    expect(await page.getByText("Imported a glossary").count()).toBe(0);

    await page.getByText("Go to dashboard", { exact: true }).click();
    await page.getByRole("heading", { name: "Overview" }).waitFor({
      state: "visible",
      timeout: STEP_TIMEOUT_MS,
    });
  }, 180_000);
});
