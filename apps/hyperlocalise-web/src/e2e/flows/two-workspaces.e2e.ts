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
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import {
  discoverOAuthServerInfo,
  exchangeAuthorization,
  startAuthorization,
} from "@modelcontextprotocol/sdk/client/auth.js";
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { membersPageContentMessages } from "@/packages/workspace/managing-members/members-page-view.messages";
import { onboardingWizardMessages } from "@/app/auth/onboarding/_components/onboarding-wizard.messages";
import { organizationSwitcherMessages } from "@/components/app-shell/organization-switcher.messages";
import { mcpOauthConsentMessages } from "@/app/[lang]/(authenticated)/connect/mcp/oauth/mcp-oauth-consent.messages";
import { db, schema } from "@/lib/database/client";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { E2E_BASE_URL, e2eUrl, organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsIdentity,
  openPage,
  provisionPerson,
  provisionWorkspaceIdentity,
  submitEmulatorLogin,
  trackIdentity,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  ACCESS_CHANGE,
  REFUSED_STATUSES,
  countMcpSessions,
  countTeamMemberships,
  openSecondBrowser,
  readActiveApiKeyNames,
} from "../helpers/access-fixture";
import { addEmulatorMembership, type EmulatorIdentity } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { localIds } from "../helpers/library-fixture";
import { listMcpProjects, mcpStatus } from "../helpers/mcp-client";
import {
  expectKeptOut,
  membersRequest,
  openMembersPage,
  openWorkspacePicker,
  readMembership,
  removeMember,
} from "../helpers/members";
import { createApiKey, publicApiJson, publicApiRequest } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const GO_SVC_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";
const MCP_URL = e2eUrl("/mcp");
const MCP_CALLBACK_PATH = "/callback";

/** What an admin's key may do that a translator's may not. */
const ADMIN_ONLY_PERMISSIONS = ["translations:approve", "reports:read"] as const;

type Principal = { principal: { organizationId: string; permissions: string[] } };

/** The same person, seen as a member of the workspace `owner` made. */
function asMemberOf(person: EmulatorIdentity, owner: EmulatorIdentity, membershipId: string) {
  return {
    ...person,
    organizationName: owner.organizationName,
    organizationSlug: owner.organizationSlug,
    workosOrganizationId: owner.workosOrganizationId,
    workosMembershipId: membershipId,
  } satisfies EmulatorIdentity;
}

/**
 * Two workspaces, each with its own admin and one project, and one person who is an admin in A
 * and a translator in B. The person is in each workspace's default team, which holds its project,
 * so the translator role alone decides what they see in B.
 */
async function provisionTwoWorkspaces(page: Page) {
  const workspaces = [];
  for (const name of ["Workspace A E2E", "Workspace B E2E"]) {
    const owner = await provisionWorkspaceIdentity();
    // The project fixture needs the owner's local user row, which first sign-in creates.
    await loginAsIdentity(page, owner);
    const project = await provisionNativeProjectFixture(owner, name);
    await page.context().clearCookies();
    workspaces.push({ owner, project });
  }
  const [a, b] = workspaces as [(typeof workspaces)[0], (typeof workspaces)[0]];

  const person = await provisionPerson();
  const inA = asMemberOf(
    person,
    a.owner,
    await addEmulatorMembership({ user: person, organization: a.owner, role: "admin" }),
  );
  const inB = asMemberOf(
    person,
    b.owner,
    await addEmulatorMembership({ user: person, organization: b.owner, role: "translator" }),
  );
  const { userId } = await localIds(inA);
  for (const { project } of workspaces) {
    await ensureDefaultWorkspaceTeamMembership({ organizationId: project.organizationId, userId });
  }
  return { a, b, inA, inB, userId };
}

/** Opens this workspace in the signed-in browser, as the workspace picker does. */
async function switchWorkspace(page: Page, member: EmulatorIdentity) {
  await page.goto(e2eUrl(`/auth/select-organization/${member.organizationSlug}`), {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  await page.waitForURL(
    (url) => url.pathname.includes(`/org/${member.organizationSlug}/dashboard`),
    { timeout: 60_000 },
  );
  await page.getByTestId("page-dashboard").waitFor({ state: "visible", timeout: 30_000 });
}

/** Signs the person in afresh and opens this workspace. */
async function signInTo(page: Page, member: EmulatorIdentity) {
  await openWorkspacePicker(page, member);
  await switchWorkspace(page, member);
  await dismissUpdateAnnouncer(page);
}

/** Opens a settings page that the person's role may not open, and waits to be refused. */
async function expectAccessDenied(page: Page, organizationSlug: string, suffix: string) {
  await page.goto(e2eUrl(organizationPath(organizationSlug, suffix)), {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  await page.waitForURL((url) => url.pathname === "/auth/access-denied", { timeout: 30_000 });
}

/** Calls go-svc's workspace API for this workspace with these headers only. */
async function goSvcStatus(
  organizationSlug: string,
  path: string,
  headers: Record<string, string>,
) {
  const response = await fetch(new URL(`/v1/orgs/${organizationSlug}${path}`, GO_SVC_URL), {
    headers,
  });
  await response.body?.cancel();
  return response.status;
}

/**
 * Sends an MCP client's sign-in request to the browser, as `member` of the workspace they open,
 * and lets `answerConsent` answer the consent page. Returns the access token, or the error the
 * client gets instead. `organizationSlug` is the only workspace to offer. The browser must be
 * signed out.
 */
async function requestMcpAccess(
  page: Page,
  member: EmulatorIdentity,
  answerConsent: () => Promise<void>,
  organizationSlug?: string,
): Promise<{ accessToken: string } | { error: string }> {
  let receive: (url: URL) => void;
  const received = new Promise<URL>((resolve) => {
    receive = resolve;
  });
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    response.end("Signed in. You can close this page.");
    if (url.pathname === MCP_CALLBACK_PATH) {
      receive(url);
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}${MCP_CALLBACK_PATH}`;

  const clientName = `E2E agent ${randomUUID().slice(0, 8)}`;
  const clientInformation = { client_id: `mcp_${randomUUID()}` };
  await db.insert(schema.mcpOAuthClients).values({
    clientId: clientInformation.client_id,
    clientName,
    redirectUris: [redirectUri],
  });

  try {
    const origin = new URL(E2E_BASE_URL).origin;
    const { authorizationServerMetadata: metadata } = await discoverOAuthServerInfo(MCP_URL);
    if (!metadata) {
      throw new Error(`${MCP_URL} names no sign-in server`);
    }
    const state = randomUUID();
    const { authorizationUrl, codeVerifier } = await startAuthorization(origin, {
      metadata,
      clientInformation,
      redirectUrl: redirectUri,
      scope: "mcp",
      state,
    });
    if (organizationSlug) {
      authorizationUrl.searchParams.set("organizationSlug", organizationSlug);
    }
    await page.goto(authorizationUrl.toString(), { waitUntil: "domcontentloaded" });
    await submitEmulatorLogin(page, member.email, member.workosOrganizationId);

    await consentButton(page, "allow").waitFor({ state: "visible", timeout: 30_000 });
    await Promise.all([
      page.waitForURL((url) => url.href.startsWith(redirectUri), { timeout: 30_000 }),
      answerConsent(),
    ]);
    const answer = (await received).searchParams;
    const error = answer.get("error");
    if (error && answer.get("state") === state) {
      return { error };
    }
    const authorizationCode = answer.get("code");
    if (!authorizationCode || answer.get("state") !== state) {
      throw new Error(`The browser came back without a code for this sign-in: ${answer}`);
    }
    const tokens = await exchangeAuthorization(origin, {
      metadata,
      clientInformation,
      authorizationCode,
      codeVerifier,
      redirectUri,
    });
    return { accessToken: tokens.access_token };
  } finally {
    server.close();
    server.closeAllConnections();
    await db
      .delete(schema.mcpOAuthClients)
      .where(eq(schema.mcpOAuthClients.clientId, clientInformation.client_id));
  }
}

function consentButton(page: Page, answer: "allow" | "deny") {
  return page.getByRole("button", {
    name: uiText(mcpOauthConsentMessages[answer]),
    exact: true,
  });
}

/**
 * Connects an MCP client as `member` for that member's workspace, through the `organizationSlug`
 * the authorize route accepts, so the consent page offers only that one. The browser must be signed
 * out.
 */
async function signInMcpClientTo(page: Page, member: EmulatorIdentity) {
  const answer = await requestMcpAccess(
    page,
    member,
    async () => {
      await page.getByText(member.organizationName, { exact: true }).waitFor({ state: "visible" });
      await consentButton(page, "allow").click();
    },
    member.organizationSlug,
  );
  if ("error" in answer) {
    throw new Error(`The sign-in was refused: ${answer.error}`);
  }
  return answer.accessToken;
}

/** Opens the workspace menu at the top of the sidebar. */
async function openWorkspaceMenu(page: Page, organizationName: string) {
  await waitForSettledPage(page);
  await page
    .getByRole("button", {
      name: uiText(organizationSwitcherMessages.openMenu, { name: organizationName }),
    })
    .click();
  const menu = page.getByRole("menu");
  await menu.waitFor({ state: "visible", timeout: 30_000 });
  return menu;
}

/** The names of the projects the Projects page lists. */
async function listedProjects(page: Page, organizationSlug: string) {
  const projectsPath = `/v1/orgs/${organizationSlug}/projects`;
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.request().method() === "GET" &&
        new URL(candidate.url()).pathname === projectsPath,
      { timeout: 60_000 },
    ),
    openPage(page, organizationPath(organizationSlug, "/projects"), "page-projects"),
  ]);
  const { projects } = (await response.json()) as { projects: Array<{ id: string }> };
  return projects.map(({ id }) => id);
}

describe("a person in two workspaces", () => {
  useE2eBrowser();

  // @journey people.workspaces.create > people.workspaces.apart
  it(
    "makes a second workspace from the menu, and each keeps its own projects",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const first = await provisionWorkspaceIdentity();
      await loginAsIdentity(page, first);
      const firstProject = await provisionNativeProjectFixture(first, "First workspace E2E");

      let menu = await openWorkspaceMenu(page, first.organizationName);
      await menu
        .getByRole("menuitem", { name: uiText(organizationSwitcherMessages.createWorkspace) })
        .click();
      await page
        .getByRole("heading", { name: uiText(onboardingWizardMessages.anotherWorkspaceTitle) })
        .waitFor({ state: "visible", timeout: 60_000 });
      const name = `E2E Second ${randomUUID().slice(0, 8)}`;
      await page.getByLabel(uiText(onboardingWizardMessages.workspaceNameLabel)).fill(name);
      await page
        .getByRole("button", { name: uiText(onboardingWizardMessages.createWorkspace) })
        .click();
      await page.waitForURL((url) => url.pathname.startsWith("/auth/setup/"), { timeout: 60_000 });

      const [created] = await db
        .select()
        .from(schema.organizations)
        .where(eq(schema.organizations.name, name));
      expect(new URL(page.url()).pathname).toBe(`/auth/setup/${created!.slug}`);
      expect(await readMembership(created!.slug!, first.email)).toMatchObject({ role: "admin" });
      expect(await readMembership(first.organizationSlug, first.email)).toMatchObject({
        role: "admin",
      });

      // The new workspace starts empty, and gets a project of its own.
      expect(await listedProjects(page, created!.slug!)).toEqual([]);
      const second = {
        ...first,
        organizationName: name,
        organizationSlug: created!.slug!,
        workosOrganizationId: created!.workosOrganizationId!,
      } satisfies EmulatorIdentity;
      trackIdentity(second);
      const secondProject = await provisionNativeProjectFixture(second, "Second workspace E2E");
      expect(await listedProjects(page, second.organizationSlug)).toEqual([
        secondProject.projectId,
      ]);

      menu = await openWorkspaceMenu(page, name);
      await menu.getByRole("menuitem", { name: first.organizationName }).click();
      await page.waitForURL((url) => url.pathname.includes(`/org/${first.organizationSlug}/`), {
        timeout: 60_000,
      });
      expect(await listedProjects(page, first.organizationSlug)).toEqual([firstProject.projectId]);
      menu = await openWorkspaceMenu(page, first.organizationName);
      await menu.getByRole("menuitem", { name }).click();
      await page.waitForURL((url) => url.pathname.includes(`/org/${second.organizationSlug}/`), {
        timeout: 60_000,
      });
      expect(await listedProjects(page, second.organizationSlug)).toEqual([
        secondProject.projectId,
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.workspaces
  it(
    "keeps the translator workspace's admin pages and routes closed, after a switch and beside a tab of the admin workspace",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const { inA, inB } = await provisionTwoWorkspaces(page);

      // In A, where they are an admin.
      await signInTo(page, inA);
      const authorization = await openMembersPage(page, inA);
      await page
        .getByRole("button", { name: uiText(membersPageContentMessages.inviteMember) })
        .first()
        .waitFor({ state: "visible" });

      // The same sign-in, sent to B: they may not invite there.
      const email = `e2e-two-workspaces-${randomUUID().slice(0, 8)}@example.test`;
      expect(
        await membersRequest(authorization, inB.organizationSlug, "POST", "", {
          email,
          role: "translator",
        }),
      ).toMatchObject({ status: 403 });
      expect(await readMembership(inB.organizationSlug, email)).toBeUndefined();

      // Right after switching to B, B's admin settings stay closed.
      await switchWorkspace(page, inB);
      await expectAccessDenied(page, inB.organizationSlug, "/settings/webhooks");

      // A second tab on A keeps A's role while the first stays on B with B's.
      const tabA = await page.context().newPage();
      try {
        await openPage(
          tabA,
          organizationPath(inA.organizationSlug, "/settings/webhooks"),
          "page-webhooks",
        );
        await expectAccessDenied(page, inB.organizationSlug, "/settings/webhooks");
        await openMembersPage(tabA, inA);
        await tabA
          .getByRole("button", { name: uiText(membersPageContentMessages.inviteMember) })
          .first()
          .waitFor({ state: "visible" });
      } finally {
        await tabA.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.workspaces.apart
  it(
    "binds each API key to the workspace it was made in, with that workspace's role",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const { a, b, inA, inB, userId } = await provisionTwoWorkspaces(page);

      await signInTo(page, inA);
      const keyA = await createApiKey(page, inA);
      await switchWorkspace(page, inB);
      const keyB = await createApiKey(page, inB);

      // Each key names its own workspace and carries that workspace's role.
      const meA = await publicApiJson<Principal>(keyA.secret, "/v1/me");
      expect(meA.principal.organizationId).toBe(a.project.organizationId);
      expect(meA.principal.permissions).toEqual(
        expect.arrayContaining([...ADMIN_ONLY_PERMISSIONS]),
      );
      const meB = await publicApiJson<Principal>(keyB.secret, "/v1/me");
      expect(meB.principal.organizationId).toBe(b.project.organizationId);
      expect(meB.principal.permissions).toContain("strings:write");
      for (const permission of ADMIN_ONLY_PERMISSIONS) {
        expect(meB.principal.permissions).not.toContain(permission);
      }

      // Each key sees its own workspace's project only, and the other one not even by id.
      const cases = [
        { secret: keyA.secret, own: a.project.projectId, other: b.project.projectId },
        { secret: keyB.secret, own: b.project.projectId, other: a.project.projectId },
      ];
      for (const { secret, own, other } of cases) {
        const { projects } = await publicApiJson<{ projects: Array<{ id: string }> }>(
          secret,
          "/v1/projects",
        );
        expect(projects.map(({ id }) => id)).toEqual([own]);
        for (const path of [`/v1/projects/${other}`, `/v1/projects/${other}/strings`]) {
          expect((await publicApiRequest(secret, path)).status, path).toBe(404);
        }
      }

      // go-svc's workspace routes take a signed-in session, not a key, for either workspace.
      for (const headers of [
        { "x-api-key": keyA.secret } as Record<string, string>,
        { Authorization: `Bearer ${keyA.secret}` },
      ]) {
        expect(REFUSED_STATUSES).toContain(
          await goSvcStatus(inB.organizationSlug, "/api-keys", headers),
        );
      }

      // Each workspace lists only the key made in it.
      expect(await readActiveApiKeyNames(a.project.organizationId, userId)).toEqual([keyA.keyName]);
      expect(await readActiveApiKeyNames(b.project.organizationId, userId)).toEqual([keyB.keyName]);
      await openPage(
        page,
        organizationPath(inB.organizationSlug, "/settings/api-keys"),
        "page-api-keys",
      );
      await page
        .getByRole("row")
        .filter({ hasText: keyB.keyName })
        .waitFor({ state: "visible", timeout: 30_000 });
      await waitForSettledPage(page);
      expect(await page.getByRole("row").filter({ hasText: keyA.keyName }).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.workspaces.apart
  it(
    "gives an MCP session the projects of the workspace it signed in to only",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const { a, b, inA, inB, userId } = await provisionTwoWorkspaces(page);

      const mcpBrowser = await openSecondBrowser(page);
      try {
        const tokenA = await signInMcpClientTo(mcpBrowser.page, inA);
        expect(await listMcpProjects(tokenA)).toEqual([a.project.projectId]);

        await mcpBrowser.page.context().clearCookies();
        const tokenB = await signInMcpClientTo(mcpBrowser.page, inB);
        expect(await listMcpProjects(tokenB)).toEqual([b.project.projectId]);

        // Signing in for B neither moved nor ended the session for A.
        expect(await listMcpProjects(tokenA)).toEqual([a.project.projectId]);
        expect(await countMcpSessions(a.project.organizationId, userId)).toBe(1);
        expect(await countMcpSessions(b.project.organizationId, userId)).toBe(1);
      } finally {
        await mcpBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant.workspace
  it(
    "asks which workspace an assistant may work in, and gives it none when the person says no",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const { a, b, inA, inB, userId } = await provisionTwoWorkspaces(page);
      const countSessions = async () => ({
        a: await countMcpSessions(a.project.organizationId, userId),
        b: await countMcpSessions(b.project.organizationId, userId),
      });

      // The picker starts on the workspace the person has open, A, and offers both.
      const picker = page.getByRole("combobox", {
        name: uiText(mcpOauthConsentMessages.workspaceLabel),
      });
      const expectOpenWorkspace = () =>
        vi.waitFor(async () => {
          expect(await picker.innerText()).toContain(inA.organizationName);
        }, 30_000);

      const refused = await requestMcpAccess(page, inA, async () => {
        await expectOpenWorkspace();
        await consentButton(page, "deny").click();
      });
      expect(refused).toEqual({ error: "access_denied" });
      expect(await countSessions()).toEqual({ a: 0, b: 0 });

      await page.context().clearCookies();
      const allowed = await requestMcpAccess(page, inA, async () => {
        await expectOpenWorkspace();
        await picker.click();
        const options = page.getByRole("option");
        await options.first().waitFor({ state: "visible", timeout: 30_000 });
        expect(await options.allInnerTexts()).toEqual([
          expect.stringContaining(inA.organizationName),
          expect.stringContaining(inB.organizationName),
        ]);
        await options.filter({ hasText: inB.organizationName }).click();
        await vi.waitFor(async () => {
          expect(await picker.innerText()).toContain(inB.organizationName);
        }, 30_000);
        await consentButton(page, "allow").click();
      });
      if ("error" in allowed) {
        throw new Error(`The sign-in was refused: ${allowed.error}`);
      }
      // The assistant sees the chosen workspace only, though A is the one that is open.
      expect(await listMcpProjects(allowed.accessToken)).toEqual([b.project.projectId]);
      expect(await countSessions()).toEqual({ a: 0, b: 1 });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.workspaces.removed
  it(
    "keeps membership, key and MCP session in one workspace when removed from the other",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const { a, b, inA, inB, userId } = await provisionTwoWorkspaces(page);

      // The person's keys, made in their own browser.
      await signInTo(page, inA);
      const keyA = await createApiKey(page, inA);
      await switchWorkspace(page, inB);
      const keyB = await createApiKey(page, inB);

      let tokenA: string;
      let tokenB: string;
      const ownerBrowser = await openSecondBrowser(page);
      try {
        // MCP sessions in each workspace, from another browser so the person stays signed in here.
        const mcpPage = ownerBrowser.page;
        tokenA = await signInMcpClientTo(mcpPage, inA);
        await mcpPage.context().clearCookies();
        tokenB = await signInMcpClientTo(mcpPage, inB);
        await mcpPage.context().clearCookies();

        // A's admin removes them from A.
        await loginAsIdentity(mcpPage, a.owner);
        await openMembersPage(mcpPage, a.owner);
        await removeMember(mcpPage, inA.email);
      } finally {
        await ownerBrowser.close();
      }

      // A is gone.
      expect(await readMembership(inA.organizationSlug, inA.email)).toBeUndefined();
      expect(await readActiveApiKeyNames(a.project.organizationId, userId)).toEqual([]);
      expect(await countMcpSessions(a.project.organizationId, userId)).toBe(0);
      expect(await countTeamMemberships(a.project.organizationId, userId)).toBe(0);
      await vi.waitFor(async () => {
        expect((await publicApiRequest(keyA.secret, "/v1/me")).status).toBe(401);
      }, ACCESS_CHANGE);
      expect(await mcpStatus(tokenA)).toBe(401);
      await expectKeptOut(page, inA.organizationSlug);

      // B is untouched.
      expect(await readMembership(inB.organizationSlug, inB.email)).toMatchObject({
        role: "translator",
        accepted: true,
      });
      expect(await readActiveApiKeyNames(b.project.organizationId, userId)).toEqual([keyB.keyName]);
      expect(await countMcpSessions(b.project.organizationId, userId)).toBe(1);
      expect(await countTeamMemberships(b.project.organizationId, userId)).toBeGreaterThan(0);
      const { projects } = await publicApiJson<{ projects: Array<{ id: string }> }>(
        keyB.secret,
        "/v1/projects",
      );
      expect(projects.map(({ id }) => id)).toEqual([b.project.projectId]);
      expect(await listMcpProjects(tokenB)).toEqual([b.project.projectId]);
      await switchWorkspace(page, inB);
    },
    TEST_TIMEOUT_MS,
  );
});
