// @vitest-environment happy-dom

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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "next-themes";
import type { IntlShape } from "react-intl";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { OrganizationCapability } from "@/api/auth/policy";
import { CommandMenuProvider } from "@/components/ui/command-menu/command-menu-context";
import { shortcutStore } from "@/components/ui/shortcuts/shortcut-store";
import { getIntlShape } from "@/lib/app-i18n/intl";
import {
  DISABLED_WORKSPACE_FEATURE_FLAGS,
  type WorkspaceFeatureFlagState,
} from "@/lib/flags/workos-flag-entities";
import { annotateNavigationByWorkspaceFlags } from "@/lib/flags/workspace-flag-navigation";
import { addPageLoader } from "@/lib/navigation/page-ahead";

import { AppShellCommandMenu } from "./app-shell-command-menu";
import { buildGlobalNavigationGroups, buildProjectPath } from "./navigation-config";

const {
  clientMock,
  connectionMock,
  listAutomationsMock,
  listProjectsMock,
  listTmsProjectsMock,
  pushMock,
  pathnameMock,
} = vi.hoisted(() => {
  const listProjectsMock = vi.fn();
  const listTmsProjectsMock = vi.fn();
  return {
    // One object, because the menu searches again when its client changes.
    clientMock: {
      project: { list: listProjectsMock },
      tms: { listProjects: listTmsProjectsMock },
      issueSheet: { searchOrg: vi.fn() },
      job: { list: vi.fn() },
      glossary: { list: vi.fn() },
      memory: { list: vi.fn() },
      dictionary: { list: vi.fn() },
    },
    connectionMock: vi.fn(),
    listAutomationsMock: vi.fn(),
    listTmsProjectsMock,
    listProjectsMock,
    pushMock: vi.fn(),
    pathnameMock: vi.fn(),
  };
});

vi.mock("@/components/app-shell/store/app-shell-store-context", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/components/app-shell/store/app-shell-store-context")
  >()),
  useExternalTmsEnabled: () => true,
}));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          automations: { $get: listAutomationsMock },
          "tms-provider": {
            connection: { $get: connectionMock },
          },
        },
      },
    },
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => pathnameMock(),
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: clientMock,
    loading: false,
  }),
}));

const ALL_FEATURES = {
  ...DISABLED_WORKSPACE_FEATURE_FLAGS,
  automations: true,
  queriesBoard: true,
};

function renderMenu({
  shortcut,
  capabilities = [],
  flags = DISABLED_WORKSPACE_FEATURE_FLAGS,
}: {
  shortcut?: string | null;
  capabilities?: readonly OrganizationCapability[];
  flags?: WorkspaceFeatureFlagState;
} = {}) {
  const navigationGroups = annotateNavigationByWorkspaceFlags(
    buildGlobalNavigationGroups("acme", getIntlShape("en") as IntlShape),
    flags,
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <IntlProvider locale="en" onError={() => {}}>
        <ThemeProvider>
          <CommandMenuProvider storageKey="acme">
            <AppShellCommandMenu
              organizationSlug="acme"
              navigationGroups={navigationGroups}
              workspaceFeatureFlags={flags}
              canManageGuidelines={false}
              capabilities={capabilities}
              shortcut={shortcut}
            />
          </CommandMenuProvider>
        </ThemeProvider>
      </IntlProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe("AppShellCommandMenu", () => {
  beforeEach(() => {
    localStorage.clear();
    pushMock.mockReset();
    pathnameMock.mockReturnValue("/en/org/acme/dashboard");
    connectionMock.mockReset().mockResolvedValue(new Response(null, { status: 404 }));
    listTmsProjectsMock.mockReset();
    listProjectsMock
      .mockReset()
      .mockResolvedValue({ projects: [{ id: "proj_1", name: "Marketing site" }] });
    clientMock.issueSheet.searchOrg.mockReset().mockResolvedValue({ issues: [] });
    clientMock.job.list.mockReset().mockResolvedValue({ jobs: [] });
    clientMock.glossary.list.mockReset().mockResolvedValue({ glossaries: [], total: 0 });
    clientMock.memory.list.mockReset().mockResolvedValue({ memories: [], total: 0 });
    clientMock.dictionary.list.mockReset().mockResolvedValue({ dictionaries: [], total: 0 });
    listAutomationsMock.mockReset().mockImplementation(() => Response.json({ automations: [] }));
  });

  it("loads projects only once it opens, and goes to the one that was found", async () => {
    const user = renderMenu();
    expect(listProjectsMock).not.toHaveBeenCalled();

    await user.keyboard("{Control>}k{/Control}");
    await waitFor(() => expect(listProjectsMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Marketing site")).toBeNull();

    await user.type(screen.getByRole("combobox"), "marketing");
    const project = await screen.findByRole("option", { name: "Marketing site" });
    expect(project.getAttribute("href")).toBe("/en/org/acme/projects/proj_1");
    await user.click(project);
    await waitFor(() =>
      expect(pushMock).toHaveBeenCalledWith("/en/org/acme/projects/proj_1", expect.anything()),
    );
  });

  it("finds projects in a connected TMS by their provider ID", async () => {
    connectionMock.mockResolvedValue(Response.json({ connection: { providerKind: "crowdin" } }));
    listTmsProjectsMock.mockResolvedValue({
      projects: [{ id: "crowdin:42", name: "Marketing emails" }],
    });
    const user = renderMenu();
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox"), "marketing");

    const project = await screen.findByRole("option", { name: "Marketing emails" });
    expect(project.getAttribute("href")).toBe(`/en${buildProjectPath("acme", "crowdin:42")}`);
    expect(screen.getByRole("option", { name: "Marketing site" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("says when projects could not load, and loads them again", async () => {
    listProjectsMock.mockRejectedValueOnce(new Error("offline"));
    const user = renderMenu();
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox"), "marketing");

    await user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("option", { name: "Marketing site" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
  });

  it("lists the current project's pages first, without pages whose feature is off", async () => {
    pathnameMock.mockReturnValue("/en/org/acme/projects/proj_1/files");
    const user = renderMenu();
    await user.keyboard("{Control>}k{/Control}");

    const groups = await screen.findAllByRole("group");
    expect(groups[0]?.textContent).toContain("This project");
    expect(groups[1]?.textContent).toContain("Go to");
    expect(screen.queryByRole("option", { name: "Automations" })).toBeNull();
  });

  it("leaves the shortcut to the page when it has none", async () => {
    const user = renderMenu({ shortcut: null });
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("finds settings pages by typing, but only the ones this person can open", async () => {
    const user = renderMenu({ capabilities: ["projects:read"] });
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.queryByRole("option", { name: "Project templates" })).toBeNull();

    await user.type(screen.getByRole("combobox"), "settings");
    const page = await screen.findByRole("option", { name: "Project templates" });
    expect(page.getAttribute("href")).toBe("/en/org/acme/settings/project-templates");
    expect(screen.queryByRole("option", { name: "Billing" })).toBeNull();
  });

  it("loads the page of the command that stays highlighted, and not those on the way", async () => {
    const load = vi.fn();
    const removeLoader = addPageLoader(load);
    const user = renderMenu();
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox"), "marketing");
    await screen.findByRole("option", { name: "Marketing site" });
    await waitFor(() => expect(load).toHaveBeenCalled());
    removeLoader();
    expect(load).toHaveBeenCalledExactlyOnceWith("/en/org/acme/projects/proj_1");
  });

  it("lists what this person can create, and links to the open dialog", async () => {
    pathnameMock.mockReturnValue("/en/org/acme/projects/proj_1/files");
    const user = renderMenu({ capabilities: ["glossaries:write", "jobs:write"] });
    await user.keyboard("{Control>}k{/Control}");

    expect((await screen.findByRole("option", { name: "New job" })).getAttribute("href")).toBe(
      "/en/org/acme/projects/proj_1/jobs?create=1",
    );
    expect(screen.getByRole("option", { name: "New glossary" }).getAttribute("href")).toBe(
      "/en/org/acme/glossaries?create=1",
    );
    expect(screen.queryByRole("option", { name: "New project" })).toBeNull();
  });

  it("finds content on the server, and in lists that it loads once", async () => {
    clientMock.issueSheet.searchOrg.mockResolvedValue({
      issues: [
        { issueId: "issue_1", projectId: "proj_1", title: "Checkout tone", status: "in_progress" },
      ],
    });
    clientMock.job.list.mockResolvedValue({
      jobs: [
        {
          id: "job_1",
          projectId: "proj_1",
          kind: "translation",
          inputPayload: { metadata: { title: "Checkout launch" } },
        },
      ],
    });
    clientMock.memory.list.mockResolvedValue({
      memories: [{ id: "tm_1", name: "Checkout memory" }],
      total: 1,
    });
    clientMock.dictionary.list.mockResolvedValue({
      dictionaries: [{ id: "dict_1", name: "Checkout words" }],
      total: 1,
    });
    listAutomationsMock.mockImplementation(() =>
      Response.json({
        automations: [
          { id: "auto_1", name: "Checkout sync" },
          { id: "auto_2", name: "Legal" },
        ],
      }),
    );
    const user = renderMenu({ flags: ALL_FEATURES, capabilities: ["integrations:write"] });
    await user.keyboard("{Control>}k{/Control}");
    expect(clientMock.memory.list).not.toHaveBeenCalled();
    expect(listAutomationsMock).not.toHaveBeenCalled();

    const input = screen.getByRole("combobox");
    await user.type(input, "checkout");
    const query = await screen.findByRole("option", { name: /^Checkout tone/ });
    expect(query.getAttribute("href")).toBe("/en/org/acme/issues/issue_1");
    expect(query.textContent).toContain("In progress");
    expect(
      (await screen.findByRole("option", { name: "Checkout memory" })).getAttribute("href"),
    ).toBe("/en/org/acme/translation-memories/tm_1");
    expect(await screen.findByRole("option", { name: /^Checkout launch/ })).toBeTruthy();
    expect(
      (await screen.findByRole("option", { name: "Checkout words" })).getAttribute("href"),
    ).toBe("/en/org/acme/dictionaries/dict_1");
    for (const { list } of [clientMock.job, clientMock.memory, clientMock.dictionary]) {
      expect(list).toHaveBeenLastCalledWith(
        "acme",
        expect.objectContaining({ search: "checkout" }),
        expect.anything(),
      );
    }
    expect(
      (await screen.findByRole("option", { name: "Checkout sync" })).getAttribute("href"),
    ).toBe("/en/org/acme/automations/auto_1");
    expect(screen.queryByRole("option", { name: "Legal" })).toBeNull();

    await user.clear(input);
    await user.type(input, "legal");
    expect(await screen.findByRole("option", { name: "Legal" })).toBeTruthy();
    expect(listAutomationsMock).toHaveBeenCalledTimes(1);
  });

  it("does not search content whose page this person only has a preview of", async () => {
    const user = renderMenu();
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox"), "checkout");
    await waitFor(() => expect(clientMock.glossary.list).toHaveBeenCalled());
    expect(clientMock.issueSheet.searchOrg).not.toHaveBeenCalled();
    expect(listAutomationsMock).not.toHaveBeenCalled();
  });

  it("leaves automations out for people whose role can't load them", async () => {
    const user = renderMenu({ flags: ALL_FEATURES, capabilities: ["projects:write"] });
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox"), "checkout");
    await waitFor(() => expect(clientMock.issueSheet.searchOrg).toHaveBeenCalled());
    expect(listAutomationsMock).not.toHaveBeenCalled();
  });

  it("opens the highlighted page in a new tab with Ctrl and Enter", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const user = renderMenu();
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox"), "glossaries");
    await user.keyboard("{Control>}{Enter}{/Control}");

    expect(open).toHaveBeenCalledWith("/en/org/acme/glossaries", "_blank", "noopener");
    expect(pushMock).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("combobox")).toBeNull());
    open.mockRestore();
  });

  it("opens the list of keyboard shortcuts", async () => {
    const user = renderMenu();
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox"), "hotkeys{Enter}");
    await waitFor(() => expect(shortcutStore.helpOpen).toBe(true));
    shortcutStore.setHelpOpen(false);
  });
});
