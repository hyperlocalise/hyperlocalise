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

import { QueryClient } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { keepAnswers } from "@/lib/harmonia/saved-answers";

import { createProjectFileRecord } from "./project-files.fixture";

const {
  useProjectPageQueryMock,
  fetchProjectFilesMock,
  repositoriesGetMock,
  ProjectFileContentEditorWorkspaceMock,
  projectFilesTreeMock,
  routerPushMock,
  harmonia,
} = vi.hoisted(() => ({
  harmonia: { reads: null as object | null },
  routerPushMock: vi.fn(),
  useProjectPageQueryMock: vi.fn(),
  fetchProjectFilesMock: vi.fn(),
  repositoriesGetMock: vi.fn(),
  ProjectFileContentEditorWorkspaceMock: vi.fn(
    ({
      repositoryScope,
      sourcePath,
      targetLocale,
      targetLocales,
      initialQueueFilter,
      initialQueueSort,
      initialSearch,
    }: {
      repositoryScope?: { provider: string; fullName: string }[] | null;
      sourcePath: string;
      targetLocale: string;
      targetLocales?: string[];
      initialQueueFilter?: string;
      initialQueueSort?: string;
      initialSearch?: string;
      onOpenTranslationLocale?: (locale: string, key: string) => void;
      projectSource?: "native" | "external_tms";
    }) => (
      <div
        data-testid="content-editor-workspace"
        data-repo={(repositoryScope ?? []).map((repository) => repository.fullName).join(",")}
        data-source-path={sourcePath}
        data-target-locale={targetLocale}
        data-target-locales={(targetLocales ?? []).join(",")}
        data-queue-filter={initialQueueFilter ?? ""}
        data-queue-sort={initialQueueSort ?? ""}
        data-search={initialSearch ?? ""}
      />
    ),
  ),
  projectFilesTreeMock: ({
    files,
    onSelectFile,
  }: {
    files: Array<{ sourcePath: string; filename: string }>;
    onSelectFile: (sourcePath: string) => void;
  }) => (
    <ul aria-label="Source files">
      {files.map((file) => (
        <li key={file.sourcePath}>
          <button type="button" onClick={() => onSelectFile(file.sourcePath)}>
            {file.filename}
          </button>
        </li>
      ))}
    </ul>
  ),
}));

vi.mock("../../_components/project-page-shell", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../_components/project-page-shell")>();
  return {
    ...actual,
    useProjectPageQuery: (...args: unknown[]) => useProjectPageQueryMock(...args),
  };
});

vi.mock("./project-files-tree-panel", () => ({
  fetchProjectFiles: (...args: unknown[]) => fetchProjectFilesMock(...args),
  findCachedProjectFiles: vi.fn(() => undefined),
  projectFilesQueryKey: () => ["project-files", "acme"],
  fetchProjectFileProgress: vi.fn(async () => []),
  projectFileProgressQueryKey: () => ["project-file-progress"],
  fetchProjectHiddenFileIds: vi.fn(async () => new Set()),
  projectHiddenFilesQueryKey: () => ["project-hidden-files"],
  markHiddenProjectFiles: (files: unknown[]) => files,
  sortFilesByPath: (files: unknown[]) => files,
  PROJECT_FILES_MAX_LIMIT: 1000,
}));

vi.mock("@/lib/harmonia/harmonia-provider", async (load) => ({
  ...(await load<typeof import("@/lib/harmonia/harmonia-provider")>()),
  useHarmoniaReads: () => harmonia.reads,
}));

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    usePathname: () => null,
    useSearchParams: () =>
      new URLSearchParams(
        useSyncExternalStore(
          (notify) => {
            window.addEventListener("popstate", notify);
            return () => window.removeEventListener("popstate", notify);
          },
          () => window.location.search,
        ),
      ),
    useRouter: () => ({
      push: routerPushMock,
    }),
  };
});

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          projects: {
            ":projectId": {
              repositories: {
                $get: (...args: unknown[]) => repositoriesGetMock(...args),
              },
            },
          },
        },
      },
    },
  },
}));

vi.mock("@/components/content-editor/project-file/project-file-content-editor-workspace", () => ({
  ProjectFileContentEditorWorkspace: (props: {
    repositoryScope?: { provider: string; fullName: string }[] | null;
    sourcePath: string;
    targetLocale: string;
    targetLocales?: string[];
    projectSource?: "native" | "external_tms";
  }) => ProjectFileContentEditorWorkspaceMock(props),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      cat: {
        activityLogs: vi.fn().mockResolvedValue({ activityLogs: [], nextCursor: null }),
      },
    },
    loading: false,
  }),
}));

vi.mock("@/packages/files/browsing-files/project-files-tree", () => ({
  ProjectFilesTree: projectFilesTreeMock,
}));

import { ProjectFileContentEditorPageContent } from "./project-file-content-editor-page-content";

const enUsFile = createProjectFileRecord({
  sourcePath: "en-US.json",
  storedFileId: "file_en_us",
  filename: "en-US.json",
});

const pricingFile = createProjectFileRecord({
  sourcePath: "marketing/pricing.json",
  storedFileId: "file_pricing",
  filename: "pricing.json",
});

function createLocalStorageMock() {
  const store = new Map<string, string>();

  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    clear: () => {
      store.clear();
    },
  };
}

function mockRepositories(
  repositories: Array<{ fullName: string; enabled: boolean; archived: boolean }>,
) {
  repositoriesGetMock.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      projectRepositories: {
        source: "workspace",
        editable: true,
        repositories: repositories
          .filter((repository) => repository.enabled && !repository.archived)
          .map((repository, position) => ({
            provider: "github",
            fullName: repository.fullName,
            label: null,
            pathHint: null,
            position,
          })),
      },
    }),
  });
}

function mockReadyProjectQuery() {
  useProjectPageQueryMock.mockReturnValue({
    isLoading: false,
    isError: false,
    isSuccess: true,
    data: { source: "native", sourceLocale: "en", targetLocales: ["vi", "fr-FR"] },
    error: null,
  });
}

beforeEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("ProjectFileContentEditorPageContent guard ordering", () => {
  it("shows the select-a-file prompt when no source path is selected", () => {
    useProjectPageQueryMock.mockReturnValue({
      isLoading: false,
      isError: false,
      isSuccess: false,
      data: undefined,
      error: null,
    });

    render(
      <ContentEditorTestProviders>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath={null}
          highlightLocale={null}
        />
      </ContentEditorTestProviders>,
    );

    expect(
      screen.getByText(
        "Choose a source file from the project files list to open it in the Content Editor.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("This project does not have a source language."),
    ).not.toBeInTheDocument();
  });

  it("does not treat a disabled project query as a missing source locale", () => {
    useProjectPageQueryMock.mockReturnValue({
      isLoading: false,
      isError: false,
      isSuccess: false,
      data: undefined,
      error: null,
    });

    render(
      <ContentEditorTestProviders>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath={null}
          highlightLocale="vi"
        />
      </ContentEditorTestProviders>,
    );

    expect(useProjectPageQueryMock).toHaveBeenCalledWith("acme", "proj_1", { enabled: false });
    expect(
      screen.queryByText("This project does not have a source language."),
    ).not.toBeInTheDocument();
  });
});

describe("ProjectFileContentEditorPageContent CAT shell", () => {
  beforeEach(() => {
    mockReadyProjectQuery();
    fetchProjectFilesMock.mockResolvedValue([enUsFile, pricingFile]);
    mockRepositories([
      { fullName: "acme/web", enabled: true, archived: false },
      { fullName: "acme/docs", enabled: true, archived: false },
    ]);
    ProjectFileContentEditorWorkspaceMock.mockClear();
    routerPushMock.mockClear();
    vi.stubGlobal("localStorage", createLocalStorageMock());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens a multilingual cell at its locale and key, clearing locale-specific filters", async () => {
    render(
      <ContentEditorTestProviders>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath="en-US.json"
          highlightLocale="vi"
          contentEditorAllFilesEnabled
        />
      </ContentEditorTestProviders>,
    );
    await screen.findByTestId("content-editor-workspace");
    const props = ProjectFileContentEditorWorkspaceMock.mock.calls.at(-1)?.[0];
    expect(props?.onOpenTranslationLocale).toBeDefined();
    props?.onOpenTranslationLocale?.("fr-FR", "checkout.confirm");
    const destination = new URL(window.location.href);
    expect(destination.searchParams.get("locale")).toBe("fr-FR");
    expect(destination.searchParams.get("segment")).toBe("checkout.confirm");
    expect(destination.searchParams.get("search")).toBe("checkout.confirm");
    expect(destination.searchParams.get("queueFilter")).toBe("all");
  });

  it("tells the workspace when the project is a connected TMS", async () => {
    useProjectPageQueryMock.mockReturnValue({
      isLoading: false,
      isError: false,
      isSuccess: true,
      data: { source: "external_tms", sourceLocale: "en", targetLocales: ["fr"] },
      error: null,
    });
    render(
      <ContentEditorTestProviders>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="ext:crowdin:902807"
          sourcePath="en-US.json"
          highlightLocale="fr"
        />
      </ContentEditorTestProviders>,
    );
    await screen.findByTestId("content-editor-workspace");
    const props = ProjectFileContentEditorWorkspaceMock.mock.calls.at(-1)?.[0];
    expect(props?.projectSource).toBe("external_tms");
  });

  it("keeps the file list mounted and cached when selecting another file or going back", async () => {
    render(
      <ContentEditorTestProviders>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath="en-US.json"
          highlightLocale="vi"
        />
      </ContentEditorTestProviders>,
    );
    await screen.findByTestId("content-editor-workspace");
    const tree = screen.getAllByRole("list", { name: "Source files" })[0];
    const requests = fetchProjectFilesMock.mock.calls.length;
    const user = userEvent.setup();
    await user.click(screen.getAllByRole("button", { name: "pricing.json" })[0]);
    // Next's native-history integration notifies useSearchParams; emulate that notification.
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await waitFor(() =>
      expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
        "data-source-path",
        "marketing/pricing.json",
      ),
    );
    expect(screen.getAllByRole("list", { name: "Source files" })[0]).toBe(tree);
    expect(fetchProjectFilesMock).toHaveBeenCalledTimes(requests);
    expect(routerPushMock).not.toHaveBeenCalled();
    act(() => {
      window.history.replaceState(null, "", "?sourcePath=en-US.json&locale=vi");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
      "data-source-path",
      "en-US.json",
    );
    expect(fetchProjectFilesMock).toHaveBeenCalledTimes(requests);
  });

  it("forwards restored queue params after Back/Forward", async () => {
    window.history.replaceState(
      null,
      "",
      "?sourcePath=en-US.json&locale=vi&queueFilter=untranslated&search=checkout",
    );
    render(
      <ContentEditorTestProviders>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath="en-US.json"
          highlightLocale="vi"
          initialQueueFilter="untranslated"
          initialSearch="checkout"
        />
      </ContentEditorTestProviders>,
    );
    await screen.findByTestId("content-editor-workspace");
    expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
      "data-queue-filter",
      "untranslated",
    );
    expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
      "data-search",
      "checkout",
    );
    act(() => {
      window.history.replaceState(
        null,
        "",
        "?sourcePath=marketing/pricing.json&locale=vi&queueFilter=needs_review&search=welcome",
      );
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
        "data-source-path",
        "marketing/pricing.json",
      );
    });
    expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
      "data-queue-filter",
      "needs_review",
    );
    expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
      "data-search",
      "welcome",
    );
    act(() => {
      window.history.replaceState(
        null,
        "",
        "?sourcePath=en-US.json&locale=vi&queueFilter=untranslated&search=checkout",
      );
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
      "data-queue-filter",
      "untranslated",
    );
    expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
      "data-search",
      "checkout",
    );
  });

  it("renders the file sidebar, locale selector, and mobile file picker in the CAT shell", async () => {
    render(
      <ContentEditorTestProviders>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath="en-US.json"
          highlightLocale="vi"
        />
      </ContentEditorTestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Files" })).toBeInTheDocument();
      expect(screen.getByLabelText("Source files")).toBeInTheDocument();
      expect(screen.getByLabelText("Target language")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Source file/ })).toBeInTheDocument();
    });
    expect(screen.getByLabelText("Code repositories for string context")).toBeInTheDocument();
  });

  it("passes a saved repository preference into the CAT workspace", async () => {
    localStorage.setItem("job-content-editor-repository:acme:proj_1:en-US.json", "acme/docs");

    render(
      <ContentEditorTestProviders>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath="en-US.json"
          highlightLocale="vi"
        />
      </ContentEditorTestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
        "data-repo",
        "acme/docs",
      );
    });
  });

  it("opens native CAT with the first project target locale when the URL has no locale", async () => {
    render(
      <ContentEditorTestProviders>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath="en-US.json"
          highlightLocale={null}
        />
      </ContentEditorTestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
        "data-target-locale",
        "vi",
      );
    });
    expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
      "data-target-locales",
      "vi,fr-FR",
    );
  });

  it("shows a warning when a requested native locale falls back", async () => {
    render(
      <ContentEditorTestProviders>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath="en-US.json"
          highlightLocale="ja-JP"
        />
      </ContentEditorTestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
        "data-target-locale",
        "vi",
      );
    });
    expect(
      screen.getByText("ja-JP is not a target language for this file. Showing vi instead."),
    ).toBeInTheDocument();
  });

  it("searches every repository when several are linked and none is saved", async () => {
    render(
      <ContentEditorTestProviders>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath="en-US.json"
          highlightLocale="vi"
        />
      </ContentEditorTestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Code repositories for string context")).toHaveTextContent(
        "All repositories (2)",
      );
    });
    expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute("data-repo", "");
  });

  it("auto-selects the only enabled repository and passes it to the workspace", async () => {
    mockRepositories([{ fullName: "acme/web", enabled: true, archived: false }]);

    render(
      <ContentEditorTestProviders>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath="en-US.json"
          highlightLocale="vi"
        />
      </ContentEditorTestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
        "data-repo",
        "acme/web",
      );
    });
  });

  it("shows the saved repository when viewing All Files", async () => {
    localStorage.setItem("job-content-editor-repository:acme:proj_1:*", "acme/docs");

    render(
      <ContentEditorTestProviders>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath={null}
          allFiles
          contentEditorAllFilesEnabled
          highlightLocale="vi"
        />
      </ContentEditorTestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
        "data-repo",
        "acme/docs",
      );
      expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
        "data-source-path",
        "*",
      );
    });
    expect(screen.getByRole("button", { name: "All Files" })).toBeInTheDocument();
    expect(screen.getByLabelText("Code repositories for string context")).toHaveTextContent(
      "acme/docs",
    );
  });

  it("auto-selects the only enabled repository when viewing All Files", async () => {
    mockRepositories([{ fullName: "acme/web", enabled: true, archived: false }]);

    render(
      <ContentEditorTestProviders>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath={null}
          allFiles
          contentEditorAllFilesEnabled
          highlightLocale="vi"
        />
      </ContentEditorTestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("content-editor-workspace")).toHaveAttribute(
        "data-repo",
        "acme/web",
      );
    });
    expect(screen.queryByLabelText("Code repositories for string context")).not.toBeInTheDocument();
  });

  it("saves the chosen repository under the destination file preference key", async () => {
    const user = userEvent.setup();

    render(
      <ContentEditorTestProviders>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath="en-US.json"
          highlightLocale="vi"
          contentEditorAllFilesEnabled
        />
      </ContentEditorTestProviders>,
    );

    await user.click(await screen.findByLabelText("Code repositories for string context"));
    await user.click(await screen.findByRole("option", { name: "acme/docs" }));
    await user.click(screen.getByRole("button", { name: "pricing.json" }));

    expect(
      localStorage.getItem("job-content-editor-repository:acme:proj_1:marketing/pricing.json"),
    ).toBe("github:acme/docs");
    expect(localStorage.getItem("job-content-editor-repository:acme:proj_1:en-US.json")).toBe(
      "github:acme/docs",
    );
  });
});

describe("ProjectFileContentEditorPageContent with lists that are read again", () => {
  const MISSING = "This source file is not in the project file list anymore.";
  let queryClient: QueryClient;
  const open = () =>
    render(
      <ContentEditorTestProviders queryClient={queryClient}>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath="en-US.json"
          highlightLocale="vi"
        />
      </ContentEditorTestProviders>,
    );

  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    mockReadyProjectQuery();
    mockRepositories([]);
    vi.stubGlobal("localStorage", createLocalStorageMock());
  });
  afterEach(() => {
    harmonia.reads = null;
    vi.unstubAllGlobals();
  });

  it("does not call a new file missing because an earlier visit's list lacks it", async () => {
    harmonia.reads = {};
    let showSaved: (saved: { data: unknown; savedAt: number }) => void = () => {};
    const answers = {
      load: (id: string) =>
        id.includes("project-files")
          ? new Promise<{ data: unknown; savedAt: number }>((resolve) => (showSaved = resolve))
          : Promise.resolve(undefined),
      save: async () => {},
      remove: async () => {},
    };
    const stop = keepAnswers({ queryClient, answers, organizationSlug: "acme", uiLocale: "en" });
    let answer: (files: unknown[]) => void = () => {};
    fetchProjectFilesMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    open();
    // The saved list comes after the page has mounted, while REST has not answered.
    await act(async () => {
      showSaved({ data: [pricingFile], savedAt: 1 });
      // The page hears of it in a later task.
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(queryClient.getQueryData(["project-files", "acme"])).toEqual([pricingFile]);
    expect(screen.queryByText(MISSING)).not.toBeInTheDocument();

    await act(async () => answer([pricingFile, enUsFile]));
    expect(await screen.findByTestId("content-editor-workspace")).toHaveAttribute(
      "data-source-path",
      "en-US.json",
    );
    stop();
  });

  it("says that a file is missing once REST confirms it", async () => {
    harmonia.reads = {};
    fetchProjectFilesMock.mockResolvedValue([pricingFile]);
    open();
    expect(await screen.findByText(MISSING)).toBeInTheDocument();
  });

  it("stays open when a read in the background fails", async () => {
    fetchProjectFilesMock.mockResolvedValueOnce([enUsFile]);
    const { rerender } = open();
    const editor = await screen.findByTestId("content-editor-workspace");
    fetchProjectFilesMock.mockRejectedValue(new Error("Files are away"));
    await act(() => queryClient.invalidateQueries({ queryKey: ["project-files", "acme"] }));
    expect(queryClient.getQueryState(["project-files", "acme"])?.status).toBe("error");

    // The project's query failed in the same way: it has its data, and an error.
    useProjectPageQueryMock.mockReturnValue({
      ...useProjectPageQueryMock(),
      isError: true,
      isLoadingError: false,
      isSuccess: false,
      error: new Error("The project is away"),
    });
    rerender(
      <ContentEditorTestProviders queryClient={queryClient}>
        <ProjectFileContentEditorPageContent
          organizationSlug="acme"
          projectId="proj_1"
          sourcePath="en-US.json"
          highlightLocale="vi"
        />
      </ContentEditorTestProviders>,
    );
    expect(screen.getByTestId("content-editor-workspace")).toBe(editor);
    expect(screen.queryByText(/ away$/)).not.toBeInTheDocument();
  });

  it("shows the error when the files never loaded", async () => {
    fetchProjectFilesMock.mockRejectedValue(new Error("Files are away"));
    open();
    expect(await screen.findByText("Files are away")).toBeInTheDocument();
  });
});
