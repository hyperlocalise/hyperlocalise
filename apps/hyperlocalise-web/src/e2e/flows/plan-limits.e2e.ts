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
 * What a plan includes of members, projects, automations and integrations: the app refuses one more
 * and says why, saves nothing, and accepts the same request once the workspace is on a larger plan.
 * The limits are those of docker/autumn-mock-e2e, not the real plans'. Choosing a plan on the Billing
 * page and the limits of the public API are in billing.e2e.ts.
 */

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationsNewPageContentMessages as newAutomationMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-new-page-content.messages";
import { integrationsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integrations-page-content.messages";
import { featureTeaserRegistry } from "@/components/feature-teaser/feature-teaser-registry";
import { db, schema } from "@/lib/database/client";
import { contentfulConnectionPanelMessages as contentfulMessages } from "@/packages/integrations/connecting-content-systems/contentful-connection-panel.messages";
import { projectDialogMessages } from "@/packages/projects/editing-projects/project-dialog.messages";
import { projectsPageViewMessages } from "@/packages/projects/tracking-projects/projects-page-view.messages";
import { inviteMemberDialogMessages } from "@/packages/workspace/managing-members/invite-member-dialog.messages";

import { e2eUrl, organizationPath, organizationProjectsPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openDialog,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { createAutomation, formButton, startNewAutomation } from "../helpers/automation-fixture";
import { setWorkspacePlan } from "../helpers/billing";
import { SAVED } from "../helpers/content-editor-fixture";
import {
  createSpace,
  readConnections as readContentfulConnections,
} from "../helpers/contentful-fixture";
import { createEmulatorWorkosClient } from "../helpers/emulator-client";
import { expectFailure } from "../helpers/failure-notice";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { memberRow, openInviteDialog, openMembersPage, readMembership } from "../helpers/members";
import { openIntegrations, serviceRow } from "../helpers/pipes-fixture";
import { uiText } from "../helpers/ui-text";
import { connectSite, createSite } from "../helpers/webflow-fixture";

const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;

/** The automations that Growth includes in the Autumn mock. Enterprise has no limit. */
const GROWTH_AUTOMATIONS = 50;

// The reasons come from go-svc and the web API, so there is no message to import.
const SEAT_LIMIT = "Seat limit reached for your current plan.";
const PROJECT_LIMIT = "Project limit reached for your current plan.";
const AUTOMATION_LIMIT = "Automation limit reached for your current plan.";
const INTEGRATION_LIMIT = "Integration limit reached for your current plan.";

/** Signs in the admin of a new workspace with one project, on this plan. */
async function provisionWorkspace(plan: "free" | "growth") {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Plan limits E2E");
  await setWorkspacePlan(project.organizationId, plan);
  return { page, identity, project };
}

async function readProjectNames(organizationId: string) {
  const rows = await db
    .select({ name: schema.projects.name })
    .from(schema.projects)
    .where(eq(schema.projects.organizationId, organizationId));
  return rows.map(({ name }) => name).sort();
}

function countAutomations(organizationId: string) {
  return db.$count(
    schema.workspaceAutomations,
    eq(schema.workspaceAutomations.organizationId, organizationId),
  );
}

describe("plan limits", () => {
  useE2eBrowser();

  it(
    "invites nobody past the plan's seats, until the workspace upgrades",
    async () => {
      const { page, identity, project } = await provisionWorkspace("free");
      const email = `e2e-seat-${randomUUID().slice(0, 8)}@example.test`;
      const listInvitations = async () => {
        const { data } = await createEmulatorWorkosClient().userManagement.listInvitations({
          organizationId: identity.workosOrganizationId,
          email,
        });
        return data;
      };

      await openMembersPage(page, identity);
      const dialog = await openInviteDialog(page);
      await dialog.getByRole("textbox").fill(email);
      const send = dialog.getByRole("button", {
        name: uiText(inviteMemberDialogMessages.send, { count: 1 }),
      });
      await send.click();
      // The admin has the only seat.
      await expectFailure(page, SEAT_LIMIT);
      expect(await readMembership(identity.organizationSlug, email)).toBeUndefined();
      expect(await listInvitations()).toEqual([]);

      await setWorkspacePlan(project.organizationId, "growth");
      // The address is still in the dialog.
      await send.click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await memberRow(page, email).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readMembership(identity.organizationSlug, email)).toMatchObject({
        role: "member",
        accepted: false,
      });
      expect(await listInvitations()).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "creates no project past the plan's limit, until the workspace upgrades",
    async () => {
      const { page, identity, project } = await provisionWorkspace("free");
      const name = `Second project ${randomUUID().slice(0, 8)}`;

      await openPage(page, organizationProjectsPath(identity.organizationSlug), "page-projects");
      await waitForSettledPage(page);
      const dialog = await openDialog(
        page,
        page.getByRole("button", {
          name: uiText(projectsPageViewMessages.createProject),
          exact: true,
        }),
        uiText(projectsPageViewMessages.createProjectTitle),
      );
      await dialog
        .getByRole("textbox", { name: uiText(projectDialogMessages.nameLabel) })
        .fill(name);
      const create = dialog.getByRole("button", {
        name: uiText(projectDialogMessages.createProject),
        exact: true,
      });
      await create.click();
      await expectFailure(page, PROJECT_LIMIT);
      expect(await readProjectNames(project.organizationId)).toEqual([project.projectName]);

      await setWorkspacePlan(project.organizationId, "growth");
      await create.click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await readProjectNames(project.organizationId)).toEqual(
        [project.projectName, name].sort(),
      );
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "keeps automations from a Free workspace, until it upgrades",
    async () => {
      const { page, identity, project } = await provisionWorkspace("free");

      await page.goto(e2eUrl(organizationPath(identity.organizationSlug, "/automations/new")), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      await page
        .getByText(uiText(featureTeaserRegistry.automations.earlyAccessTitle), { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await page.getByTestId("page-automation-new").count()).toBe(0);
      const refused = await page.request.post(
        e2eUrl(`/api/orgs/${identity.organizationSlug}/automations`),
        { data: { name: "Refused", instructions: "Do nothing.", projectId: project.projectId } },
      );
      expect(refused.status()).toBe(403);
      expect(await refused.json()).toMatchObject({ error: "feature_unavailable" });
      expect(await countAutomations(project.organizationId)).toBe(0);

      await setWorkspacePlan(project.organizationId, "growth");
      await startNewAutomation(page, project, "First automation");
      await createAutomation(page);
      expect(await countAutomations(project.organizationId)).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "creates no automation past the plan's limit, until the workspace upgrades",
    async () => {
      const { page, project } = await provisionWorkspace("growth");
      await db.insert(schema.workspaceAutomations).values(
        Array.from({ length: GROWTH_AUTOMATIONS }, (_, index) => ({
          organizationId: project.organizationId,
          authorUserId: project.userId,
          projectId: project.projectId,
          name: `Automation ${index + 1}`,
          instructions: "Do nothing.",
          triggerConfig: { mode: "manual" as const },
          // A paused automation takes a place too.
          status: index === 0 ? ("paused" as const) : ("active" as const),
        })),
      );

      await startNewAutomation(page, project, "One more automation");
      await formButton(page, uiText(newAutomationMessages.createAutomation)).click();
      await expectFailure(page, AUTOMATION_LIMIT);
      expect(await countAutomations(project.organizationId)).toBe(GROWTH_AUTOMATIONS);

      await setWorkspacePlan(project.organizationId, "enterprise");
      await createAutomation(page);
      expect(await countAutomations(project.organizationId)).toBe(GROWTH_AUTOMATIONS + 1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "connects no service past the plan's integrations, until the workspace upgrades",
    async () => {
      const { page, identity, project } = await provisionWorkspace("free");
      // Both of the plan's integrations.
      await connectSite(identity, await createSite([]));
      await connectSite(identity, await createSite([]));
      const space = await createSpace([]);

      await openIntegrations(page, identity);
      await waitForSettledPage(page);
      const { connect, settings } = serviceRow(
        page,
        uiText(integrationsPageContentMessages.contentfulName),
      );
      await connect.click();
      await settings
        .getByLabel(uiText(contentfulMessages.displayNameLabel))
        .fill("Help articles", { timeout: UI_TIMEOUT_MS });
      await settings.getByLabel(uiText(contentfulMessages.spaceIdLabel)).fill(space.spaceId);
      await settings.getByLabel(uiText(contentfulMessages.cmaTokenLabel)).fill(space.token);
      await settings
        .getByRole("button", { name: "Article", exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      const save = settings.getByRole("button", {
        name: uiText(contentfulMessages.saveConnection),
      });
      await save.click();
      await expectFailure(page, INTEGRATION_LIMIT);
      expect(await readContentfulConnections(project.organizationId)).toEqual([]);

      await setWorkspacePlan(project.organizationId, "growth");
      await save.click();
      await vi.waitFor(async () => {
        expect(await readContentfulConnections(project.organizationId)).toMatchObject([
          { spaceId: space.spaceId, enabled: true },
        ]);
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );
});
