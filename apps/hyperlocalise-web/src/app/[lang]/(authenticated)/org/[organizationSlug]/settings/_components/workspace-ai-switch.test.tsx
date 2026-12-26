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

import { AppShellStoreProvider } from "@/components/app-shell/store/app-shell-store-context";
import { DISABLED_WORKSPACE_FEATURE_FLAGS } from "@/lib/flags/workos-flag-entities";
import { useAiFeaturesAccess } from "@/lib/billing/use-ai-features-access";

const mocks = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { workspace: mocks }, loading: false }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/org/acme/settings" }));

import { WorkspaceAiSwitch } from "./workspace-ai-switch";

function AiStatus() {
  return <output data-testid="ai-status">{useAiFeaturesAccess().status}</output>;
}

function renderSwitch() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <IntlProvider locale="en" messages={{}}>
        <AppShellStoreProvider
          defaultNavigationGroups={[]}
          workspaceFeatureFlags={{ ...DISABLED_WORKSPACE_FEATURE_FLAGS, aiFeatures: true }}
        >
          <WorkspaceAiSwitch organizationSlug="acme" canUpdateWorkspace />
          <AiStatus />
        </AppShellStoreProvider>
      </IntlProvider>
    </QueryClientProvider>,
  );
}

describe("WorkspaceAiSwitch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.get.mockResolvedValue({ workspace: { aiDisabled: false } });
  });

  it("saves the switch and closes AI on the open page", async () => {
    mocks.update.mockResolvedValue({ workspace: { aiDisabled: true } });
    renderSwitch();
    const control = await screen.findByRole("switch", { name: "Use AI" });

    await userEvent.click(control);

    expect(mocks.update).toHaveBeenCalledExactlyOnceWith("acme", { aiDisabled: true });
    await waitFor(() => expect(control).not.toBeChecked());
    expect(screen.getByTestId("ai-status")).toHaveTextContent("switched_off");
    expect(document.querySelector("[data-slot=done-mark]")).toHaveTextContent("Saved");
  });

  it("leaves the switch as it was when the save fails", async () => {
    mocks.update.mockRejectedValue(new Error("offline"));
    renderSwitch();
    const control = await screen.findByRole("switch", { name: "Use AI" });

    await userEvent.click(control);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(control).toBeChecked();
    expect(screen.getByTestId("ai-status")).toHaveTextContent("allowed");
  });
});
