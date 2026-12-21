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
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const getMock = vi.hoisted(() => vi.fn());
const postMock = vi.hoisted(() => vi.fn());
const releaseMock = vi.hoisted(() => vi.fn());
const revokeMock = vi.hoisted(() => vi.fn());
const toastMock = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }));

vi.mock("sonner", () => ({ toast: toastMock }));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          projects: {
            ":projectId": {
              "ota-distributions": Object.assign(
                {
                  $get: (...args: unknown[]) => getMock(...args),
                  $post: (...args: unknown[]) => postMock(...args),
                },
                {
                  ":distributionId": {
                    release: { $post: (...args: unknown[]) => releaseMock(...args) },
                    rotate: { $post: vi.fn() },
                    revoke: { $post: (...args: unknown[]) => revokeMock(...args) },
                  },
                },
              ),
            },
          },
        },
      },
    },
  },
}));

import { ReleaseDistributionsTab } from "./release-distributions-tab";

function renderPanel(options: { canManage?: boolean } = {}) {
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
  return render(
    <ReleaseDistributionsTab
      organizationSlug="acme"
      projectId="project_1"
      canManage={options.canManage ?? true}
    />,
    { wrapper: Wrapper },
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

function distributionsBody(
  distributions: Array<Record<string, unknown>> = [
    {
      id: "dist_1",
      name: "Mobile JSON",
      publicHash: "a".repeat(32),
      format: "json",
      branchName: "main",
      fileIds: ["file_1"],
      locales: ["fr-FR"],
      destinationId: null,
      destinationName: "Hyperlocalise CDN",
      manifestUrl: "https://ota.test/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/manifest.json",
      revokedAt: null,
      latestRelease: null,
    },
  ],
) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      distributions,
      files: [{ id: "file_1", sourcePath: "messages.json", branchName: "main" }],
      branches: [{ name: "main", title: null }],
      locales: ["en-US", "fr-FR"],
      destinations: [],
    }),
  };
}

describe("ReleaseDistributionsTab", () => {
  it("lists a distribution and releases it", async () => {
    getMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        distributions: [
          {
            id: "dist_1",
            name: "Mobile JSON",
            publicHash: "a".repeat(32),
            format: "json",
            branchName: "main",
            fileIds: ["file_1"],
            locales: ["fr-FR"],
            destinationId: null,
            destinationName: "Hyperlocalise CDN",
            manifestUrl: "https://ota.test/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/manifest.json",
            revokedAt: null,
            latestRelease: null,
          },
        ],
        files: [{ id: "file_1", sourcePath: "messages.json", branchName: "main" }],
        branches: [{ name: "main", title: null }],
        locales: ["en-US", "fr-FR"],
        destinations: [],
      }),
    });
    releaseMock.mockResolvedValue({ ok: true, json: async () => ({ cachePurge: "purged" }) });

    const user = userEvent.setup();
    renderPanel();

    expect(await screen.findByText("Mobile JSON")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Release" }));
    expect(releaseMock).toHaveBeenCalled();
    await vi.waitFor(() => expect(toastMock.success).toHaveBeenCalledWith("Release published."));
    expect(toastMock.warning).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Revoke" }));
    expect(revokeMock).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Revoke this distribution?")).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Revoke" }));
    expect(revokeMock).toHaveBeenCalled();
  });
  it("warns when a release could not purge the CDN cache", async () => {
    getMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        distributions: [
          {
            id: "dist_1",
            name: "Mobile JSON",
            publicHash: "a".repeat(32),
            format: "json",
            branchName: "main",
            fileIds: ["file_1"],
            locales: ["fr-FR"],
            destinationId: null,
            destinationName: "Hyperlocalise CDN",
            manifestUrl: "https://ota.test/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/manifest.json",
            revokedAt: null,
            latestRelease: null,
          },
        ],
        files: [{ id: "file_1", sourcePath: "messages.json", branchName: "main" }],
        branches: [{ name: "main", title: null }],
        locales: ["en-US", "fr-FR"],
        destinations: [],
      }),
    });
    releaseMock.mockResolvedValue({ ok: true, json: async () => ({ cachePurge: "failed" }) });

    const user = userEvent.setup();
    renderPanel();

    await user.click(await screen.findByRole("button", { name: "Release" }));
    await vi.waitFor(() =>
      expect(toastMock.warning).toHaveBeenCalledWith("Release published.", {
        description:
          "The CDN cache could not be cleared, so apps may get the previous files for up to an hour.",
      }),
    );
    expect(toastMock.success).not.toHaveBeenCalled();
  });

  it("shows a truncated hash that copies the full value", async () => {
    getMock.mockResolvedValue(distributionsBody());
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    renderPanel();

    await user.click(await screen.findByRole("button", { name: "Copy the hash of Mobile JSON" }));
    expect(screen.getByText("aaaaaa…aaaa")).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith("a".repeat(32));
  });

  it("hides management actions from read-only members", async () => {
    getMock.mockResolvedValue(distributionsBody());
    renderPanel({ canManage: false });

    expect(await screen.findByText("Mobile JSON")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Release" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Revoke" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New distribution" })).toBeNull();
  });

  it("guides first use and shows no matches for a search that finds nothing", async () => {
    getMock.mockResolvedValueOnce(distributionsBody([]));
    const { unmount } = renderPanel();
    expect(await screen.findByRole("button", { name: "New distribution" })).toBeTruthy();
    unmount();

    getMock.mockResolvedValue(distributionsBody());
    const user = userEvent.setup();
    renderPanel();
    await user.type(
      await screen.findByRole("searchbox", { name: "Search distributions" }),
      "nothing here",
    );
    expect(screen.getByText("No matches")).toBeTruthy();
    await user.click(screen.getAllByRole("button", { name: "Clear filters" })[0]!);
    expect(screen.getByText("Mobile JSON")).toBeTruthy();
  });

  it("offers a retry after a load failure and access denied on 403", async () => {
    getMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    const { unmount } = renderPanel();
    expect(
      await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 }),
    ).toBeTruthy();
    unmount();

    getMock.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });
    renderPanel();
    expect(await screen.findByText("You don't have access to this section")).toBeTruthy();
  }, 10_000);
});
