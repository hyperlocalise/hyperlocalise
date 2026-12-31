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
import { act, cleanup, render, screen, within } from "@testing-library/react";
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
const rotateMock = vi.hoisted(() => vi.fn());
const moveMock = vi.hoisted(() => vi.fn());
const impactMock = vi.hoisted(() => vi.fn());
const releasesMock = vi.hoisted(() => vi.fn());
const comparisonMock = vi.hoisted(() => vi.fn());
const checkMock = vi.hoisted(() => vi.fn());
const cleanupMock = vi.hoisted(() => vi.fn());
const deleteLocationMock = vi.hoisted(() => vi.fn());
const createDestinationMock = vi.hoisted(() => vi.fn());
const toastMock = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }));

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    usePathname: () => null,
    useSearchParams: () =>
      new URLSearchParams(
        useSyncExternalStore(
          (onChange) => {
            window.addEventListener("popstate", onChange);
            return () => window.removeEventListener("popstate", onChange);
          },
          () => window.location.search,
        ),
      ),
  };
});

vi.mock("sonner", () => ({ toast: toastMock }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = { settings: { createCdnDestination: createDestinationMock } };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});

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
                  check: { $post: (...args: unknown[]) => checkMock(...args) },
                  ":distributionId": {
                    $patch: (...args: unknown[]) => patchMock(...args),
                    release: { $post: (...args: unknown[]) => releaseMock(...args) },
                    review: { $get: (...args: unknown[]) => reviewMock(...args) },
                    "live-release": { $get: (...args: unknown[]) => liveReleaseMock(...args) },
                    releases: {
                      $get: (...args: unknown[]) => releasesMock(...args),
                      ":releaseId": {
                        comparison: { $get: (...args: unknown[]) => comparisonMock(...args) },
                      },
                    },
                    impact: { $get: (...args: unknown[]) => impactMock(...args) },
                    rotate: { $post: (...args: unknown[]) => rotateMock(...args) },
                    move: { $post: (...args: unknown[]) => moveMock(...args) },
                    cleanup: { $post: (...args: unknown[]) => cleanupMock(...args) },
                    locations: {
                      ":locationId": {
                        $delete: (...args: unknown[]) => deleteLocationMock(...args),
                      },
                    },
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

vi.mock("@/components/app-shell/store/use-app-shell-breadcrumb", () => ({
  useAppShellBreadcrumbOverride: vi.fn(),
  useAppShellBreadcrumbAppend: vi.fn(),
}));

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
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
            excluded: {
              untranslated: 1,
              not_approved: 1,
              waiting_for_reviews: 1,
              source_outdated: 0,
            },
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

/** What the browser does for Back, which happy-dom can't. */
function goTo(url: string) {
  act(() => {
    window.history.replaceState(null, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
}

/** Opens the "…" menu of a row or of the page, and picks an action in it. */
async function pick(user: ReturnType<typeof userEvent.setup>, action: string) {
  await user.click(await screen.findByRole("button", { name: /^(Actions for|More actions)/ }));
  await user.click(await screen.findByRole("menuitem", { name: action }));
}

/** Ticks or unticks one row of a field that holds several, and closes its list. */
async function tick(
  user: ReturnType<typeof userEvent.setup>,
  dialog: HTMLElement,
  field: RegExp,
  option: RegExp | string,
) {
  await user.click(within(dialog).getByRole("button", { name: field }));
  await user.click(await screen.findByRole("option", { name: option }));
  await user.keyboard("{Escape}");
  await vi.waitFor(() => expect(screen.queryByRole("option")).toBeNull());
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
    await user.click(screen.getByRole("button", { name: "Review first release" }));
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
    await user.click(await screen.findByRole("button", { name: "Review first release" }));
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

    // The hash is a column that people turn on.
    await user.click(await screen.findByRole("button", { name: /columns/i }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "Hash" }));
    await user.keyboard("{Escape}");
    await user.click(await screen.findByRole("button", { name: /Copy the hash of Mobile JSON$/ }));
    expect(screen.getByText("aaaaaa…aaaa")).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith("a".repeat(32));
  });

  it("hides management actions from read-only members", async () => {
    getMock.mockResolvedValue(distributionsBody());
    renderPanel({ canManage: false });

    expect(await screen.findByText("Mobile JSON")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Review first release" })).toBeNull();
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
    expect(screen.getByText("No distributions match “nothing here”")).toBeTruthy();
    await user.click(screen.getByText("Clear search"));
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

      await pick(user, "Settings");
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByText("Published version")).toBeTruthy();
      expect((within(dialog).getByLabelText("Name") as HTMLInputElement).value).toBe("Mobile JSON");
      expect(
        within(within(dialog).getByRole("group", { name: "Branch" })).getByRole("button", {
          name: "main",
        }),
      ).toBeDisabled();
      expect(within(dialog).queryByText("other.json")).toBeNull();
      expect(within(dialog).getByRole("button", { name: /^Destination/ })).toBeDisabled();

      const save = within(dialog).getByRole("button", { name: "Save changes" });
      expect((save as HTMLButtonElement).disabled).toBe(true);

      await tick(user, dialog, /^Languages/, /German/);
      expect(within(dialog).getByText(/^Removed:/)).toHaveTextContent("German (Germany)");
      await tick(user, dialog, /^Source files/, "checkout.json");

      await user.click(save);
      await vi.waitFor(() => expect(patchMock).toHaveBeenCalled());
      expect(patchMock.mock.calls[0]?.[0]).toEqual({
        param: { organizationSlug: "acme", projectId: "project_1", distributionId: "dist_1" },
        json: { fileIds: ["file_1", "file_2"], locales: ["fr-FR"] },
      });
      expect(releaseMock).not.toHaveBeenCalled();
      const row = (await screen.findByText("Mobile JSON")).closest("tr")!;
      expect(await within(row).findByText("Saved")).toBeInTheDocument();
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

      await pick(user, "Settings");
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
      expect(await screen.findByText("Format, Languages")).toBeTruthy();
      await pick(user, "Settings");
      expect(await screen.findByText("Saved changes not released yet")).toBeTruthy();
      expect(
        screen.getByText(
          "Changed since the last release: format and languages. Release the distribution to deliver them.",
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
      await pick(user, "Settings");
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByText("This distribution is revoked")).toBeTruthy();
      expect(within(dialog).queryByRole("textbox", { name: "Name" })).toBeNull();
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

      await pick(user, "Settings");
      const dialog = await screen.findByRole("dialog");
      await tick(user, dialog, /^Languages/, /German/);

      // Another member renames the distribution and the list refreshes.
      getMock.mockResolvedValue(settingsBody({ ...liveDistribution, name: "Renamed elsewhere" }));
      await queryClientForTest()?.invalidateQueries();
      await vi.waitFor(() => expect(getMock).toHaveBeenCalledTimes(2));

      await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
      await vi.waitFor(() => expect(patchMock).toHaveBeenCalled());
      expect(patchMock.mock.calls[0]?.[0]).toMatchObject({ json: { locales: ["fr-FR"] } });
      expect(patchMock.mock.calls[0]?.[0].json).not.toHaveProperty("name");

      expect((within(dialog).getByLabelText("Name") as HTMLInputElement).disabled).toBe(true);
      expect(within(dialog).getByRole("button", { name: /^Languages/ })).toBeDisabled();

      finishSave({ ok: true, json: async () => ({}) });
      await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });
  });
});

describe("release review", () => {
  async function openReview(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: "Review first release" }));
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
            excluded: {
              untranslated: 1,
              not_approved: 1,
              waiting_for_reviews: 1,
              source_outdated: 0,
            },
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
    expect(await within(receiptView).findByText("Copied")).toBeTruthy();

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

    await user.click(within(review).getByRole("radio", { name: /^Added/ }));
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

  const HASH = "a".repeat(32);
  const LIVE_URL = `https://ota.test/${HASH}/manifest.json`;
  const ok = (body: unknown, status = 200) => ({ ok: true, status, json: async () => body });
  const refused = (status: number, body: unknown) => ({
    ok: false,
    status,
    json: async () => body,
  });

  function liveDistribution(overrides: Record<string, unknown> = {}) {
    return {
      id: "dist_1",
      name: "Mobile JSON",
      publicHash: HASH,
      format: "json",
      branchName: "main",
      fileIds: ["file_1"],
      locales: ["fr-FR"],
      destinationId: null,
      destinationName: "Hyperlocalise CDN",
      manifestUrl: LIVE_URL,
      revokedAt: null,
      createdAt: "2026-12-01T08:00:00.000Z",
      latestRelease: {
        sequence: 3,
        releasedAt: "2026-12-02T10:00:00.000Z",
        status: "success",
        published: { format: "json", locales: ["fr-FR"], files: ["/messages.json"] },
      },
      unreleasedChanges: [],
      retiredLocations: [],
      ...overrides,
    };
  }

  const DESTINATION = {
    id: "dest_1",
    name: "EU bucket",
    publicBaseUrl: "https://eu.example.com/i18n/",
    bucket: "acme-eu",
    region: "eu-west-1",
  };

  function listBody(distributions: unknown[], destinations: unknown[] = []) {
    return ok({
      distributions,
      files: [
        { id: "file_1", sourcePath: "messages.json", branchName: "main" },
        { id: "file_2", sourcePath: "app/checkout.json", branchName: "main" },
        { id: "file_3", sourcePath: "web/checkout.json", branchName: "main" },
      ],
      branches: [{ name: "main", title: null }],
      locales: ["en-US", "fr-FR"],
      destinations,
      hostedPublicBaseUrl: "https://ota.test",
    });
  }

  const IMPACT = {
    impact: {
      live: { receipt: { releaseId: "release_3", sequence: 3, manifestUrl: LIVE_URL } },
      experiments: [
        {
          id: "exp_1",
          name: "Checkout copy",
          status: "active",
          startAt: "2026-12-01T00:00:00.000Z",
          endAt: "2027-01-01T00:00:00.000Z",
          variantKeys: ["treatment"],
        },
      ],
    },
  };

  function openByLink() {
    window.history.replaceState(null, "", "/?distribution=dist_1");
    renderPanel();
  }

  describe("creating", () => {
    async function openCreate(user: ReturnType<typeof userEvent.setup>) {
      await user.click(await screen.findByRole("button", { name: "New distribution" }));
      return screen.findByRole("dialog", { name: "New distribution" });
    }

    it("creates a hosted JSON distribution and shows it as unreleased", async () => {
      const created = liveDistribution({ id: "dist_2", manifestUrl: null, latestRelease: null });
      getMock.mockResolvedValueOnce(listBody([])).mockResolvedValue(listBody([created]));
      postMock.mockResolvedValue(ok({ distribution: { id: "dist_2" } }, 201));
      reviewMock.mockResolvedValue(reviewBody());
      impactMock.mockResolvedValue(ok({ impact: { live: null, experiments: [] } }));
      const user = userEvent.setup();
      renderPanel();
      const element = await openCreate(user);
      const dialog = within(element);

      await user.click(dialog.getByRole("button", { name: "Create distribution" }));
      expect(dialog.getByText("Enter a name.")).toBeTruthy();
      expect(dialog.getByText("Select at least one source file.")).toBeTruthy();
      expect(dialog.getByText("Select at least one language.")).toBeTruthy();

      await user.type(dialog.getByLabelText("Name"), "Mobile JSON");
      await tick(user, element, /^Source files/, "messages.json");
      await tick(user, element, /^Languages/, /French/);
      await user.click(dialog.getByRole("button", { name: "Create distribution" }));

      expect(postMock).toHaveBeenCalledWith(
        expect.objectContaining({
          json: {
            name: "Mobile JSON",
            format: "json",
            branchName: "main",
            fileIds: ["file_1"],
            locales: ["fr-FR"],
            destinationId: null,
          },
        }),
      );
      const detail = within(await screen.findByTestId("distribution-detail"));
      expect(detail.getByText("Apps get nothing yet")).toBeTruthy();
      expect(await detail.findByText("approved strings")).toBeTruthy();
      expect(detail.getByText(/^3 strings stay out/)).toBeTruthy();
      expect(detail.queryByText("Address")).toBeNull();
      expect(detail.getByRole("button", { name: "Review first release" })).toBeTruthy();
    });

    it("checks Android names, adds storage without losing the draft and retries", async () => {
      getMock.mockResolvedValueOnce(listBody([])).mockResolvedValue(listBody([], [DESTINATION]));
      checkMock.mockResolvedValue(
        ok({
          check: {
            resourceNameCollisions: [
              { name: "a_b", keys: ["a.b", "a/b"], sourcePath: "messages.json" },
            ],
          },
        }),
      );
      createDestinationMock
        .mockRejectedValueOnce(
          new GoSvcClientError({
            code: "destination_probe_failed",
            message: "Could not access the S3 bucket with these credentials.",
            details: { reason: "access_denied" },
          }),
        )
        .mockResolvedValue({ id: "dest_1", name: "EU bucket" });
      postMock.mockResolvedValue(refused(503, { error: "unavailable", message: "Try later." }));
      const user = userEvent.setup();
      renderPanel();
      const element = await openCreate(user);
      const dialog = within(element);
      await user.type(dialog.getByLabelText("Name"), "Android");
      await tick(user, element, /^Languages/, /English/);
      await user.click(dialog.getByRole("combobox", { name: "Format" }));
      await user.click(await screen.findByRole("option", { name: "Android XML" }));
      await tick(user, element, /^Source files/, "messages.json");
      expect(await dialog.findByText("a.b and a/b become a_b (messages.json)")).toBeTruthy();
      expect(
        dialog.getByRole<HTMLButtonElement>("button", { name: "Create distribution" }).disabled,
      ).toBe(true);

      checkMock.mockResolvedValue(ok({ check: { resourceNameCollisions: [] } }));
      await tick(user, element, /^Source files/, "messages.json");
      await tick(user, element, /^Source files/, "app/checkout.json");
      await vi.waitFor(() =>
        expect(
          dialog.getByRole<HTMLButtonElement>("button", { name: "Create distribution" }).disabled,
        ).toBe(false),
      );
      await user.click(dialog.getByRole("button", { name: /^Destination/ }));
      await user.click(await screen.findByRole("option", { name: "Connect S3 storage" }));
      const storage = within(await screen.findByRole("dialog", { name: "Connect storage" }));
      await user.type(storage.getByLabelText("Destination name"), "EU bucket");
      await user.type(storage.getByLabelText("Bucket"), "acme-eu");
      await user.type(storage.getByLabelText("Public base URL"), "https://eu.example.com");
      await user.type(storage.getByLabelText("Access key ID"), "example-access-key");
      await user.type(storage.getByLabelText("Secret access key"), "example-secret-key");
      await user.click(storage.getByRole("button", { name: "Verify and select" }));
      expect(await storage.findByText(/do not have enough access to this bucket/)).toBeTruthy();
      await user.click(storage.getByRole("button", { name: "Try again" }));

      expect(
        await dialog.findByRole("button", { name: /^Destination:\s*EU bucket/ }),
      ).toBeInTheDocument();
      expect(dialog.getByText("Bucket verified")).toBeInTheDocument();
      await user.click(dialog.getByRole("button", { name: "Create distribution" }));
      expect(await dialog.findByText("Try later.")).toBeTruthy();
      await user.click(dialog.getByRole("button", { name: "Create distribution" }));
      expect(postMock).toHaveBeenCalledTimes(2);
      expect(postMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          json: {
            name: "Android",
            format: "android_xml",
            branchName: "main",
            fileIds: ["file_2"],
            locales: ["en-US"],
            destinationId: "dest_1",
          },
        }),
      );
    }, 20_000);

    it("blocks duplicate export names and confirms discarding", async () => {
      getMock.mockResolvedValue(listBody([]));
      const user = userEvent.setup();
      renderPanel();
      const element = await openCreate(user);
      const dialog = within(element);
      await tick(user, element, /^Source files/, "app/checkout.json");
      await tick(user, element, /^Source files/, "web/checkout.json");
      expect(
        dialog.getByText(/^app\/checkout.json and web\/checkout.json export as checkout.json/),
      ).toBeTruthy();
      expect(
        dialog.getByRole<HTMLButtonElement>("button", { name: "Create distribution" }).disabled,
      ).toBe(true);

      await user.click(dialog.getByRole("button", { name: "Cancel" }));
      const confirm = within(await screen.findByRole("alertdialog"));
      await user.click(confirm.getByRole("button", { name: "Keep editing" }));
      expect(
        dialog.getByText(/^app\/checkout.json and web\/checkout.json export as checkout.json/),
      ).toBeTruthy();
      await user.click(dialog.getByRole("button", { name: "Cancel" }));
      await user.click(
        within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Discard" }),
      );
      await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(postMock).not.toHaveBeenCalled();
    });
  });

  describe("moving", () => {
    it("shows a distribution once after its review and its settings were open", async () => {
      getMock.mockResolvedValue(listBody([liveDistribution()]));
      impactMock.mockResolvedValue(ok(IMPACT));
      reviewMock.mockResolvedValue(reviewBody());
      const user = userEvent.setup();
      openByLink();

      for (const button of [/^Review/, "Settings"]) {
        await user.click(await screen.findByRole("button", { name: button }));
        await screen.findByRole("dialog");
        expect(screen.getAllByTestId("distribution-detail")).toHaveLength(1);
        await user.keyboard("{Escape}");
        await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(screen.getAllByTestId("distribution-detail")).toHaveLength(1);
      }
    });

    it("previews both URLs and shows the final one only after the move", async () => {
      getMock.mockResolvedValue(listBody([liveDistribution()], [DESTINATION]));
      impactMock.mockResolvedValue(ok(IMPACT));
      moveMock.mockResolvedValueOnce(
        refused(409, { error: "move_public_url_unverified", message: "The URL is not serving." }),
      );
      const user = userEvent.setup();
      openByLink();
      await pick(user, "Move");
      const dialog = within(await screen.findByRole("dialog"));
      expect(await dialog.findByRole("link", { name: "Checkout copy" })).toBeTruthy();
      await user.click(dialog.getByRole("button", { name: "Copy and move" }));
      expect(dialog.getByText("Choose where to move it")).toBeTruthy();
      expect(moveMock).not.toHaveBeenCalled();
      await user.click(dialog.getByRole("button", { name: /^Move to/ }));
      await user.click(await screen.findByRole("option", { name: /EU bucket/ }));
      expect(dialog.getByText(LIVE_URL)).toBeTruthy();
      expect(dialog.getByText(`https://eu.example.com/i18n/${HASH}/manifest.json`)).toBeTruthy();

      await user.click(dialog.getByRole("button", { name: "Copy and move" }));
      expect(moveMock).toHaveBeenCalledWith(
        expect.objectContaining({ json: { destinationId: "dest_1", releaseId: "release_3" } }),
      );
      expect(await dialog.findByText("Nothing changed")).toBeTruthy();
      expect(dialog.queryByText("Moved. The new URL is live.")).toBeNull();

      moveMock.mockResolvedValueOnce(
        ok({
          distribution: liveDistribution({
            destinationId: "dest_1",
            manifestUrl: `https://eu.example.com/i18n/${HASH}/manifest.json`,
          }),
          previousManifestUrl: LIVE_URL,
          cachePurge: "customer_cdn",
        }),
      );
      await user.click(await dialog.findByRole("button", { name: "Try again" }));
      expect(await dialog.findByText("Moved. The new URL is live.")).toBeTruthy();
      expect(dialog.getByText("Previous manifest URL")).toBeTruthy();
    });

    it("deletes the files a move left behind after a confirmation", async () => {
      getMock.mockResolvedValue(
        listBody([
          liveDistribution({
            retiredLocations: [
              {
                id: "loc_1",
                hosted: false,
                destinationName: "EU bucket",
                bucket: "acme-eu",
                publicHash: HASH,
                manifestUrl: `https://eu.example.com/${HASH}/manifest.json`,
                reason: "moved",
                retiredAt: "2026-12-03T10:00:00.000Z",
                cleanedAt: null,
                connectionRemoved: false,
              },
            ],
          }),
        ]),
      );
      impactMock.mockResolvedValue(ok(IMPACT));
      deleteLocationMock.mockResolvedValue(ok({}));
      const user = userEvent.setup();
      openByLink();
      expect(await screen.findByText("Still serving")).toBeTruthy();
      await user.click(screen.getByRole("button", { name: "Delete files" }));
      const confirm = within(await screen.findByRole("alertdialog"));
      expect(deleteLocationMock).not.toHaveBeenCalled();
      await user.click(confirm.getByRole("button", { name: "Delete files" }));
      expect(deleteLocationMock).toHaveBeenCalledWith({
        param: expect.objectContaining({ distributionId: "dist_1", locationId: "loc_1" }),
      });
    });
  });

  describe("rotating and revoking", () => {
    it("rotates the hash on screen once and reports leftover files", async () => {
      getMock.mockResolvedValue(listBody([liveDistribution()]));
      impactMock.mockResolvedValue(ok(IMPACT));
      const next = "b".repeat(32);
      rotateMock.mockResolvedValue(
        ok({
          distribution: liveDistribution({
            publicHash: next,
            manifestUrl: `https://ota.test/${next}/manifest.json`,
          }),
          cachePurge: "failed",
          cleanup: "incomplete",
        }),
      );
      const user = userEvent.setup();
      openByLink();
      await pick(user, "Rotate hash");
      const dialog = within(await screen.findByRole("alertdialog"));
      expect(await dialog.findByRole("link", { name: "Checkout copy" })).toBeTruthy();
      expect(rotateMock).not.toHaveBeenCalled();
      await user.dblClick(dialog.getByRole("button", { name: "Rotate hash" }));

      expect(await dialog.findByText("Hash rotated")).toBeTruthy();
      expect(rotateMock).toHaveBeenCalledTimes(1);
      expect(rotateMock).toHaveBeenCalledWith(
        expect.objectContaining({ json: { expectedHash: HASH } }),
      );
      expect(dialog.getByText(next)).toBeTruthy();
      expect(dialog.getByText("Some old files are still there")).toBeTruthy();
    });

    it("keeps the live URL on screen when a rotation cannot copy", async () => {
      getMock.mockResolvedValue(listBody([liveDistribution()]));
      impactMock.mockResolvedValue(ok(IMPACT));
      rotateMock.mockResolvedValue(refused(503, { error: "publish_failed", message: "No write." }));
      const user = userEvent.setup();
      openByLink();
      await pick(user, "Rotate hash");
      const dialog = within(await screen.findByRole("alertdialog"));
      await dialog.findByRole("link", { name: "Checkout copy" });
      await user.click(dialog.getByRole("button", { name: "Rotate hash" }));
      expect(await dialog.findByText("No write.")).toBeTruthy();
      expect(dialog.getByText(LIVE_URL)).toBeTruthy();
    });

    it("keeps the new hash on screen when the list cannot reload", async () => {
      getMock.mockResolvedValueOnce(listBody([liveDistribution()]));
      getMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
      impactMock.mockResolvedValue(ok(IMPACT));
      const next = "b".repeat(32);
      rotateMock.mockResolvedValue(
        ok({
          distribution: liveDistribution({ publicHash: next }),
          cachePurge: "purged",
          cleanup: "done",
        }),
      );
      const user = userEvent.setup();
      openByLink();
      await pick(user, "Rotate hash");
      const dialog = within(await screen.findByRole("alertdialog"));
      await dialog.findByRole("link", { name: "Checkout copy" });
      await user.click(dialog.getByRole("button", { name: "Rotate hash" }));
      expect(await dialog.findByText(next)).toBeTruthy();
      await vi.waitFor(() => expect(getMock.mock.calls.length).toBeGreaterThanOrEqual(2));
      expect(dialog.getByText(next)).toBeTruthy();
    });

    it.each([
      [504, {}, "Couldn't confirm the result"],
      [409, { error: "hash_already_rotated", message: "Reload." }, "This hash was already changed"],
    ])("never says nothing changed, or offers a retry, after a %s", async (status, body, title) => {
      getMock.mockResolvedValue(listBody([liveDistribution()]));
      impactMock.mockResolvedValue(ok(IMPACT));
      rotateMock.mockResolvedValue(refused(status, body));
      const user = userEvent.setup();
      openByLink();
      await pick(user, "Rotate hash");
      const dialog = within(await screen.findByRole("alertdialog"));
      await dialog.findByRole("link", { name: "Checkout copy" });
      await user.click(dialog.getByRole("button", { name: "Rotate hash" }));
      expect(await dialog.findByText(title)).toBeTruthy();
      expect(dialog.queryByText("Nothing changed")).toBeNull();
      expect(dialog.queryByRole("button", { name: "Try again" })).toBeNull();
    });

    it("says when a revoke got no answer instead of calling it failed", async () => {
      getMock.mockResolvedValue(listBody([liveDistribution()]));
      impactMock.mockResolvedValue(ok(IMPACT));
      revokeMock.mockRejectedValue(new TypeError("network"));
      const user = userEvent.setup();
      openByLink();
      await pick(user, "Revoke");
      const dialog = within(await screen.findByRole("alertdialog"));
      await dialog.findByRole("link", { name: "Checkout copy" });
      await user.click(dialog.getByRole("button", { name: "Revoke distribution" }));
      expect(await dialog.findByText("Couldn't confirm the result")).toBeTruthy();
    });

    it("opens a revoked distribution by link, read-only", async () => {
      getMock.mockResolvedValue(
        listBody([liveDistribution({ manifestUrl: null, revokedAt: "2026-12-05T10:00:00.000Z" })]),
      );
      impactMock.mockResolvedValue(ok({ impact: { live: null, experiments: [] } }));
      openByLink();
      const detail = within(await screen.findByTestId("distribution-detail"));
      expect(detail.getByText(/^Revoked on/)).toBeTruthy();
      for (const name of ["Rotate hash", "Revoke", "Move", "Review and release"]) {
        expect(detail.queryByRole("button", { name })).toBeNull();
      }
      expect(detail.queryByText("Address")).toBeNull();
    });
  });

  describe("history", () => {
    const release = (sequence: number, overrides: Record<string, unknown> = {}) => ({
      id: `release_${sequence}`,
      sequence,
      status: "success",
      releasedAt: "2026-12-02T10:00:00.000Z",
      publishedBy: { id: "user_1", name: "Ada Lovelace" },
      changes: { added: 2, updated: 1, removed: 0, localesChanged: 1, localesTotal: 6 },
      isLive: false,
      ...overrides,
    });
    const historyBody = (overrides: Record<string, unknown> = {}) =>
      ok({
        releases: [
          release(24, { isLive: true }),
          release(23, { publishedBy: null, changes: null }),
        ],
        total: 24,
        nextCursor: 23,
        publishers: [{ id: "user_1", name: "Ada Lovelace" }],
        ...overrides,
      });
    const comparisonBody = (overrides: Record<string, unknown> = {}) =>
      ok({
        comparison: {
          release: release(24, { isLive: true }),
          previous: release(23),
          status: "ready",
          missingSequences: [],
          diff: {
            format: "json",
            previousFormat: "json",
            totals: { added: 1, updated: 1, removed: 0 },
            locales: [{ locale: "fr-FR", changes: 2 }],
            files: [{ exportPath: "/messages.json", changes: 2 }],
            changes: [
              {
                locale: "fr-FR",
                exportPath: "/messages.json",
                key: "greeting",
                change: "updated",
                before: "Bonjour",
                after: "Salut",
              },
              {
                locale: "fr-FR",
                exportPath: "/messages.json",
                key: "farewell",
                change: "added",
                before: null,
                after: "Au revoir",
              },
            ],
            changesTruncated: false,
          },
          ...overrides,
        },
      });

    function openHistory(search = "") {
      getMock.mockResolvedValue(listBody([liveDistribution()]));
      impactMock.mockResolvedValue(ok(IMPACT));
      window.history.replaceState(null, "", `/?distribution=dist_1&view=history${search}`);
      renderPanel();
    }

    it("lists releases, marks the live one, and loads no comparison until one is opened", async () => {
      releasesMock.mockResolvedValue(historyBody());
      comparisonMock.mockResolvedValue(comparisonBody());
      const user = userEvent.setup();
      openHistory();
      const live = within((await screen.findByText("Release 24")).closest("tr")!);
      expect(live.getByText("Live")).toBeTruthy();
      expect(live.getByText("Ada Lovelace")).toBeTruthy();
      const older = within(screen.getByText("Release 23").closest("tr")!);
      expect(older.queryByText("Live")).toBeNull();
      expect(older.getByText("Unknown member")).toBeTruthy();
      expect(older.getAllByLabelText("Not recorded")).toHaveLength(1);
      expect(comparisonMock).not.toHaveBeenCalled();

      await user.click(live.getByRole("button", { name: "View changes in release 24" }));
      const page = within(await screen.findByTestId("release-comparison"));
      expect(await page.findByText("Compared with release 23")).toBeTruthy();
      expect(page.getByText("2 changes · 1 language · 1 file")).toBeTruthy();
      expect(page.getByText("Salut")).toBeTruthy();
      expect(page.getByText("Not published")).toBeTruthy();
      expect(window.location.search).toContain("release=release_24");

      await user.click(page.getByRole("button", { name: "Added 1" }));
      expect(page.queryByText("Salut")).toBeNull();
      expect(page.getByText("Au revoir")).toBeTruthy();

      goTo("/?distribution=dist_1");
      expect(await screen.findByText("Release 24")).toBeTruthy();
      expect(window.location.search).not.toContain("release=");
    });

    it("adds older releases with the server's cursor, and keeps them", async () => {
      releasesMock.mockImplementation(async ({ query }: { query: { cursor?: number } }) =>
        query.cursor
          ? historyBody({ releases: [release(4)], nextCursor: null })
          : historyBody({ nextCursor: 5 }),
      );
      const user = userEvent.setup();
      openHistory();
      await screen.findByText("Release 24");
      await user.click(screen.getByRole("button", { name: /^Show \d+ more$/ }));
      expect(await screen.findByText("Release 4")).toBeTruthy();
      expect(releasesMock.mock.lastCall?.[0].query.cursor).toBe(5);

      // A comparison opened from an older release goes back to that release.
      comparisonMock.mockResolvedValue(comparisonBody());
      await user.click(screen.getByRole("button", { name: "View changes in release 4" }));
      await screen.findByTestId("release-comparison");
      goTo("/?distribution=dist_1");
      expect(await screen.findByText("Release 4")).toBeTruthy();
      expect(await screen.findByText("Release 24")).toBeTruthy();
    });

    it("says when there are no releases, and offers a retry when loading fails", async () => {
      releasesMock.mockResolvedValueOnce(refused(403, {}));
      openHistory();
      expect(await screen.findByText("You don't have access to this section")).toBeTruthy();
      cleanup();

      releasesMock.mockResolvedValue(
        historyBody({ releases: [], total: 0, nextCursor: null, publishers: [] }),
      );
      openHistory();
      expect(await screen.findByText("No releases yet")).toBeTruthy();
    });

    it("explains a first release, missing files and a deleted release", async () => {
      comparisonMock.mockResolvedValueOnce(comparisonBody({ previous: null }));
      openHistory("&release=release_24");
      expect(await screen.findByText(/^First release/)).toBeTruthy();
      cleanup();

      comparisonMock.mockResolvedValueOnce(
        comparisonBody({ status: "content_missing", missingSequences: [23], diff: null }),
      );
      openHistory("&release=release_24");
      expect(await screen.findByText(/The saved files of release 23 are missing/)).toBeTruthy();
      expect(screen.queryByText("Salut")).toBeNull();
      cleanup();

      comparisonMock.mockResolvedValueOnce(refused(404, { error: "release_not_found" }));
      openHistory("&release=release_24");
      expect(await screen.findByText("Release not found")).toBeTruthy();
    });
  });
});
