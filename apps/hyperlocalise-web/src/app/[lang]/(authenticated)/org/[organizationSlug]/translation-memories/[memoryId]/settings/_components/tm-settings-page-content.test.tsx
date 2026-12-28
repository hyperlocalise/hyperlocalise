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
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { MemorySettings } from "@/lib/go-svc/go-svc-client.types";

import { TmSettingsPageContent } from "./tm-settings-page-content";

const { getMock, getSettingsMock, updateSettingsMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  getSettingsMock: vi.fn(),
  updateSettingsMock: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    memory: { get: getMock, getSettings: getSettingsMock, updateSettings: updateSettingsMock },
  };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

vi.mock("@/components/app-shell/org-nav-link", () => ({
  OrgNavLink: ({ href, children }: { href: string; children?: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const settings: MemorySettings = {
  suggestionMinScore: 50,
  draftPenalty: 0,
  autoAddFromProjects: true,
  provenanceVisibility: "workspace",
  localeFallbacks: [{ locales: ["fr-CA"], fallbackLocale: "fr-FR", enabled: true }],
};

function renderPage(edit = true) {
  getMock.mockResolvedValue({
    memory: {
      id: "memory-1",
      name: "Product UI",
      localeCoverage: ["en-US", "fr-FR"],
      capabilities: { edit: { allowed: edit, reason: null } },
    },
  });
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" defaultLocale="en" onError={() => undefined}>
        <TmSettingsPageContent organizationSlug="acme" memoryId="memory-1" />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

describe("TmSettingsPageContent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSettingsMock.mockResolvedValue({ settings });
    updateSettingsMock.mockImplementation(async (_org, _id, body: Partial<MemorySettings>) => ({
      settings: { ...settings, ...body },
    }));
  });

  it("saves each setting by itself and shows what the penalty does", async () => {
    renderPage();
    const penalty = await screen.findByLabelText("Penalty for drafts");
    fireEvent.change(penalty, { target: { value: "5" } });
    expect(screen.getByText(/A draft with exactly the same text scores 95%/)).toBeTruthy();
    fireEvent.click(
      screen.getByRole("switch", { name: "Add translations from projects automatically" }),
    );
    await waitFor(() =>
      expect(updateSettingsMock).toHaveBeenCalledWith("acme", "memory-1", {
        autoAddFromProjects: false,
      }),
    );
    expect(penalty).toHaveProperty("value", "5");
    fireEvent.keyDown(penalty, { key: "Enter" });
    await waitFor(() =>
      expect(updateSettingsMock).toHaveBeenLastCalledWith("acme", "memory-1", { draftPenalty: 5 }),
    );
  });

  it.each(["", "40", "101", "75.5", "abc"])("refuses %j as the minimum match", async (value) => {
    renderPage();
    const minimum = await screen.findByLabelText("Minimum match to suggest");
    fireEvent.change(minimum, { target: { value } });
    expect(screen.queryByText("Enter a whole number from 50 to 100.")).toBeNull();
    fireEvent.keyDown(minimum, { key: "Enter" });
    expect(screen.getByText("Enter a whole number from 50 to 100.")).toBeTruthy();
    expect(updateSettingsMock).not.toHaveBeenCalled();
  });

  it("does not save an unfinished rule", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Add fallback rule" }));
    fireEvent.click(screen.getAllByRole("switch", { name: "On" })[1]!);
    expect(await screen.findByText(/Choose at least one language/)).toBeTruthy();
    expect(updateSettingsMock).not.toHaveBeenCalled();
  });

  it("puts a rule back that could not be removed, and removes it on the next try", async () => {
    updateSettingsMock.mockRejectedValueOnce(new Error("offline"));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Remove rule" }));
    const tryAgain = await screen.findByRole("button", { name: "Try again" });
    expect(screen.getByRole("alert").textContent).toContain(
      "Couldn't save the translation memory settings",
    );
    expect(screen.getByRole("button", { name: "Remove rule" })).toBeTruthy();
    fireEvent.click(tryAgain);
    await waitFor(() => expect(updateSettingsMock).toHaveBeenCalledTimes(2));
    expect(updateSettingsMock).toHaveBeenLastCalledWith("acme", "memory-1", {
      localeFallbacks: [],
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Remove rule" })).toBeNull());
  });

  it("asks for no settings when the person may not change them", async () => {
    renderPage(false);
    expect(await screen.findByText("You can't change this TM's settings")).toBeTruthy();
    expect(getSettingsMock).not.toHaveBeenCalled();
  });
});
