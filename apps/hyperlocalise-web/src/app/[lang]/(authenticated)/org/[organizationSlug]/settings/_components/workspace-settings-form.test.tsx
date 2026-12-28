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
// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  storeActiveOrganizationSlugAction: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { workspace: { update: mocks.update } },
    loading: false,
  }),
}));
vi.mock("./workspace-settings-actions", () => ({
  storeActiveOrganizationSlugAction: mocks.storeActiveOrganizationSlugAction,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }),
  usePathname: () => "/en/org/acme/settings",
}));

import { WorkspaceSettingsForm } from "./workspace-settings-form";

function renderForm() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <WorkspaceSettingsForm canUpdateWorkspace organizationName="Acme" organizationSlug="acme" />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

describe("WorkspaceSettingsForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.storeActiveOrganizationSlugAction.mockResolvedValue(undefined);
  });

  it("saves through go-svc, stays on General, then stores the slug cookie", async () => {
    mocks.update.mockResolvedValue({
      workspace: { name: "Acme Localization", slug: "acme" },
      redirectTo: "/org/acme/settings/account",
    });
    renderForm();

    await userEvent.clear(screen.getByLabelText("Workspace name"));
    await userEvent.type(screen.getByLabelText("Workspace name"), "Acme Localization");
    await userEvent.click(screen.getByRole("button", { name: /^Save / }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/org/acme/settings"));
    expect(mocks.update).toHaveBeenCalledWith("acme", { name: "Acme Localization" });
    expect(mocks.storeActiveOrganizationSlugAction).toHaveBeenCalledWith("acme");
    // Stored from the old address, the cookie could send the person to the workspace picker.
    expect(mocks.replace.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.storeActiveOrganizationSlugAction.mock.invocationCallOrder[0]!,
    );
    expect(mocks.refresh).toHaveBeenCalled();
    expect(document.querySelector("[data-slot=done-mark]")).toHaveTextContent("Saved");
  });

  it("still redirects when the cookie write fails", async () => {
    mocks.update.mockResolvedValue({
      workspace: { name: "Acme Localization", slug: "acme-localization" },
      redirectTo: "/org/acme-localization/settings/account",
    });
    mocks.storeActiveOrganizationSlugAction.mockRejectedValue(new Error("down"));
    renderForm();

    await userEvent.clear(screen.getByLabelText("Workspace slug"));
    await userEvent.type(screen.getByLabelText("Workspace slug"), "acme-localization");
    await userEvent.click(screen.getByRole("button", { name: /^Save / }));

    await waitFor(() =>
      expect(mocks.replace).toHaveBeenCalledWith("/org/acme-localization/settings"),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    { field: "name", label: "Workspace name", value: "Acme Test", reason: /up to 120 characters/ },
    { field: "slug", label: "Workspace slug", value: "a--b", reason: /single hyphens/ },
  ])("says why a $field is refused", async ({ field, label, value, reason }) => {
    mocks.update.mockRejectedValue(
      new GoSvcClientError({
        code: "invalid_workspace_payload",
        message: "Workspace payload is invalid",
        status: 400,
        details: { issues: [{ path: [field], message: "Refused" }] },
      }),
    );
    renderForm();

    await userEvent.clear(screen.getByLabelText(label));
    await userEvent.type(screen.getByLabelText(label), value);
    await userEvent.click(screen.getByRole("button", { name: /^Save / }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(reason));
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("asks to save the name first, because a new slug opens the page again", async () => {
    renderForm();

    await userEvent.type(screen.getByLabelText("Workspace name"), " Localization");
    await userEvent.type(screen.getByLabelText("Workspace slug"), "-2{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Save or cancel the workspace name first.",
    );
    expect(mocks.update).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Workspace name")).toHaveValue("Acme Localization");
  });

  it("shows the go-svc error when the update is refused", async () => {
    mocks.update.mockRejectedValue(
      new GoSvcClientError({
        code: "workspace_slug_conflict",
        message: "Workspace slug already exists",
        status: 409,
      }),
    );
    renderForm();

    await userEvent.clear(screen.getByLabelText("Workspace slug"));
    await userEvent.type(screen.getByLabelText("Workspace slug"), "taken");
    await userEvent.click(screen.getByRole("button", { name: /^Save / }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Workspace slug already exists"),
    );
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
