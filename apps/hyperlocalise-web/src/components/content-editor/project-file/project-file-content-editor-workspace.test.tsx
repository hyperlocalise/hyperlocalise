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
import "fake-indexeddb/auto";

import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import {
  ContentEditorWorkspaceProvider,
  useContentEditorWorkspace,
} from "@/components/content-editor/workspace/content-editor-workspace-context";
import type { ContentEditorWorkspaceOrchestrator } from "@/components/content-editor/workspace/content-editor-workspace-orchestrator";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { HarmoniaReads } from "@/lib/harmonia/harmonia-provider";

import { createContentEditorLoadingWorkspaceState } from "./project-file-content-editor-mapper";
import * as contentEditorExport from "./project-file-content-editor-export";
import { ProjectFileContentEditorWorkspace } from "./project-file-content-editor-workspace";

const SEGMENT_IDS: Record<string, string[]> = {
  "a.json": ["a-1", "a-2"],
  "b.json": ["b-1", "b-2"],
};

const { commentRequests, targetRequests, goSvcClient, server } = vi.hoisted(() => {
  const server = {
    queueFailure: null as Error | null,
    harmonia: null as HarmoniaReads | null,
    canManageStrings: undefined as boolean | undefined,
    hiddenIds: [] as string[],
    /** Strings of a.json after its usual two. */
    extraIds: [] as string[],
    /** How many more hide requests succeed. */
    failHideAfter: Infinity,
  };
  const commentRequests: string[] = [];
  const targetRequests: string[] = [];
  type Query = { sourcePath: string; targetLocale: string; limit: number };
  type TargetsBody = {
    segments: { sourcePath: string; externalStringId: string }[];
    targetLocales: string[];
  };
  const handlers: Record<string, (...args: never[]) => Promise<unknown>> = {
    "cat.queue": async (_organizationSlug: string, _projectId: string, query: Query) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      if (server.queueFailure) {
        // The app tries a failed read again for seconds, by when the saved copy shows.
        await new Promise((resolve) => setTimeout(resolve, 200));
        throw server.queueFailure;
      }
      const ids =
        query.sourcePath === "a.json" ? ["a-1", "a-2", ...server.extraIds] : ["b-1", "b-2"];
      return {
        contentEditorQueue: {
          sourcePath: query.sourcePath,
          filename: query.sourcePath,
          provider: null,
          targetLocale: query.targetLocale,
          canEditTranslations: true,
          canManageStrings: server.canManageStrings,
          truncated: false,
          segments: ids.map((id) => ({
            externalStringId: id,
            key: `key.${id}`,
            sourceText: `Source ${id}`,
            context: null,
            type: "text",
            sourcePath: query.sourcePath,
            isHidden: server.hiddenIds.includes(id),
          })),
          ...(server.harmonia
            ? {
                targets: ids.map((externalStringId) => ({
                  sourcePath: query.sourcePath,
                  externalStringId,
                  targets: { [query.targetLocale]: null },
                })),
              }
            : {}),
          pagination: {
            offset: 0,
            limit: query.limit,
            returnedCount: ids.length,
            totalCount: ids.length,
            hasMore: false,
          },
        },
      };
    },
    "cat.targets": async (_organizationSlug: string, _projectId: string, body: TargetsBody) => {
      targetRequests.push(...body.segments.map((segment) => segment.externalStringId));
      return {
        targets: body.segments.map((segment) => ({
          ...segment,
          targets: Object.fromEntries(body.targetLocales.map((locale) => [locale, null])),
        })),
      };
    },
    "cat.segmentComments": async (
      _organizationSlug: string,
      _projectId: string,
      externalStringId: string,
      query: Query,
    ) => {
      commentRequests.push(`${query.sourcePath}/${externalStringId}`);
      return { comments: [] };
    },
    "cat.setHidden": async (
      _organizationSlug: string,
      _projectId: string,
      body: { externalStringIds: string[]; isHidden: boolean },
    ) => {
      if (server.failHideAfter <= 0) {
        throw new GoSvcClientError({
          code: "internal_error",
          message: "Internal server error",
          status: 500,
        });
      }
      server.failHideAfter -= 1;
      return { updatedCount: body.externalStringIds.length, isHidden: body.isHidden };
    },
    "project.contentEditorBehavior": async () => ({
      contentEditorBehavior: {
        automaticallyGroupIdenticalStrings: false,
        groupingRevision: 1,
        canManage: true,
      },
    }),
  };
  // Endpoints the file switch does not depend on fail like an unreachable service.
  const fake = (path: string[]): unknown =>
    new Proxy(() => undefined, {
      get: (_target, property) =>
        typeof property === "string" ? fake([...path, property]) : undefined,
      apply: (_target, _self, args) => {
        const handler = handlers[path.join(".")];
        return handler
          ? handler(...(args as never[]))
          : Promise.reject(new Error(`not faked: ${path.join(".")}`));
      },
    });
  return { commentRequests, targetRequests, goSvcClient: fake([]), server };
});

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: goSvcClient, loading: false }),
}));
vi.mock("@workos-inc/authkit-nextjs/components", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));
vi.mock("@/lib/harmonia/harmonia-provider", () => ({
  useHarmoniaReads: () => server.harmonia,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/files/content-editor",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/lib/api-client-instance", () => {
  const fake = (): unknown =>
    new Proxy(() => undefined, {
      get: (_target, property) => (typeof property === "string" ? fake() : undefined),
      apply: () => Promise.resolve({ status: 500, ok: false, json: async () => ({}) }),
    });
  return { apiClient: fake() };
});

let store: ContentEditorWorkspaceOrchestrator;
function StoreProbe() {
  store = useContentEditorWorkspace();
  return null;
}

// The page keeps one workspace store while the selected file changes.
function page(sourcePath: string, canImportTranslations?: boolean, initialSearch?: string) {
  return (
    <ContentEditorWorkspaceProvider
      initialState={createContentEditorLoadingWorkspaceState({
        sourcePath: "a.json",
        sourceLocale: "en",
        targetLocale: "de",
      })}
    >
      <StoreProbe />
      <ProjectFileContentEditorWorkspace
        organizationSlug="acme"
        projectId="p1"
        sourceLocale="en"
        sourcePath={sourcePath}
        initialSearch={initialSearch}
        targetLocale="de"
        layout="fullscreen"
        canImportTranslations={canImportTranslations}
      />
    </ContentEditorWorkspaceProvider>
  );
}

async function expectFileShown(sourcePath: string) {
  const [firstSegmentId] = SEGMENT_IDS[sourcePath];
  await waitFor(() => {
    expect(store.queuePanelSegments.map((segment) => segment.id)).toEqual(SEGMENT_IDS[sourcePath]);
    expect(commentRequests).toContain(`${sourcePath}/${firstSegmentId}`);
  });
  expect(screen.queryByText("No strings in queue.")).not.toBeInTheDocument();
}

/** The notice with this title. A panel whose request fails here has an alert of its own. */
async function failureCalled(title: string) {
  const alert = (await screen.findByText(title)).closest<HTMLElement>('[role="alert"]');
  if (!alert) throw new Error(`"${title}" is not in an alert`);
  return alert;
}

describe("ProjectFileContentEditorWorkspace file switching", () => {
  it("shows each file's own segments and never loads another file's segment", async () => {
    const view = renderWithContentEditorProviders(page("a.json"));
    await expectFileShown("a.json");

    // First visit: the queue is fetched while the previous file is still in the store.
    view.rerender(page("b.json"));
    await expectFileShown("b.json");

    // Return visits: the queue is already cached.
    view.rerender(page("a.json"));
    await expectFileShown("a.json");
    view.rerender(page("b.json"));
    await expectFileShown("b.json");

    const mismatched = commentRequests.filter((request) => {
      const [sourcePath, segmentId] = request.split("/");
      return !SEGMENT_IDS[sourcePath]?.includes(segmentId);
    });
    expect(mismatched).toEqual([]);
  });

  it("reads a file's translations again when it is opened again", async () => {
    // Teammates and agents change translations while a file is closed, and rows are cached
    // without going stale, so reopening a file must not show what an earlier visit cached.
    const reads = () => targetRequests.filter((id) => id === "a-1").length;
    const view = renderWithContentEditorProviders(page("a.json"));
    await expectFileShown("a.json");
    await waitFor(() => expect(reads()).toBeGreaterThan(0));

    view.rerender(page("b.json"));
    await expectFileShown("b.json");
    const before = reads();

    view.rerender(page("a.json"));
    await expectFileShown("a.json");
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
  });

  it("opens each file on the string that was open last in it", async () => {
    window.localStorage.clear();
    const view = renderWithContentEditorProviders(page("a.json"));
    await expectFileShown("a.json");
    act(() => store.setSelectedSegmentId("a-2"));

    view.rerender(page("b.json"));
    await expectFileShown("b.json");
    expect(store.queue.selectedSegmentId).toBe("b-1");
    view.rerender(page("a.json"));
    await waitFor(() => expect(store.queue.selectedSegmentId).toBe("a-2"));
    view.unmount();

    // A reload starts with a new store and an empty query cache.
    renderWithContentEditorProviders(page("a.json"));
    await waitFor(() => expect(store.queue.selectedSegmentId).toBe("a-2"));
    window.localStorage.clear();
  });

  it.each([true, false])("offers bilingual import only to a role that may: %s", async (allowed) => {
    window.localStorage.clear();
    const user = userEvent.setup();
    renderWithContentEditorProviders(page("a.json", allowed));
    await expectFileShown("a.json");

    // The panel layout measures nothing here, so it hides the queue from the role queries.
    await user.click(await screen.findByLabelText("More actions"));
    expect(
      await screen.findByRole("menuitem", { name: "Download filtered view…" }),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole("menuitem", { name: "Import bilingual file…" })).toHaveLength(
      allowed ? 1 : 0,
    );
  });
});

describe("ProjectFileContentEditorWorkspace bulk hide and lock", () => {
  afterEach(() => {
    server.canManageStrings = undefined;
    server.hiddenIds = [];
    server.extraIds = [];
    server.failHideAfter = Infinity;
    vi.restoreAllMocks();
  });

  async function openBulkActions(ids = SEGMENT_IDS["a.json"]) {
    window.localStorage.clear();
    window.localStorage.setItem("content-editor-queue:selection-mode:v1", "true");
    const user = userEvent.setup();
    renderWithContentEditorProviders(page("a.json"));
    await waitFor(() => expect(store.queuePanelSegments.map((segment) => segment.id)).toEqual(ids));
    act(() => store.selectAllVisible(ids));
    // The panel layout measures nothing here, so it hides the queue from the role queries.
    const bar = await screen.findByLabelText("Bulk actions");
    await user.click(within(bar).getByText("More"));
    await screen.findByRole("menuitem", { name: "Clear selection" });
    return user;
  }

  it("says how many of the ticked strings it changed", async () => {
    server.hiddenIds = ["a-1"];
    const user = await openBulkActions();
    await user.click(screen.getByRole("menuitem", { name: "Hide selected" }));
    expect(await screen.findByText("1 string hidden.")).toBeInTheDocument();
  });

  it("says how many were saved when a later batch fails", async () => {
    server.extraIds = Array.from({ length: 200 }, (_, index) => `a-${index + 3}`);
    server.failHideAfter = 1;
    const user = await openBulkActions([...SEGMENT_IDS["a.json"], ...server.extraIds]);
    await user.click(screen.getByRole("menuitem", { name: "Hide selected" }));
    const failure = await failureCalled("Couldn't update hidden strings");
    expect(failure).toHaveTextContent(
      "Stopped part way: 200 of 202 strings were saved. They are all still selected.",
    );
    expect(store.queue.checkedSegmentIds.size).toBe(202);
  });

  it("offers neither to someone who may not manage strings", async () => {
    server.canManageStrings = false;
    await openBulkActions();
    for (const name of ["Hide selected", "Unhide selected", "Lock selected", "Unlock selected"]) {
      expect(screen.queryByRole("menuitem", { name })).not.toBeInTheDocument();
    }
  });
});

describe("ProjectFileContentEditorWorkspace filtered download", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function download() {
    window.localStorage.clear();
    const user = userEvent.setup();
    renderWithContentEditorProviders(page("a.json"));
    await expectFileShown("a.json");
    await user.click(await screen.findByLabelText("More actions"));
    await user.click(await screen.findByRole("menuitem", { name: "Download filtered view…" }));
    await user.click(await screen.findByRole("button", { name: "Download" }));
  }

  it("says that the file is cut when more strings match than it holds", async () => {
    vi.spyOn(contentEditorExport, "downloadProjectFileContentEditorExport").mockResolvedValue({
      exported: 5_000,
      truncated: true,
    });
    await download();
    expect(await failureCalled("Couldn't download every string")).toHaveTextContent(
      "Only the first 5,000 strings are in the file. Filter the list to download the rest.",
    );
  });

  it("says why no file came", async () => {
    vi.spyOn(contentEditorExport, "downloadProjectFileContentEditorExport").mockRejectedValue(
      new Error("No strings match the current filters."),
    );
    await download();
    const failure = await failureCalled("Couldn't download the filtered view");
    expect(failure).toHaveTextContent("No strings match the current filters.");
  });
});

describe("ProjectFileContentEditorWorkspace when the server's list cannot be read", () => {
  afterEach(() => {
    server.queueFailure = null;
    server.harmonia = null;
    vi.restoreAllMocks();
  });

  /** Opens the file, closes it, and opens it as a new page would while the server fails. */
  async function reopenWhileFailing(status: number | null) {
    server.harmonia = {
      owner: { userId: `user-${status}`, organizationId: "org" },
      subscribe: () => () => {},
      openItem: () => ({ setEditing: () => {}, close: () => {} }),
      subscribeToStatus: () => () => {},
      subscribeToQueries: () => () => {},
      subscribeToLanguage: () => () => {},
      subscribeToList: () => () => {},
      canEditQueries: () => false,
      editQueries: async () => "",
      setFocus: () => {},
      userName: "Me",
      edit: () => Promise.reject(new Error("Not stored")),
      dismiss: () => Promise.resolve(),
      watchEdits: () => () => {},
      wake: () => {},
      onSettled: () => () => {},
    };
    const first = renderWithContentEditorProviders(page("a.json"));
    await expectFileShown("a.json");
    // The copy is written after the list shows.
    await new Promise((resolve) => setTimeout(resolve, 50));
    first.unmount();
    server.queueFailure = new GoSvcClientError({
      code: "failed",
      message: "Server is down",
      status,
    });
    renderWithContentEditorProviders(page("a.json"));
  }

  it("keeps the saved copy on screen and says so once", async () => {
    await reopenWhileFailing(503);
    const failure = await failureCalled("Couldn't refresh the strings");
    expect(failure).toHaveTextContent("Server is down");
    await expectFileShown("a.json");
    // The list is asked for again until the server answers. A closed notice stays closed.
    fireEvent.click(within(failure).getByRole("button", { name: "Dismiss" }));
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(screen.queryByText("Server is down")).not.toBeInTheDocument();
  });

  it("leads back to the list from a regular expression that took too long", async () => {
    server.queueFailure = new GoSvcClientError({
      code: "search_pattern_too_slow",
      message: "This regular expression takes too long",
      status: 400,
    });
    renderWithContentEditorProviders(page("a.json", undefined, "a-1"));
    const clear = await screen.findByRole("button", { name: "Clear search" });
    expect(screen.getByText("This regular expression takes too long")).toBeInTheDocument();
    server.queueFailure = null;
    fireEvent.click(clear);
    await expectFileShown("a.json");
  });

  it("does not keep it when the person may no longer read the file", async () => {
    await reopenWhileFailing(403);
    expect(
      await screen.findByText("Server is down", undefined, { timeout: 4_000 }),
    ).toBeInTheDocument();
  });
});
