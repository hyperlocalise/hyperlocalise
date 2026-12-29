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

import { createElement } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type {
  ProjectFileProgressRecord,
  ProjectFileRecord,
} from "@/api/routes/project/project.schema";
import { encodeProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

import { createProjectFileRecord, providerProjectFilesFixture } from "./project-files.fixture";
import {
  ProjectFilesTreePanel,
  fetchProjectFiles,
  findCachedProjectFiles,
  markHiddenProjectFiles,
  PROJECT_FILES_PAGE_SIZE,
  projectFilesQueryKey,
} from "./project-files-tree-panel";

const filesApi = vi.hoisted(() => vi.fn());
const fileProgressApi = vi.hoisted(() => vi.fn());

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      project: {
        files: filesApi,
        fileProgress: fileProgressApi,
      },
    },
    loading: false,
  }),
}));

vi.mock("./translation-as-source-sent-mark", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./translation-as-source-sent-mark")>();
  return {
    ...actual,
    fetchTranslationAsSourceSends: async () => new Map(),
    fetchTranslationAsSourceReceipts: async () => new Map(),
  };
});

vi.mock("@/packages/files/browsing-files/project-files-tree", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/packages/files/browsing-files/project-files-tree")>();
  return {
    ...actual,
    ProjectFilesTree: ({
      files,
      fileProgress,
    }: {
      files: ProjectFileRecord[];
      fileProgress?: readonly ProjectFileProgressRecord[];
    }) =>
      createElement(
        "div",
        null,
        createElement("div", { "data-testid": "file-count" }, files.length),
        createElement("div", { "data-testid": "progress-count" }, fileProgress?.length ?? 0),
      ),
  };
});

describe("project files browser capacity", () => {
  afterEach(() => {
    filesApi.mockReset();
    fileProgressApi.mockReset();
    vi.unstubAllGlobals();
  });

  it("preserves loaded pages without refetching when selecting an already loaded file", async () => {
    const files = Array.from({ length: 600 }, (_, index) =>
      createProjectFileRecord({ sourcePath: `file-${String(index).padStart(4, "0")}.json` }),
    );
    filesApi.mockImplementation(
      async (_organizationSlug: string, _projectId: string, query: { limit?: number }) => ({
        files: files.slice(0, query.limit ?? PROJECT_FILES_PAGE_SIZE),
      }),
    );
    const props = {
      organizationSlug: "acme",
      projectId: "proj_1",
      selectedSourcePath: "file-0000.json",
      searchQuery: "",
      onClearSearch: vi.fn(),
      onOpenFile: vi.fn(),
    };
    const { rerender } = render(createElement(ProjectFilesTreePanel, props), {
      wrapper: ContentEditorTestProviders,
    });
    await waitFor(() => expect(screen.getByTestId("file-count")).toHaveTextContent("500"));
    fireEvent.click(screen.getByRole("button", { name: /^Show( \d+)? more$/ }));
    await waitFor(() => expect(screen.getByTestId("file-count")).toHaveTextContent("600"));
    const requests = filesApi.mock.calls.length;
    rerender(
      createElement(ProjectFilesTreePanel, { ...props, selectedSourcePath: "file-0599.json" }),
    );
    await waitFor(() => expect(screen.getByTestId("file-count")).toHaveTextContent("600"));
    expect(filesApi).toHaveBeenCalledTimes(requests);
  });

  it("keeps the files when their progress doesn't load, and loads it again", async () => {
    filesApi.mockResolvedValue({ files: [createProjectFileRecord({ sourcePath: "home.json" })] });
    fileProgressApi.mockRejectedValue(new Error("offline"));
    render(
      createElement(ProjectFilesTreePanel, {
        organizationSlug: "acme",
        projectId: "proj_1",
        selectedSourcePath: null,
        searchQuery: "",
        onClearSearch: vi.fn(),
        onOpenFile: vi.fn(),
        branch: "main",
        locale: "de-DE",
      }),
      { wrapper: ContentEditorTestProviders },
    );

    const tryAgain = await screen.findByRole("button", { name: "Try again" });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn't load how much of each file is translated",
    );
    expect(screen.getByTestId("file-count")).toHaveTextContent("1");
    expect(fileProgressApi).toHaveBeenCalledWith("acme", "proj_1", "de-DE", { branch: "main" });

    fileProgressApi.mockResolvedValue({
      files: [
        {
          sourcePath: "home.json",
          translationProgress: 50,
          approvalProgress: 0,
          phrases: { total: 2, translated: 1, approved: 0 },
        },
      ],
    });
    fireEvent.click(tryAgain);
    await waitFor(() => expect(screen.getByTestId("progress-count")).toHaveTextContent("1"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("requests 500 files by default", async () => {
    const goSvcClient = {
      project: {
        files: filesApi.mockResolvedValue({ files: [] }),
      },
    };

    await fetchProjectFiles(goSvcClient as never, "acme", "proj_1");

    expect(filesApi).toHaveBeenCalledWith("acme", "proj_1", { limit: PROJECT_FILES_PAGE_SIZE });
  });

  it("lists connected TMS files without asking for hidden flags", async () => {
    const fetchMock = vi.fn(async () => Response.json({ files: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const projectId = encodeProviderProjectId({ providerKind: "crowdin", externalProjectId: "42" });

    await fetchProjectFiles({} as never, "acme", projectId, 1_000);

    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(new URL(url, "http://localhost").searchParams.has("includeHidden")).toBe(false);
  });

  it("marks provider files listed as hidden", () => {
    const [visible, hidden] = providerProjectFilesFixture;

    const marked = markHiddenProjectFiles(
      [visible, hidden],
      new Set([hidden.provider!.externalResourceId]),
    );

    expect(marked[0]).toBe(visible);
    expect(marked[1]).toEqual({ ...hidden, isHidden: true });
  });

  it("does not reuse another branch cache entry as placeholder data", () => {
    const queryClient = new QueryClient();
    const mainFiles: ProjectFileRecord[] = [
      createProjectFileRecord({ sourcePath: "main/home.json" }),
    ];
    const featureFiles: ProjectFileRecord[] = [
      createProjectFileRecord({ sourcePath: "feature/checkout.json" }),
    ];

    queryClient.setQueryData(projectFilesQueryKey("acme", "proj_1", undefined, "main"), mainFiles);
    queryClient.setQueryData(
      projectFilesQueryKey("acme", "proj_1", undefined, "feature"),
      featureFiles,
    );

    expect(findCachedProjectFiles(queryClient, "acme", "proj_1", "feature")).toEqual(featureFiles);
    expect(findCachedProjectFiles(queryClient, "acme", "proj_1", "new-branch")).toBeUndefined();
  });
});
