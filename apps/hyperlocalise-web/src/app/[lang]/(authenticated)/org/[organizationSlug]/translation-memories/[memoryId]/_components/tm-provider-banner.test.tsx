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

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import { providerSyncStatus, syncReason } from "./tm-provider-banner";
import { TranslationMemoryDetailPageContent } from "./translation-memory-detail-page-content";

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = { memory: { get: getMock } };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/app-shell/org-nav-link", () => ({
  OrgNavLink: ({ children, href }: { children?: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const refused = new GoSvcClientError({
  code: "crowdin_auth_invalid",
  message: "Reconnect Crowdin",
  status: 409,
});
const liveMemory = {
  id: "crowdin:tm:42",
  name: "Storefront",
  description: "",
  source: "external_tms",
  externalProviderKind: "crowdin",
  externalUrl: "https://crowdin.example/tm/42",
  localeCoverage: ["en", "fr"],
  segmentCount: 3,
  capabilities: {
    edit: { allowed: false },
    review: { allowed: false },
    delete: { allowed: false },
  },
};

function renderPage(canManageIntegrations = true) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" defaultLocale="en" onError={() => undefined}>
        <TranslationMemoryDetailPageContent
          organizationSlug="acme"
          memoryId="crowdin:tm:42"
          canManageIntegrations={canManageIntegrations}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

const refresh = () => fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

describe("syncReason", () => {
  it.each([
    [409, "crowdin_auth_invalid", "connection"],
    [409, "tms_not_connected", "connection"],
    [409, "tms_request_failed", "connection"],
    [502, "tms_request_failed", "unreachable"],
    [502, "tms_unreachable", "unreachable"],
    [504, "tms_timeout", "timeout"],
    [501, "tms_provider_unsupported", "unsupported"],
    [500, "internal_error", "other"],
  ])("reads a %i %s as %s", (status, code, reason) => {
    const cause = new GoSvcClientError({ code, status, message: "" });
    expect(syncReason(new Error("wrapped", { cause }))).toBe(reason);
  });
});

describe("providerSyncStatus", () => {
  const query = { dataUpdatedAt: 0, error: null, errorUpdatedAt: 0 };
  const stored = (memory: {
    syncState: string;
    lastSyncedAt: string | null;
    lastSyncErrorAt: string | null;
  }) =>
    providerSyncStatus({
      isLive: false,
      memory: { ...memory, lastSyncErrorMessage: "Refused" },
      query,
    });

  it("shows a stored failure until a later sync works", () => {
    const before = "2026-06-05T10:00:00.000Z";
    const after = "2026-06-06T10:00:00.000Z";
    expect(
      stored({ syncState: "error", lastSyncedAt: before, lastSyncErrorAt: after }).failure,
    ).toEqual({ at: after, reason: "other", detail: "Refused" });
    expect(stored({ syncState: "synced", lastSyncedAt: after, lastSyncErrorAt: before })).toEqual({
      lastSyncedAt: after,
      failure: null,
    });
  });
});

describe("a live provider memory's page", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps the memory when a refresh fails, and clears the warning once it works", async () => {
    getMock.mockResolvedValueOnce({ memory: liveMemory });
    renderPage();
    expect(await screen.findByText(/Read from Crowdin/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add entry" })).toBeNull();
    expect(screen.getByText("The entries stay in Crowdin")).toBeTruthy();

    getMock.mockRejectedValueOnce(refused);
    refresh();
    expect(await screen.findByText(/connection to Crowdin is missing or has expired/)).toBeTruthy();
    expect(screen.getByText(/Last successful sync/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Storefront" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Reconnect" }).getAttribute("href")).toBe(
      "/org/acme/integrations",
    );

    getMock.mockResolvedValueOnce({ memory: liveMemory });
    refresh();
    await waitFor(() => expect(screen.queryByText(/missing or has expired/)).toBeNull());
    expect(screen.getByText(/Read from Crowdin/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add entry" })).toBeNull();
  });

  it("names an admin instead of Reconnect for people who may not change integrations", async () => {
    getMock.mockRejectedValue(refused);
    renderPage(false);
    expect(await screen.findByText(/Ask a workspace admin to reconnect Crowdin/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Reconnect" })).toBeNull();
    expect(screen.queryByText(/Last successful sync/)).toBeNull();
  });
});
