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
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { lockedMessages } from "@/components/ui/locked.messages";
import { dictionaryHeaderMessages } from "@/packages/dictionaries/editing-dictionaries/dictionary-header.messages";
import { dictionaryWordFormMessages } from "@/packages/dictionaries/adding-words/dictionary-word-form.messages";
import { integrationRowMessages } from "@/packages/integrations/browsing-integrations/integration-row.messages";
import { integrationsOverviewMessages } from "@/packages/integrations/browsing-integrations/integrations-overview.messages";
import { gitlabServerConnectionPanelMessages as gitlabMessages } from "@/packages/integrations/connecting-repositories/gitlab-server-connection-panel.messages";
import { contentEditorLockedStringMessages as lockMessages } from "@/packages/strings/describing-strings/locked-string.messages";
import { glossariesPageViewMessages } from "@/packages/glossaries/browsing-glossaries/glossaries-page-view.messages";
import { membersPageContentMessages } from "@/packages/workspace/managing-members/members-page-view.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  loginWithRole,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  chooseStringAction,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  seedTaskForFile,
  signInMember,
} from "../helpers/content-editor-fixture";
import { openDictionary, seedDictionary } from "../helpers/dictionary-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { provisionGitLabSync } from "../helpers/gitlab-fixture";
import { localIds } from "../helpers/library-fixture";
import { type GoSvcMethod, openMembersPage, orgRequest, readMembership } from "../helpers/members";
import { trySaveTranslationAs } from "../helpers/person-task-fixture";
import { openIntegrations, serviceRow } from "../helpers/pipes-fixture";
import { uiText } from "../helpers/ui-text";

const ADMIN_ONLY_SETTINGS = [
  "/settings/billing",
  "/settings/sign-in",
  "/settings/webhooks",
  "/settings/activity-logs",
];

const ROLES = [
  "admin",
  "localization_manager",
  "developer",
  "reviewer",
  "translator",
  "member",
] as const satisfies readonly OrganizationMembershipRole[];
type Role = (typeof ROLES)[number];

const MANAGERS: Role[] = ["admin", "localization_manager"];

/** The names of a workspace's teams, projects, glossaries and memories. */
async function readNamedRows(organizationId: string) {
  const [teams, projects, glossaries, memories] = await Promise.all([
    db
      .select({ name: schema.teams.name })
      .from(schema.teams)
      .where(eq(schema.teams.organizationId, organizationId)),
    db
      .select({ name: schema.projects.name })
      .from(schema.projects)
      .where(eq(schema.projects.organizationId, organizationId)),
    db
      .select({ name: schema.glossaries.name })
      .from(schema.glossaries)
      .where(eq(schema.glossaries.organizationId, organizationId)),
    db
      .select({ name: schema.memories.name })
      .from(schema.memories)
      .where(eq(schema.memories.organizationId, organizationId)),
  ]);
  return new Set([...teams, ...projects, ...glossaries, ...memories].map(({ name }) => name));
}

/** Whether the workspace has a team, project, glossary or memory with this name. */
async function hasNamedRow(organizationId: string, name: string) {
  return (await readNamedRows(organizationId)).has(name);
}

type RoleAction = {
  name: string;
  /** The roles go-svc lets do it. Every other role is refused with 403. */
  allowed: readonly Role[];
  method: GoSvcMethod;
  path: string;
  /** The body to send, named with `tag` so the row it makes can be found. */
  body?: (tag: string) => unknown;
  /** Whether the row the action makes exists, for an action that makes one. */
  made?: (organization: EmulatorIdentity, organizationId: string, tag: string) => Promise<boolean>;
};

/**
 * What each role may do, through the same go-svc routes the app calls. A write that is allowed
 * makes its row; a refused one makes nothing. Keep in step with internal/authz/authz.go.
 */
const ROLE_ACTIONS: readonly RoleAction[] = [
  {
    name: "list members",
    allowed: ROLES,
    method: "GET",
    path: "/members",
  },
  {
    name: "invite a member",
    allowed: MANAGERS,
    method: "POST",
    path: "/members",
    body: (tag) => ({ email: `e2e-${tag}@example.test`, role: "translator" }),
    made: async (organization, _organizationId, tag) =>
      (await readMembership(organization.organizationSlug, `e2e-${tag}@example.test`)) !==
      undefined,
  },
  {
    name: "create a team",
    allowed: MANAGERS,
    method: "POST",
    path: "/teams",
    body: (tag) => ({ name: `E2E team ${tag}` }),
    made: (_organization, organizationId, tag) => hasNamedRow(organizationId, `E2E team ${tag}`),
  },
  {
    name: "create a project",
    allowed: [...MANAGERS, "developer"],
    method: "POST",
    path: "/projects",
    body: (tag) => ({
      name: `E2E project ${tag}`,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    }),
    made: (_organization, organizationId, tag) => hasNamedRow(organizationId, `E2E project ${tag}`),
  },
  {
    name: "create a workspace glossary",
    allowed: MANAGERS,
    method: "POST",
    path: "/glossaries",
    body: (tag) => ({ name: `E2E glossary ${tag}`, sourceLocale: "en-US" }),
    made: (_organization, organizationId, tag) =>
      hasNamedRow(organizationId, `E2E glossary ${tag}`),
  },
  {
    name: "create a translation memory",
    allowed: MANAGERS,
    method: "POST",
    path: "/translation-memories",
    body: (tag) => ({ name: `E2E memory ${tag}` }),
    made: (_organization, organizationId, tag) => hasNamedRow(organizationId, `E2E memory ${tag}`),
  },
  {
    name: "read the activity log",
    allowed: MANAGERS,
    method: "GET",
    path: "/activity-logs",
  },
];

describe("role-based access", () => {
  useE2eBrowser();

  // @journey people.role
  it("keeps a translator out of admin settings and hides admin actions", async () => {
    const page = getE2ePage();
    const identity = await loginWithRole(page, "translator");
    const orgPath = (suffix: string) => organizationPath(identity.organizationSlug, suffix);

    for (const suffix of ADMIN_ONLY_SETTINGS) {
      await page.goto(e2eUrl(orgPath(suffix)), { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForURL(
        (url) =>
          url.pathname === "/auth/access-denied" &&
          url.searchParams.get("reason") === "insufficient-permissions",
        { timeout: 30_000 },
      );
      await page.getByTestId("page-access-denied").waitFor({ state: "visible", timeout: 30_000 });
    }

    await openPage(page, orgPath("/settings/members"), "page-members");
    // The current user's row shows "Name · You" in one line, so match the row, not a "You" element.
    await page
      .getByRole("row")
      .filter({ hasText: identity.email })
      .filter({ hasText: `· ${uiText(membersPageContentMessages.youBadge)}` })
      .waitFor({ state: "visible" });
    await waitForSettledPage(page);
    expect(
      await page
        .getByRole("button", { name: uiText(membersPageContentMessages.inviteMember) })
        .count(),
    ).toBe(0);

    await openPage(page, orgPath("/glossaries"), "page-glossaries");
    await waitForSettledPage(page);
    expect(
      await page
        .getByRole("button", { name: uiText(glossariesPageViewMessages.createGlossary) })
        .count(),
    ).toBe(0);
  }, 180_000);

  // @journey people.role
  it("lets a localization manager open workspace settings", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginWithRole(page, "localization_manager");
    const orgPath = (suffix: string) => organizationPath(identity.organizationSlug, suffix);

    await openPage(page, orgPath("/settings/members"), "page-members");
    await page
      .getByRole("button", { name: uiText(membersPageContentMessages.inviteMember) })
      .waitFor({ state: "visible" });

    await openPage(page, orgPath("/glossaries"), "page-glossaries");
    await page
      .getByRole("button", { name: uiText(glossariesPageViewMessages.createGlossary) })
      .first()
      .waitFor({
        state: "visible",
      });
  }, 180_000);

  // @journey people.role
  it("lets each role do only what it may, through the API and on the Members page", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const admin = await loginAsAdmin(page);
    const { organizationId } = await localIds(admin);

    const people = new Map<Role, EmulatorIdentity>([["admin", admin]]);
    for (const role of ROLES) {
      if (role === "admin") continue;
      const person = await provisionWorkspaceMember(admin, role);
      // In the team that holds new projects, so a refused project is the role's doing alone.
      const { userId } = await localIds(person);
      await ensureDefaultWorkspaceTeamMembership({ organizationId, userId });
      people.set(role, person);
    }

    const outcomes: string[] = [];
    const expected: string[] = [];
    for (const role of ROLES) {
      const person = people.get(role)!;
      await page.context().clearCookies();
      await loginAsIdentity(page, person);
      const authorization = await openMembersPage(page, person);

      // The Members page offers Invite to the roles that may invite, and to no one else.
      await waitForSettledPage(page);
      const invite = page.getByRole("button", {
        name: uiText(membersPageContentMessages.inviteMember),
      });
      expect((await invite.count()) > 0, `${role} sees Invite`).toBe(MANAGERS.includes(role));

      for (const action of ROLE_ACTIONS) {
        const tag = `${role}-${randomUUID().slice(0, 8)}`;
        const allowed = action.allowed.includes(role);
        const response = await orgRequest(
          authorization,
          admin.organizationSlug,
          action.method,
          action.path,
          action.body?.(tag),
        );
        const made = action.made ? await action.made(admin, organizationId, tag) : allowed;
        const succeeded = response.status >= 200 && response.status < 300;
        outcomes.push(
          `${role} ${action.name}: ${succeeded ? "allowed" : response.status} ${made ? "made" : "none"}`,
        );
        expected.push(`${role} ${action.name}: ${allowed ? "allowed made" : "403 none"}`);
      }
    }
    // One comparison of the whole table, so a failure lists every row that is wrong at once.
    expect(outcomes).toEqual(expected);
  }, 420_000);

  // @journey people.role > people.role.why
  it("says that a connection and a dictionary are view only, and who can change them", async () => {
    const { page, identity, project } = await provisionGitLabSync(getE2ePage(), {
      "locales/en.json": "{}\n",
    });
    const dictionary = await seedDictionary(project.organizationId, {
      words: [{ locale: "fr-FR", word: "panier" }],
      projects: [project],
    });
    // Developers see what is connected, and may not change it.
    await signInMember(page, identity, "developer");
    const viewOnly = (whoCanChangeIt: string) =>
      `${uiText(lockedMessages.viewOnlyTitle)} ${whoCanChangeIt}`;

    // A service nobody connected says who could, in place of the button.
    await openIntegrations(page, identity);
    const zendesk = serviceRow(page, "Zendesk");
    await zendesk.row
      .getByText(uiText(integrationRowMessages.adminsCanConnect), { exact: true })
      .waitFor({ state: "visible", timeout: 30_000 });
    expect(await zendesk.row.getByRole("button").count()).toBe(0);

    // A connected one opens, with its values and nothing to change them with.
    const gitlab = serviceRow(page, uiText(gitlabMessages.name));
    await gitlab.row
      .getByRole("button", { name: uiText(integrationRowMessages.viewOnly), exact: true })
      .click({ timeout: 30_000 });
    await gitlab.settings
      .locator('[data-slot="locked-note"]')
      .filter({ hasText: viewOnly(uiText(integrationRowMessages.askToChange)) })
      .waitFor({ state: "visible", timeout: 30_000 });
    for (const message of [gitlabMessages.addConnection, gitlabMessages.disconnect]) {
      expect(await gitlab.settings.getByRole("button", { name: uiText(message) }).count()).toBe(0);
    }
    expect(await gitlab.settings.getByRole("textbox").count()).toBe(0);

    await openDictionary(page, project.organizationSlug, dictionary.id);
    await page
      .locator('[data-slot="locked-note"]')
      .filter({ hasText: viewOnly(uiText(dictionaryHeaderMessages.viewOnly)) })
      .waitFor({ state: "visible", timeout: 30_000 });
    await page.getByText("panier", { exact: true }).waitFor({ state: "visible" });
    expect(
      await page.getByRole("button", { name: uiText(dictionaryWordFormMessages.addWord) }).count(),
    ).toBe(0);
  }, 300_000);

  // @journey people.role > people.role.why
  it("shows a reviewer only the services they connect with their own account", async () => {
    const { page, identity } = await provisionGitLabSync(getE2ePage(), {
      "locales/en.json": "{}\n",
    });
    await signInMember(page, identity, "reviewer");
    await openIntegrations(page, identity);
    for (const name of ["Linear", "Jira"]) {
      await serviceRow(page, name).connect.waitFor({ state: "visible", timeout: 30_000 });
    }
    // They may not see what the workspace connected, so there is no error or empty state for it.
    for (const name of ["Slack", "Google Drive", uiText(gitlabMessages.name)]) {
      expect(await serviceRow(page, name).row.count()).toBe(0);
    }
    await page
      .getByText(uiText(integrationsOverviewMessages.workspaceConnectionsHidden), { exact: true })
      .waitFor({ state: "visible" });
    // The browser's own announcer for new pages is an alert too, outside the page.
    const integrations = page.getByTestId("page-workspace-integrations");
    expect(await integrations.getByRole("alert").count()).toBe(0);
  }, 300_000);

  // @journey people.role > people.role.why
  it("shows a translator who locked a string and when, and lets only a manager unlock it", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const admin = await loginAsAdmin(page);
    const { project, file } = await provisionEditorFixture(admin, [
      { key: "terms", sourceText: "Sales terms", text: "Conditions de vente" },
      { key: "cart", sourceText: "Your cart" },
    ]);
    const manager = await signInMember(page, admin, "localization_manager", {
      firstName: "Mai",
      lastName: "Tran",
    });
    await openContentEditor(page, project, file.sourcePath);
    const row = editorRow(page, "Sales terms");
    await openRow(row);
    await chooseStringAction(page, row, lockMessages.lock);
    const unlock = row.getByRole("button", {
      name: uiText(lockMessages.unlockTooltip),
      exact: true,
    });
    await unlock.waitFor({ state: "visible", timeout: SAVED.timeout });

    const translator = await signInMember(page, admin, "translator");
    // A translator changes only the strings an open task of theirs gives them.
    await seedTaskForFile(project, translator.userId, file);
    await openContentEditor(page, project, file.sourcePath);
    const today = await page.evaluate(() =>
      new Intl.DateTimeFormat(document.documentElement.lang, {
        month: "short",
        day: "numeric",
      }).format(new Date()),
    );
    const reason = uiText(lockMessages.lockedBy, { name: "Mai Tran", date: today });
    // The padlock gives the same reason before the row is open.
    await row.getByRole("img", { name: reason, exact: true }).waitFor({ state: "visible" });
    await openRow(row);
    await row.getByText(reason, { exact: true }).waitFor({ state: "visible", timeout: 30_000 });
    expect(await row.getByRole("textbox").count()).toBe(0);
    expect(await unlock.count()).toBe(0);
    const before = await readTranslations(project.projectId);
    expect(
      await trySaveTranslationAs(translator, project, {
        key: "terms",
        targetLocale: "fr-FR",
        text: "Conditions",
      }),
    ).toMatchObject({ status: 409, error: "cat_segment_locked" });
    expect(await readTranslations(project.projectId)).toEqual(before);

    // The other string is theirs to translate.
    const open = editorRow(page, "Your cart");
    await openRow(open);
    await open.getByRole("textbox").first().waitFor({ state: "visible" });

    await page.context().clearCookies();
    await loginAsIdentity(page, manager.identity);
    await openContentEditor(page, project, file.sourcePath);
    await openRow(row);
    await row.getByText(reason, { exact: true }).waitFor({ state: "visible", timeout: 30_000 });
    await unlock.click();
    await row.getByRole("textbox").first().waitFor({ state: "visible", timeout: SAVED.timeout });
  }, 300_000);
});
