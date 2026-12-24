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
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { goSvcClient, listKeys, createKey, revokeKey } = vi.hoisted(() => {
  const listKeys = vi.fn();
  const createKey = vi.fn();
  const revokeKey = vi.fn();
  return {
    listKeys,
    createKey,
    revokeKey,
    goSvcClient: {
      apiKey: {
        list: vi.fn(async () => ({ apiKeys: [], grantablePermissions: ["jobs:read"] })),
        create: vi.fn(),
        update: vi.fn(),
        revoke: vi.fn(),
      },
      hyperlab: {
        keys: { $get: listKeys, $post: createKey, ":keyId": { $delete: revokeKey } },
      },
    },
  };
});

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: goSvcClient, loading: false }),
}));

import { ApiKeySettingsPageContent } from "./api-keys-page-content";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const SECRET = "hlk_secret_shown_once";
const key = {
  id: "key-1",
  name: "Production website",
  keyPrefix: "hlk_prod",
  lastUsedAt: null,
  revokedAt: null,
  createdAt: "2026-08-12T02:00:00.000Z",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function renderPage(canWrite = true) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <ApiKeySettingsPageContent organizationSlug="acme" hyperlab={{ canWrite }} />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return { ...view, queryClient };
}

/** Everything the caches hold, to prove a secret never got in. */
function cachedState(queryClient: QueryClient) {
  return JSON.stringify([
    queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.state.data),
    queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => [mutation.state.data, mutation.state.variables, mutation.state.context]),
  ]);
}

async function createAndReveal() {
  fireEvent.click(await screen.findByRole("button", { name: "Create Hyperlab key" }));
  fireEvent.change(screen.getByLabelText("Key name"), { target: { value: "Staging" } });
  fireEvent.click(screen.getByRole("button", { name: "Create key" }));
  expect(await screen.findByDisplayValue(SECRET)).toBeInTheDocument();
}

describe("Hyperlab keys in API key settings", () => {
  const writeText = vi.fn();

  beforeEach(() => {
    listKeys.mockImplementation(async () => json({ keys: [key] }));
    createKey.mockImplementation(async () =>
      json({ key: { ...key, id: "key-2", name: "Staging", secret: SECRET } }, 201),
    );
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    window.history.replaceState(null, "", "/org/acme/settings/api-keys");
  });
  afterEach(() => vi.clearAllMocks());

  it("shows a new key once and keeps its secret out of caches, the URL and a reload", async () => {
    writeText.mockResolvedValue(undefined);
    const { queryClient, container, unmount } = renderPage();
    await createAndReveal();
    expect(cachedState(queryClient)).not.toContain(SECRET);
    expect(window.location.href).not.toContain(SECRET);

    fireEvent.click(screen.getByRole("button", { name: "Copy key" }));
    expect(await screen.findByText("Copied")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(SECRET);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByDisplayValue(SECRET)).not.toBeInTheDocument());
    expect(container.innerHTML).not.toContain(SECRET);

    unmount();
    renderPage();
    expect(await screen.findByText("Production website")).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain(SECRET);
  });

  it("keeps the key on screen when copying fails, and confirms before closing it", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    renderPage();
    await createAndReveal();
    fireEvent.click(screen.getByRole("button", { name: "Copy key" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/^Couldn't copy/)),
    );

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(within(confirm).getByText(/create a replacement/)).toBeInTheDocument();
    fireEvent.click(within(confirm).getByRole("button", { name: "Go back to the key" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getByDisplayValue(SECRET)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(await screen.findByRole("button", { name: "Close anyway" }));
    await waitFor(() => expect(screen.queryByDisplayValue(SECRET)).not.toBeInTheDocument());
  });

  it("does not mark a key revoked when revoking fails, and can try again", async () => {
    revokeKey.mockResolvedValueOnce(json({ error: "internal" }, 500));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Revoke Production website" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Revoke key" }));
    expect(await within(dialog).findByText("The key was not revoked")).toBeInTheDocument();
    expect(screen.queryByText("Revoked")).not.toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();

    revokeKey.mockResolvedValueOnce(json({ ok: true }));
    listKeys.mockImplementation(async () =>
      json({ keys: [{ ...key, revokedAt: "2026-12-01T00:00:00.000Z" }] }),
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Revoke key" }));
    expect(await screen.findByText("Revoked")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("lets a read-only member see keys but not create or revoke them", async () => {
    renderPage(false);
    fireEvent.click(await screen.findByRole("button", { name: "Hyperlab keys" }));
    expect(await screen.findByText("Production website")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Revoke/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create Hyperlab key" })).not.toBeInTheDocument();
    expect(window.location.search).toBe("?view=hyperlab");
  });
});
