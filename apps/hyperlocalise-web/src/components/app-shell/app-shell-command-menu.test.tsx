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

import { CommandMenuProvider } from "@/components/ui/command-menu/command-menu-context";
import { getIntlShape } from "@/lib/app-i18n/intl";
import { DISABLED_WORKSPACE_FEATURE_FLAGS } from "@/lib/flags/workos-flag-entities";
import { annotateNavigationByWorkspaceFlags } from "@/lib/flags/workspace-flag-navigation";

import { AppShellCommandMenu } from "./app-shell-command-menu";
import { buildGlobalNavigationGroups, buildProjectPath } from "./navigation-config";

const { connectionMock, listProjectsMock, listTmsProjectsMock, pushMock, pathnameMock } =
  vi.hoisted(() => ({
    connectionMock: vi.fn(),
    listTmsProjectsMock: vi.fn(),
    listProjectsMock: vi.fn(),
    pushMock: vi.fn(),
    pathnameMock: vi.fn(),
  }));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          "tms-provider": {
            connection: { $get: connectionMock },
            projects: { $get: listTmsProjectsMock },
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
  useGoSvcClient: () => ({ client: { project: { list: listProjectsMock } }, loading: false }),
}));

const navigationGroups = annotateNavigationByWorkspaceFlags(
  buildGlobalNavigationGroups("acme", getIntlShape("en") as IntlShape),
  DISABLED_WORKSPACE_FEATURE_FLAGS,
);

function renderMenu(shortcut?: string | null) {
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
              workspaceFeatureFlags={DISABLED_WORKSPACE_FEATURE_FLAGS}
              canManageGuidelines={false}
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
    listTmsProjectsMock.mockResolvedValue(
      Response.json({ projects: [{ id: "crowdin:42", name: "Marketing emails" }] }),
    );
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
    const user = renderMenu(null);
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});
