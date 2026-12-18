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
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { AccessTokenSummary } from "./access-token-lifecycle";

const { listMock, updateMock } = vi.hoisted(() => ({
  updateMock: vi.fn(),
  listMock: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      apiKey: {
        list: (...args: unknown[]) => listMock(...args),
        create: vi.fn(),
        update: (...args: unknown[]) => updateMock(...args),
        revoke: vi.fn(),
      },
    },
    loading: false,
  }),
}));

import { ApiKeySettingsPageContent } from "./api-keys-page-content";

function createKey(overrides: Partial<AccessTokenSummary> = {}): AccessTokenSummary {
  return {
    id: "key_1",
    name: "Production CI",
    keyPrefix: "hl_AbCd",
    permissions: ["jobs:read", "jobs:write", "files:read", "files:write"],
    lastUsedAt: null,
    revokedAt: null,
    createdAt: "2026-08-01T15:30:00.000Z",
    owner: {
      userId: "user_1",
      email: "me@example.com",
      firstName: null,
      lastName: null,
    },
    ...overrides,
  };
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <IntlProvider locale="en" messages={{}}>
          {children}
        </IntlProvider>
      </QueryClientProvider>
    );
  }

  return render(<ApiKeySettingsPageContent organizationSlug="acme" />, { wrapper: Wrapper });
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("ApiKeySettingsPageContent", () => {
  it("saves changed permissions for an existing key", async () => {
    listMock.mockResolvedValue({
      apiKeys: [createKey()],
      grantablePermissions: ["jobs:read", "jobs:write", "files:read", "files:write"],
    });
    updateMock.mockResolvedValue(undefined);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "files:write" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(updateMock).toHaveBeenCalledWith("acme", "key_1", [
        "jobs:read",
        "jobs:write",
        "files:read",
      ]),
    );
  });

  it("opens a new key with every grantable permission, once they have loaded", async () => {
    let resolveList: (value: unknown) => void = () => {};
    listMock.mockReturnValue(
      new Promise((resolve) => {
        resolveList = resolve;
      }),
    );
    renderPage();
    const createButton = screen.getByRole("button", { name: "Create key" });
    expect(createButton).toBeDisabled();

    resolveList({ apiKeys: [], grantablePermissions: ["jobs:read", "files:read"] });
    await waitFor(() => expect(createButton).toBeEnabled());
    fireEvent.click(createButton);
    expect(await screen.findByRole("checkbox", { name: "jobs:read" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "files:read" })).toBeChecked();
  });

  it("shows last-used state for organization API keys", async () => {
    listMock.mockResolvedValue({
      apiKeys: [
        createKey(),
        createKey({
          id: "key_2",
          name: "Used key",
          lastUsedAt: "2026-08-02T09:00:00.000Z",
        }),
      ],
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Production CI")).toBeInTheDocument();
    });
    expect(screen.queryByText(/Created Aug 1, 2026/)).not.toBeInTheDocument();
    expect(screen.getByText("Never")).toBeInTheDocument();
    expect(screen.getByText(/Aug 2, 2026/)).toBeInTheDocument();
  });

  it("keeps revoked organization API keys out of the compatibility list", async () => {
    listMock.mockResolvedValue({
      apiKeys: [
        createKey({
          id: "key_revoked",
          name: "Retired key",
          revokedAt: "2026-08-03T12:00:00.000Z",
        }),
      ],
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("No API keys yet")).toBeInTheDocument();
    });
    expect(screen.queryByText("Retired key")).not.toBeInTheDocument();
  });
});
