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
const patchMock = vi.hoisted(() => vi.fn());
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
                    $patch: (...args: unknown[]) => patchMock(...args),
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

let currentQueryClient: QueryClient | null = null;

function queryClientForTest() {
  return currentQueryClient;
}

function renderPanel(options: { canManage?: boolean } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  currentQueryClient = queryClient;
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
  describe("settings", () => {
    const liveDistribution = {
      id: "dist_1",
      name: "Mobile JSON",
      publicHash: "a".repeat(32),
      format: "json",
      branchName: "main",
      fileIds: ["file_1"],
      locales: ["fr-FR", "de-DE"],
      destinationId: null,
      destinationName: "Hyperlocalise CDN",
      manifestUrl: "https://ota.test/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/manifest.json",
      revokedAt: null,
      latestRelease: {
        releasedAt: "2026-12-01T10:00:00.000Z",
        status: "success",
        published: { format: "json", locales: ["fr-FR", "de-DE"], files: ["/messages.json"] },
      },
      unreleasedChanges: [],
    };

    function settingsBody(distribution: Record<string, unknown>) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          distributions: [distribution],
          files: [
            { id: "file_1", sourcePath: "messages.json", branchName: "main" },
            { id: "file_2", sourcePath: "checkout.json", branchName: "main" },
            { id: "file_3", sourcePath: "other.json", branchName: "feature" },
          ],
          branches: [{ name: "main", title: null }],
          locales: ["en-US", "fr-FR", "de-DE"],
          destinations: [],
        }),
      };
    }

    it("prefills settings, shows removals and saves only changed fields", async () => {
      getMock.mockResolvedValue(settingsBody(liveDistribution));
      patchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
      const user = userEvent.setup();
      renderPanel();

      await user.click(await screen.findByRole("button", { name: "Settings of Mobile JSON" }));
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByText("Published version")).toBeTruthy();
      expect((within(dialog).getByLabelText("Name") as HTMLInputElement).value).toBe("Mobile JSON");
      const branch = within(dialog).getByLabelText("Branch") as HTMLInputElement;
      expect(branch.value).toBe("main");
      expect(branch.disabled).toBe(true);
      expect(within(dialog).queryByText("other.json")).toBeNull();
      expect(
        within(dialog).getByRole("combobox", { name: "Destination" }).hasAttribute("disabled") ||
          within(dialog)
            .getByRole("combobox", { name: "Destination" })
            .getAttribute("aria-disabled") === "true" ||
          within(dialog)
            .getByRole("combobox", { name: "Destination" })
            .hasAttribute("data-disabled"),
      ).toBe(true);

      const save = within(dialog).getByRole("button", { name: "Save changes" });
      expect((save as HTMLButtonElement).disabled).toBe(true);

      await user.click(within(dialog).getByRole("checkbox", { name: "de-DE" }));
      expect(within(dialog).getByText(/Removed: de-DE/)).toBeTruthy();
      await user.click(within(dialog).getByRole("checkbox", { name: "checkout.json" }));

      await user.click(save);
      await vi.waitFor(() => expect(patchMock).toHaveBeenCalled());
      expect(patchMock.mock.calls[0]?.[0]).toEqual({
        param: { organizationSlug: "acme", projectId: "project_1", distributionId: "dist_1" },
        json: { fileIds: ["file_1", "file_2"], locales: ["fr-FR"] },
      });
      expect(releaseMock).not.toHaveBeenCalled();
      await vi.waitFor(() =>
        expect(toastMock.success).toHaveBeenCalledWith("Settings saved. Release to deliver them."),
      );
    });

    it("shows a save error in the dialog and asks before discarding changes", async () => {
      getMock.mockResolvedValue(settingsBody(liveDistribution));
      patchMock.mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ error: "locales_not_in_project", message: "Choose locales." }),
      });
      const user = userEvent.setup();
      renderPanel();

      await user.click(await screen.findByRole("button", { name: "Settings of Mobile JSON" }));
      const dialog = await screen.findByRole("dialog");
      const name = within(dialog).getByLabelText("Name");
      await user.clear(name);
      await user.type(name, "Mobile app");
      await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
      expect(await within(dialog).findByText("Choose locales.")).toBeTruthy();

      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
      const confirm = await screen.findByRole("alertdialog");
      await user.click(within(confirm).getByRole("button", { name: "Keep editing" }));
      expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Mobile app");

      await user.click(screen.getByRole("button", { name: "Cancel" }));
      await user.click(
        within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Discard" }),
      );
      await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    it("marks unreleased changes and keeps revoked distributions read-only", async () => {
      getMock.mockResolvedValue(
        settingsBody({ ...liveDistribution, unreleasedChanges: ["format", "locales"] }),
      );
      const user = userEvent.setup();
      const { unmount } = renderPanel();
      expect(await screen.findByText("Unreleased changes")).toBeTruthy();
      await user.click(screen.getByRole("button", { name: "Settings of Mobile JSON" }));
      expect(await screen.findByText("Saved changes not released yet")).toBeTruthy();
      expect(
        screen.getByText(
          "Changed since the last release: format and locales. Release the distribution to deliver them.",
        ),
      ).toBeTruthy();
      unmount();

      getMock.mockResolvedValue(
        settingsBody({
          ...liveDistribution,
          manifestUrl: null,
          revokedAt: "2026-12-02T10:00:00.000Z",
        }),
      );
      renderPanel();
      await user.click(await screen.findByRole("button", { name: "Settings of Mobile JSON" }));
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByText("This distribution is revoked")).toBeTruthy();
      expect((within(dialog).getByLabelText("Name") as HTMLInputElement).disabled).toBe(true);
      expect(within(dialog).queryByRole("button", { name: "Save changes" })).toBeNull();
      expect(within(dialog).getAllByRole("button", { name: "Close" }).length).toBeGreaterThan(0);
    });
    it("keeps the opening values when the list refreshes and locks fields while saving", async () => {
      getMock.mockResolvedValue(settingsBody(liveDistribution));
      let finishSave: (value: unknown) => void = () => undefined;
      patchMock.mockReturnValue(
        new Promise((resolve) => {
          finishSave = resolve;
        }),
      );
      const user = userEvent.setup();
      renderPanel();

      await user.click(await screen.findByRole("button", { name: "Settings of Mobile JSON" }));
      const dialog = await screen.findByRole("dialog");
      await user.click(within(dialog).getByRole("checkbox", { name: "de-DE" }));

      // Another member renames the distribution and the list refreshes.
      getMock.mockResolvedValue(settingsBody({ ...liveDistribution, name: "Renamed elsewhere" }));
      await queryClientForTest()?.invalidateQueries();
      await vi.waitFor(() => expect(getMock).toHaveBeenCalledTimes(2));

      await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
      await vi.waitFor(() => expect(patchMock).toHaveBeenCalled());
      expect(patchMock.mock.calls[0]?.[0]).toMatchObject({ json: { locales: ["fr-FR"] } });
      expect(patchMock.mock.calls[0]?.[0].json).not.toHaveProperty("name");

      expect((within(dialog).getByLabelText("Name") as HTMLInputElement).disabled).toBe(true);
      expect(
        within(dialog).getByRole("checkbox", { name: "fr-FR" }).hasAttribute("data-disabled"),
      ).toBe(true);

      finishSave({ ok: true, json: async () => ({}) });
      await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });
  });
});
