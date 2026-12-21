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
const reviewMock = vi.hoisted(() => vi.fn());
const liveReleaseMock = vi.hoisted(() => vi.fn());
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
                    review: { $get: (...args: unknown[]) => reviewMock(...args) },
                    "live-release": { $get: (...args: unknown[]) => liveReleaseMock(...args) },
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
  window.history.replaceState(null, "", "/");
});

function reviewBody(overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      review: {
        previewId: "preview_1",
        format: "json",
        baseline: null,
        totals: {
          publishedFiles: 1,
          publishedEntries: 2,
          added: 2,
          updated: 0,
          removed: 0,
          lostApproval: 0,
          excludedNeverPublished: 1,
        },
        files: [
          {
            exportPath: "/messages.json",
            sourcePath: "messages.json",
            fileId: "file_1",
            added: 2,
            updated: 0,
            removed: 0,
          },
        ],
        locales: [
          {
            locale: "fr-FR",
            isSource: false,
            publishedEntries: 2,
            added: 2,
            updated: 0,
            removed: 0,
            empty: false,
            emptied: false,
            removedFromRelease: false,
          },
        ],
        changes: [
          {
            locale: "fr-FR",
            exportPath: "/messages.json",
            key: "greeting",
            keyId: "key_1",
            change: "added",
            before: null,
            after: "Bonjour",
            removalReason: null,
            exclusionReason: null,
          },
          {
            locale: "fr-FR",
            exportPath: "/messages.json",
            key: "cta",
            keyId: "key_2",
            change: "added",
            before: null,
            after: "Acheter",
            removalReason: null,
            exclusionReason: null,
          },
        ],
        changesTruncated: false,
        exclusions: [
          {
            locale: "fr-FR",
            exportPath: "/messages.json",
            key: "farewell",
            keyId: "key_3",
            reason: "not_approved",
          },
        ],
        exclusionsTruncated: false,
        blockers: [],
        experiments: [],
        ...overrides,
      },
    }),
  };
}

function receipt(overrides: Record<string, unknown> = {}) {
  return {
    releaseId: "release_1",
    sequence: 1,
    releasedAt: "2026-12-21T10:00:00.000Z",
    timestamp: 1766311200000,
    previewId: "preview_1",
    destination: { kind: "hosted" },
    publicHash: "a".repeat(32),
    manifestUrl: "https://ota.test/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/manifest.json",
    exampleContentUrl:
      "https://ota.test/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/content/fr-FR/messages.json",
    ...overrides,
  };
}

function releasedBody(
  body: { cachePurge?: string | null; alreadyPublished?: boolean; receipt?: unknown } = {},
) {
  return {
    ok: true,
    status: body.alreadyPublished ? 200 : 201,
    json: async () => ({
      cachePurge: "purged",
      alreadyPublished: false,
      receipt: receipt(),
      ...body,
    }),
  };
}

function liveReleaseBody(liveRelease: unknown) {
  return { ok: true, status: 200, json: async () => ({ liveRelease }) };
}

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
    releaseMock.mockResolvedValue(releasedBody());

    const user = userEvent.setup();
    renderPanel();

    reviewMock.mockResolvedValue(reviewBody());
    expect(await screen.findByText("Mobile JSON")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Review and release" }));
    const review = await screen.findByRole("dialog");
    expect(
      await within(review).findByText(
        "First release: nothing is live yet, so every string is new.",
      ),
    ).toBeTruthy();
    await user.click(within(review).getByRole("button", { name: "Publish 2 strings" }));
    expect(releaseMock).toHaveBeenCalledWith(
      expect.objectContaining({ json: { previewId: "preview_1" } }),
      { init: { signal: expect.any(AbortSignal) } },
    );
    const receiptView = await within(review).findByTestId("release-receipt");
    expect(within(receiptView).getByText("Release #1 is live")).toBeTruthy();
    expect(
      within(receiptView).getByText(
        "The CDN cache was cleared, so apps get the new files on their next check.",
      ),
    ).toBeTruthy();
    expect(within(receiptView).getByText("Release #1 · timestamp 1766311200000")).toBeTruthy();
    expect(within(receiptView).getByText("Hyperlocalise CDN")).toBeTruthy();
    expect(within(receiptView).getByText("a".repeat(32))).toBeTruthy();
    expect(
      within(receiptView).getByText(
        "https://ota.test/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/content/fr-FR/messages.json",
      ),
    ).toBeTruthy();
    expect(within(receiptView).getByLabelText("Open example file").getAttribute("href")).toBe(
      "https://ota.test/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/content/fr-FR/messages.json",
    );
    expect(toastMock.warning).not.toHaveBeenCalled();
    await user.click(within(review).getByRole("button", { name: "Done" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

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
    releaseMock.mockResolvedValue(releasedBody({ cachePurge: "failed" }));

    const user = userEvent.setup();
    renderPanel();

    reviewMock.mockResolvedValue(reviewBody());
    await user.click(await screen.findByRole("button", { name: "Review and release" }));
    await user.click(await screen.findByRole("button", { name: "Publish 2 strings" }));
    // The upload landed: a cache warning, never a failure or a prompt to publish again.
    const receiptView = await screen.findByTestId("release-receipt");
    expect(within(receiptView).getByText("Release #1 is live")).toBeTruthy();
    expect(within(receiptView).getByText("Files uploaded, cache not cleared")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /publish/i })).toBeNull();
    expect(toastMock.error).not.toHaveBeenCalled();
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
    expect(screen.queryByRole("button", { name: "Review and release" })).toBeNull();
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

describe("release review", () => {
  async function openReview(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: "Review and release" }));
    return screen.findByRole("dialog");
  }

  it("blocks publishing when the release has nothing new", async () => {
    getMock.mockResolvedValue(distributionsBody());
    reviewMock.mockResolvedValue(reviewBody({ blockers: ["no_changes"], changes: [] }));
    const user = userEvent.setup();
    renderPanel();

    const review = await openReview(user);
    expect(
      await within(review).findByText("Nothing to release: apps already have this content."),
    ).toBeTruthy();
    const publish = within(review).getByRole("button", { name: "Publish 2 strings" });
    expect((publish as HTMLButtonElement).disabled).toBe(true);
  });

  it("asks before releasing locales that would lose every live string", async () => {
    getMock.mockResolvedValue(distributionsBody());
    reviewMock.mockResolvedValue(
      reviewBody({
        locales: [
          {
            locale: "de-DE",
            isSource: false,
            publishedEntries: 0,
            added: 0,
            updated: 0,
            removed: 1,
            empty: true,
            emptied: true,
            removedFromRelease: false,
          },
        ],
      }),
    );
    releaseMock.mockResolvedValue(releasedBody());
    const user = userEvent.setup();
    renderPanel();

    const review = await openReview(user);
    expect(await within(review).findByText("Apps will lose every string in de-DE")).toBeTruthy();
    const publish = within(review).getByRole("button", { name: "Publish 2 strings" });
    expect((publish as HTMLButtonElement).disabled).toBe(true);
    await user.click(within(review).getByRole("checkbox", { name: "Release them empty" }));
    expect((publish as HTMLButtonElement).disabled).toBe(false);
    await user.click(publish);
    expect(releaseMock).toHaveBeenCalledWith(
      expect.objectContaining({
        json: { previewId: "preview_1", acknowledgeEmptiedLocales: true },
      }),
      expect.anything(),
    );
  });

  it("reloads the comparison when the content changed during review", async () => {
    getMock.mockResolvedValue(distributionsBody());
    reviewMock.mockResolvedValue(reviewBody());
    releaseMock.mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: "preview_stale", message: "stale" }),
    });
    const user = userEvent.setup();
    renderPanel();

    const review = await openReview(user);
    await user.click(await within(review).findByRole("button", { name: "Publish 2 strings" }));
    await vi.waitFor(() =>
      expect(toastMock.warning).toHaveBeenCalledWith(
        "The content changed while you were reviewing. Check the updated comparison.",
      ),
    );
    await vi.waitFor(() => expect(reviewMock).toHaveBeenCalledTimes(2));
    expect(
      await within(review).findByText("The release changed since you reviewed it"),
    ).toBeTruthy();
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it("sends one release for a double click and shows publishing until it answers", async () => {
    getMock.mockResolvedValue(distributionsBody());
    reviewMock.mockResolvedValue(reviewBody());
    let answer: (value: unknown) => void = () => undefined;
    releaseMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const user = userEvent.setup();
    renderPanel();

    const review = await openReview(user);
    const publish = await within(review).findByRole("button", { name: "Publish 2 strings" });
    await user.dblClick(publish);
    expect(releaseMock).toHaveBeenCalledTimes(1);
    expect(await within(review).findByRole("button", { name: /Publishing/ })).toBeTruthy();
    expect(
      within(review).getByText("Uploading files to Hyperlocalise CDN. Keep this window open."),
    ).toBeTruthy();
    expect(
      (within(review).getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled,
    ).toBe(true);

    answer(releasedBody({ alreadyPublished: true, cachePurge: null }));
    const receiptView = await within(review).findByTestId("release-receipt");
    expect(
      within(receiptView).getByText(
        "This review was already published, so nothing was uploaded again.",
      ),
    ).toBeTruthy();
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("names what stays live when the upload fails, and lets the reviewer retry", async () => {
    getMock.mockResolvedValue(distributionsBody());
    reviewMock.mockResolvedValue(
      reviewBody({
        baseline: {
          releaseId: "release_3",
          sequence: 3,
          releasedAt: "2026-12-20T09:00:00.000Z",
          format: "json",
        },
      }),
    );
    releaseMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => ({
        error: "publish_failed",
        message: "Could not write the CDN snapshot. Check the destination bucket and try again.",
      }),
    });
    liveReleaseMock.mockResolvedValue(
      liveReleaseBody(
        receipt({
          releaseId: "release_3",
          sequence: 3,
          releasedAt: "2026-12-20T09:00:00.000Z",
          previewId: "preview_0",
        }),
      ),
    );
    const user = userEvent.setup();
    renderPanel();

    const review = await openReview(user);
    await user.click(await within(review).findByRole("button", { name: "Publish 2 strings" }));
    expect(await within(review).findByText("Nothing was published")).toBeTruthy();
    expect(
      within(review).getByText(
        "Could not write the CDN snapshot. Check the destination bucket and try again.",
      ),
    ).toBeTruthy();
    expect(await within(review).findByText(/Apps still get release #3/)).toBeTruthy();

    releaseMock.mockResolvedValueOnce(releasedBody({ receipt: receipt({ sequence: 4 }) }));
    await user.click(within(review).getByRole("button", { name: "Try publishing again" }));
    expect(await within(review).findByText("Release #4 is live")).toBeTruthy();
    expect(releaseMock).toHaveBeenCalledTimes(2);
  });

  it("says a first release stays unpublished when publishing fails", async () => {
    getMock.mockResolvedValue(distributionsBody());
    reviewMock.mockResolvedValue(reviewBody());
    releaseMock.mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({ error: "publish_failed", message: "Could not write." }),
    });
    liveReleaseMock.mockResolvedValue(liveReleaseBody(null));
    const user = userEvent.setup();
    renderPanel();

    const review = await openReview(user);
    await user.click(await within(review).findByRole("button", { name: "Publish 2 strings" }));
    expect(
      await within(review).findByText(
        "This distribution is still unpublished, so apps get no strings from it yet.",
      ),
    ).toBeTruthy();
  });

  it("checks whether a timed-out release went live before allowing a retry", async () => {
    getMock.mockResolvedValue(distributionsBody());
    reviewMock.mockResolvedValue(reviewBody());
    releaseMock.mockRejectedValue(new DOMException("timed out", "TimeoutError"));
    liveReleaseMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    renderPanel();

    const review = await openReview(user);
    await user.click(await within(review).findByRole("button", { name: "Publish 2 strings" }));
    // The check failed too: publishing again waits until the live release is known.
    expect(await within(review).findByText("Couldn't confirm the release")).toBeTruthy();
    expect(within(review).queryByRole("button", { name: /^Publish/ })).toBeNull();

    // It did land.
    liveReleaseMock.mockResolvedValueOnce(liveReleaseBody(receipt()));
    await user.click(within(review).getByRole("button", { name: "Check status" }));
    expect(await within(review).findByText("Release #1 is live")).toBeTruthy();
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("allows a retry once a timed-out release turns out not to be live", async () => {
    getMock.mockResolvedValue(distributionsBody());
    reviewMock.mockResolvedValue(reviewBody());
    // A gateway timeout: no error code, so the outcome is unknown.
    releaseMock.mockResolvedValueOnce({ ok: false, status: 504, json: async () => null });
    liveReleaseMock.mockResolvedValue(liveReleaseBody(null));
    const user = userEvent.setup();
    renderPanel();

    const review = await openReview(user);
    await user.click(await within(review).findByRole("button", { name: "Publish 2 strings" }));
    expect(await within(review).findByText("The release didn't reach the CDN.")).toBeTruthy();
    expect(liveReleaseMock).toHaveBeenCalledTimes(1);
    expect(
      (within(review).getByRole("button", { name: "Try publishing again" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it("checks the live release when a successful answer is cut off", async () => {
    getMock.mockResolvedValue(distributionsBody());
    reviewMock.mockResolvedValue(reviewBody());
    releaseMock.mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => {
        throw new TypeError("network error");
      },
    });
    liveReleaseMock.mockResolvedValue(liveReleaseBody(receipt()));
    const user = userEvent.setup();
    renderPanel();

    const review = await openReview(user);
    await user.click(await within(review).findByRole("button", { name: "Publish 2 strings" }));
    expect(await within(review).findByText("Release #1 is live")).toBeTruthy();
    // The status check has its own deadline, so a stalled one can't lock the dialog.
    expect(liveReleaseMock).toHaveBeenCalledWith(expect.anything(), {
      init: { signal: expect.any(AbortSignal) },
    });
    await user.click(within(review).getByRole("button", { name: "Done" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("copies receipt values and says when copying fails", async () => {
    getMock.mockResolvedValue(distributionsBody());
    reviewMock.mockResolvedValue(reviewBody());
    releaseMock.mockResolvedValue(releasedBody({ cachePurge: "customer_cdn" }));
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    renderPanel();

    const review = await openReview(user);
    await user.click(await within(review).findByRole("button", { name: "Publish 2 strings" }));
    const receiptView = await within(review).findByTestId("release-receipt");
    expect(
      within(receiptView).getByText(
        "Your CDN may serve the previous files for up to an hour. Purge its cache to update apps sooner.",
      ),
    ).toBeTruthy();

    writeText.mockResolvedValueOnce(undefined);
    await user.click(within(receiptView).getByRole("button", { name: "Copy Manifest URL" }));
    expect(writeText).toHaveBeenCalledWith(
      "https://ota.test/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/manifest.json",
    );
    await vi.waitFor(() => expect(toastMock.success).toHaveBeenCalledWith("Copied"));

    writeText.mockRejectedValueOnce(new Error("denied"));
    await user.click(within(receiptView).getByRole("button", { name: "Copy Hash" }));
    await vi.waitFor(() =>
      expect(toastMock.error).toHaveBeenCalledWith(
        "Couldn't copy. Select the text and copy it yourself.",
      ),
    );
  });

  it("keeps filters in the URL and the publish count regardless of filters", async () => {
    window.history.replaceState(null, "", "/?review=dist_1&reviewChange=excluded");
    getMock.mockResolvedValue(distributionsBody());
    reviewMock.mockResolvedValue(reviewBody());
    const user = userEvent.setup();
    renderPanel();

    // Coming back from the Content Editor reopens the review with its filters.
    const review = await screen.findByRole("dialog");
    expect(await within(review).findByText("farewell")).toBeTruthy();
    expect(within(review).queryByText("greeting")).toBeNull();
    expect(
      within(review).getByLabelText("Open farewell in the Content Editor").getAttribute("href"),
    ).toBe(
      "/org/acme/projects/project_1/files/content-editor?sourcePath=messages.json&locale=fr-FR&branch=main&segment=key_3",
    );

    await user.click(within(review).getByRole("button", { name: "Added" }));
    expect(await within(review).findByText("greeting")).toBeTruthy();
    expect(window.location.search).toBe("?review=dist_1&reviewChange=added");
    expect(within(review).getByRole("button", { name: "Publish 2 strings" })).toBeTruthy();

    await user.click(within(review).getByRole("button", { name: "Cancel" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(window.location.search).toBe("");
  });

  it("lets read-only members review changes without publishing", async () => {
    getMock.mockResolvedValue(distributionsBody());
    reviewMock.mockResolvedValue(reviewBody());
    const user = userEvent.setup();
    renderPanel({ canManage: false });

    await user.click(await screen.findByRole("button", { name: "Review changes" }));
    const review = await screen.findByRole("dialog");
    expect(await within(review).findByText("greeting")).toBeTruthy();
    expect(within(review).getByText("Publishes 2 strings in 1 file")).toBeTruthy();
    expect(within(review).queryByRole("button", { name: /^Publish/ })).toBeNull();
    expect(releaseMock).not.toHaveBeenCalled();
  });
});
