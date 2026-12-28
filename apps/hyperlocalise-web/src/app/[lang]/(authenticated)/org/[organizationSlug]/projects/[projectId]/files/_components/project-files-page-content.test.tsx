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

import { cleanup, act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, type ReactElement, type ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  AppUploadsSign,
  FollowedUploadsProvider,
} from "@/components/app-shell/uploads/followed-uploads";
import { stubUploadRequests } from "@/test/mocks/stub-upload-requests";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import { createProjectFileRecord } from "./project-files.fixture";

function renderWithIntl(ui: ReactElement) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      {ui}
    </IntlProvider>,
  );
}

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

const {
  routerPushMock,
  routerReplaceMock,
  searchParamsMock,
  uploadMutateMock,
  behaviorMock,
  uploadMutation,
  invalidateQueriesMock,
  goSvcClientMock,
  isBranchMissingMock,
  loadedProject,
  projectQueryMock,
} = vi.hoisted(() => {
  const loadedProject = { sourceLocale: "en", targetLocales: ["vi", "fr-FR"] };
  const projectQuery = {
    isLoading: false,
    isError: false,
    data: loadedProject as typeof loadedProject | undefined,
    refetch: () => Promise.resolve({ data: loadedProject }),
  };
  return {
    loadedProject,
    projectQueryMock: vi.fn(() => projectQuery),
    isBranchMissingMock: vi.fn((_input: { branch: string | null; enabled: boolean }) => false),
    uploadMutation: {
      run: (_input: unknown): Promise<unknown> => Promise.resolve(),
      succeed: (_data: unknown): Promise<void> => Promise.resolve(),
    },
    invalidateQueriesMock: vi.fn(),
    goSvcClientMock: {
      storedFile: { startUpload: vi.fn() },
      project: { uploadFile: vi.fn(), importTranslations: vi.fn() },
    },
    routerPushMock: vi.fn(),
    routerReplaceMock: vi.fn(),
    searchParamsMock: vi.fn(() => "sourcePath=en-US.json&locale=vi"),
    uploadMutateMock: vi.fn(),
    behaviorMock: vi.fn(
      (): { approvedTranslationsOnSourceChange: string } | undefined => undefined,
    ),
  };
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/org/acme/projects/proj_1/files",
  useRouter: () => ({
    push: routerPushMock,
    replace: routerReplaceMock,
    prefetch: () => {},
  }),
  useSearchParams: () => new URLSearchParams(searchParamsMock()),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useMutation: (options: {
      mutationFn: (input: unknown) => Promise<unknown>;
      onSuccess: (data: unknown) => Promise<void>;
    }) => {
      uploadMutation.run = options.mutationFn;
      uploadMutation.succeed = options.onSuccess;
      return { mutate: uploadMutateMock, isPending: false };
    },
    useQuery: () => ({ data: behaviorMock() }),
    useQueryClient: () => ({
      invalidateQueries: invalidateQueriesMock,
    }),
  };
});

vi.mock("./project-files-tree-panel", () => ({
  ALL_LANGUAGES: "all",
  PROJECT_FILES_PAGE_SIZE: 500,
  PROJECT_FILES_MAX_LIMIT: 1000,
  projectFilesQueryKey: () => ["project-files"],
  sortFilesByPath: (files: unknown[]) => files,
  ProjectFilesTreePanel: ({
    onOpenFile,
    onLoadedFilesChange,
    selectedSourcePath,
    fileActions,
    uploadedMark,
    doneLabelAt,
    locale,
  }: {
    locale?: string | null;
    onOpenFile: (sourcePath: string, options: { inNewTab: boolean }) => void;
    selectedSourcePath: string | null;
    onLoadedFilesChange?: (files: (typeof enUsFile)[]) => void;
    uploadedMark?: ReactNode;
    doneLabelAt?: (sourcePath: string) => string | null;
    fileActions?: {
      onDownloadFile?: (file: typeof pricingFile) => void;
      onTranslateFile?: (file: typeof pricingFile) => void;
      onImportFile?: (file: typeof pricingFile) => void;
    };
  }) => {
    useEffect(() => {
      onLoadedFilesChange?.([enUsFile, pricingFile]);
    }, [onLoadedFilesChange]);

    return (
      <div>
        {uploadedMark}
        <output aria-label="Language of the progress">{locale}</output>
        <output aria-label="Result on en.json">{doneLabelAt?.("en.json")}</output>
        <output aria-label="Marked file">{selectedSourcePath}</output>
        <button
          type="button"
          onClick={(event) => onOpenFile("en-US.json", { inNewTab: event.ctrlKey })}
        >
          en-US.json
        </button>
        <output aria-label="File actions">
          {Object.entries(fileActions ?? {})
            .filter(([, action]) => typeof action === "function")
            .map(([name]) => name)
            .join(" ")}
        </output>
        <button type="button" onClick={() => fileActions?.onDownloadFile?.(pricingFile)}>
          Download pricing from context menu
        </button>
        <button type="button" onClick={() => fileActions?.onTranslateFile?.(pricingFile)}>
          Translate pricing from context menu
        </button>
        <button type="button" onClick={() => fileActions?.onImportFile?.(pricingFile)}>
          Import pricing from context menu
        </button>
      </div>
    );
  },
}));

vi.mock("./create-translation-job-dialog", () => ({
  CreateTranslationJobDialog: ({ open }: { open: boolean }) =>
    open ? <div role="dialog" aria-label="Translate with agent" /> : null,
}));

vi.mock("./import-translations-dialog", () => ({
  ImportTranslationsDialog: ({ open, canApprove }: { open: boolean; canApprove?: boolean }) =>
    open ? (
      <div
        role="dialog"
        aria-label="Import translations"
        data-can-approve={String(canApprove ?? true)}
      />
    ) : null,
}));

vi.mock("./download-translations-dialog", () => ({
  DownloadTranslationsDialog: ({
    open,
    initialSourcePath,
  }: {
    open: boolean;
    initialSourcePath?: string;
  }) =>
    open ? (
      <div role="dialog" aria-label="Download translations">
        {initialSourcePath ? <span>{initialSourcePath}</span> : null}
      </div>
    ) : null,
}));

vi.mock("./project-file-segmentation-dialog", () => ({
  ProjectFileSegmentationDialog: ({ open }: { open: boolean }) =>
    open ? <div role="dialog" aria-label="Segmentation settings" /> : null,
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: goSvcClientMock, loading: false }),
}));

vi.mock("./project-files-branch-filter", () => ({
  ProjectFilesBranchFilter: () => null,
  useIsProjectBranchMissing: isBranchMissingMock,
}));

vi.mock("../../_components/project-page-shell", () => ({
  ProjectPageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ProjectSectionHeader: ({ section, actions }: { section: string; actions?: ReactNode }) => (
    <header>
      <h2>{section}</h2>
      {actions}
    </header>
  ),
  useProjectPageQuery: () => projectQueryMock(),
}));

import { ProjectFilesPageContent } from "./project-files-page-content";

describe("ProjectFilesPageContent source language check", () => {
  function sourceOnlyXliff(sourceLanguage: string, padding = "") {
    return new File(
      [
        `<xliff version="1.2"><file source-language="${sourceLanguage}"><body><trans-unit id="a"><source>Text</source></trans-unit></body></file></xliff>`,
        padding,
      ],
      "messages.xliff",
    );
  }

  async function pick(file: File) {
    renderWithIntl(<ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />);
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [file] },
    });
    return screen.findByRole("button", { name: "Upload" });
  }

  it.each([
    ["a file with no translations", ""],
    ["a file too large for the translation preview", " ".repeat(21 * 1024 * 1024)],
  ])("blocks %s in another source language", async (_name, padding) => {
    const upload = await pick(sourceOnlyXliff("de-DE", padding));

    expect(await screen.findByText(/source language is/)).toHaveTextContent("de-DE");
    expect(upload).toBeDisabled();
  });

  it("enables Upload only once the source language is read", async () => {
    const file = sourceOnlyXliff("en-US");
    const header = Promise.withResolvers<string>();
    vi.spyOn(file, "slice").mockReturnValue({ text: () => header.promise } as Blob);
    const upload = await pick(file);

    expect(upload).toBeDisabled();
    header.resolve(await file.text());
    await waitFor(() => expect(upload).toBeEnabled());
  });
});

describe("ProjectFilesPageContent CAT entry UX", () => {
  beforeEach(() => {
    searchParamsMock.mockReturnValue("sourcePath=en-US.json&locale=vi");
    routerPushMock.mockClear();
    routerReplaceMock.mockReset();
    routerReplaceMock.mockImplementation((url: string) => {
      const query = url.includes("?") ? url.split("?")[1] : "";
      searchParamsMock.mockReturnValue(query);
    });
  });

  it("opens a file with one click", async () => {
    const user = userEvent.setup();

    renderWithIntl(<ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />);

    await user.click(screen.getByRole("button", { name: "en-US.json" }));

    expect(routerPushMock).toHaveBeenCalledWith(
      "/org/acme/projects/proj_1/files/content-editor?sourcePath=en-US.json&locale=vi&branch=main",
    );
  });

  it("falls back to a native project target locale when no URL locale is selected", async () => {
    const user = userEvent.setup();
    searchParamsMock.mockReturnValue("sourcePath=en-US.json");

    renderWithIntl(<ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />);

    await user.click(screen.getByRole("button", { name: "en-US.json" }));

    expect(routerPushMock).toHaveBeenCalledWith(
      "/org/acme/projects/proj_1/files/content-editor?sourcePath=en-US.json&locale=vi&branch=main",
    );
  });

  it("adds up all languages, and still opens a file in one of them", async () => {
    const user = userEvent.setup();
    renderWithIntl(<ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />);
    expect(screen.getByLabelText("Language of the progress")).toHaveTextContent("vi");

    await user.click(screen.getByRole("button", { name: /Language of the work left/ }));
    await user.click(await screen.findByText("All languages"));
    expect(routerReplaceMock).toHaveBeenCalledWith(
      "/org/acme/projects/proj_1/files?sourcePath=en-US.json&locale=all",
      { scroll: false },
    );

    cleanup();
    renderWithIntl(<ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />);
    expect(screen.getByLabelText("Language of the progress")).toHaveTextContent("all");
    expect(screen.getByRole("button", { name: /All languages/ })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "en-US.json" }));
    expect(routerPushMock).toHaveBeenCalledWith(
      "/org/acme/projects/proj_1/files/content-editor?sourcePath=en-US.json&locale=vi&branch=main",
    );
  });

  it("opens a file in a new tab, and stays", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const user = userEvent.setup();
    renderWithIntl(<ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />);

    await user.keyboard("{Control>}");
    await user.click(screen.getByRole("button", { name: "en-US.json" }));

    expect(open).toHaveBeenCalledWith(
      "/org/acme/projects/proj_1/files/content-editor?sourcePath=en-US.json&locale=vi&branch=main",
      "_blank",
      "noopener",
    );
    expect(routerPushMock).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it("leaves the address of the opened file, so that going back marks it", async () => {
    searchParamsMock.mockReturnValue("locale=vi");
    const user = userEvent.setup();
    renderWithIntl(<ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />);

    await user.click(screen.getByRole("button", { name: "en-US.json" }));

    expect(window.location.search).toBe("?locale=vi&sourcePath=en-US.json");
    window.history.replaceState(null, "", "/");
  });

  it("shows only the upload and import buttons in the header, whatever is selected", () => {
    renderWithIntl(<ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />);

    expect(screen.queryByRole("button", { name: "Translate with agent" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import translations" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add files" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Download" })).not.toBeInTheDocument();
  });

  it("opens the download dialog for the context-menu file without selecting it first", async () => {
    const user = userEvent.setup();

    renderWithIntl(<ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />);

    await user.click(screen.getByRole("button", { name: "Download pricing from context menu" }));

    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "Download translations" })).toBeInTheDocument();
    });
    expect(screen.getByText(pricingFile.sourcePath)).toBeInTheDocument();
    expect(routerReplaceMock).not.toHaveBeenCalled();
  });

  it("opens translate and import dialogs from the context menu for the clicked file", async () => {
    const user = userEvent.setup();

    renderWithIntl(<ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />);

    await user.click(screen.getByRole("button", { name: "Translate pricing from context menu" }));
    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "Translate with agent" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Import pricing from context menu" }));
    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "Import translations" })).toBeInTheDocument();
    });
  });

  it("forwards canApproveImports=false to the context-menu import dialog", async () => {
    const user = userEvent.setup();

    renderWithIntl(
      <ProjectFilesPageContent
        organizationSlug="acme"
        projectId="proj_1"
        canApproveImports={false}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Import pricing from context menu" }));
    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "Import translations" })).toHaveAttribute(
        "data-can-approve",
        "false",
      );
    });
  });

  it("waits for the project's languages when a file is opened before they load", async () => {
    let finishLoading = (_result: { data: typeof loadedProject }) => {};
    const refetch = () =>
      new Promise<{ data: typeof loadedProject }>((resolve) => {
        finishLoading = resolve;
      });
    const loading = { isLoading: true, isError: false, data: undefined, refetch };
    const loadedQuery = projectQueryMock();
    projectQueryMock.mockReturnValue(loading);
    try {
      const user = userEvent.setup();
      renderWithIntl(<ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />);

      await user.click(screen.getByRole("button", { name: "en-US.json" }));
      expect(routerPushMock).not.toHaveBeenCalled();
      expect(screen.queryByText(/no target language/i)).not.toBeInTheDocument();

      finishLoading({ data: loadedProject });
      await waitFor(() => {
        expect(routerPushMock).toHaveBeenCalledWith(expect.stringContaining("locale=vi"));
      });
    } finally {
      projectQueryMock.mockReturnValue(loadedQuery);
    }
  });

  it("offers to keep approved translations only when the project sends them to review", async () => {
    const user = userEvent.setup();
    const upload = new File(["{}"], "en-US.json", { type: "application/json" });
    behaviorMock.mockReturnValue({ approvedTranslationsOnSourceChange: "stay_approved" });
    const { container, rerender } = renderWithIntl(
      <ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />,
    );
    await user.upload(container.querySelector('input[type="file"]') as HTMLInputElement, upload);
    expect(
      screen.queryByRole("checkbox", { name: "Keep translations approved" }),
    ).not.toBeInTheDocument();

    behaviorMock.mockReturnValue({ approvedTranslationsOnSourceChange: "needs_review" });
    rerender(
      <IntlProvider locale="en" messages={{}}>
        <ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />
      </IntlProvider>,
    );
    const keepApproved = await screen.findByRole("checkbox", {
      name: "Keep translations approved",
    });
    expect(keepApproved).toHaveAccessibleDescription(/For typo or punctuation fixes/);
    await user.click(keepApproved);
    await user.click(screen.getByRole("button", { name: "Upload" }));
    expect(uploadMutateMock).toHaveBeenCalledWith({
      files: [upload],
      keepApproved: true,
      deleteMissingKeys: false,
      translationImports: [],
    });
  });

  it("asks before an upload deletes the strings it no longer has", async () => {
    const user = userEvent.setup();
    const upload = new File(["{}"], "en-US.json", { type: "application/json" });
    const { container } = renderWithIntl(
      <ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />,
    );
    await user.upload(container.querySelector('input[type="file"]') as HTMLInputElement, upload);

    const deleteMissing = screen.getByRole("checkbox", {
      name: "Delete strings missing from this upload",
    });
    expect(deleteMissing).not.toBeChecked();
    expect(deleteMissing).toHaveAccessibleDescription(/You can't undo this/);
    await user.click(deleteMissing);
    await user.click(screen.getByRole("button", { name: "Upload" }));
    expect(uploadMutateMock).toHaveBeenCalledWith(
      expect.objectContaining({ files: [upload], deleteMissingKeys: true }),
    );
  });
});

describe("ProjectFilesPageContent with a branch that does not exist", () => {
  afterEach(() => {
    isBranchMissingMock.mockReset();
    isBranchMissingMock.mockReturnValue(false);
    routerReplaceMock.mockReset();
  });

  it("says so, offers no upload, and goes back to main", async () => {
    const user = userEvent.setup();
    searchParamsMock.mockReturnValue("branch=gone");
    isBranchMissingMock.mockReturnValue(true);

    const { container } = renderWithIntl(
      <ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />,
    );

    expect(isBranchMissingMock).toHaveBeenCalledWith(
      expect.objectContaining({ branch: "gone", enabled: true }),
    );
    expect(screen.getByText("Branch not found")).toBeInTheDocument();
    expect(screen.getByText(/no branch named “gone”/)).toBeInTheDocument();
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByRole("button", { name: "en-US.json" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "View main" }));
    expect(routerReplaceMock).toHaveBeenCalledWith("/org/acme/projects/proj_1/files?branch=main", {
      scroll: false,
    });
  });
});

describe("ProjectFilesPageContent for a role that cannot upload source files", () => {
  it("offers to import translations but not to add files", () => {
    searchParamsMock.mockReturnValue("");
    renderWithIntl(
      <ProjectFilesPageContent
        organizationSlug="acme"
        projectId="proj_1"
        canUploadSources={false}
      />,
    );

    expect(screen.queryByRole("button", { name: "Add files" })).not.toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.getByRole("button", { name: "Import translations" })).toBeInTheDocument();
  });

  it("offers no change to a file that the server would refuse", () => {
    const fileActionsFor = (canUploadSources: boolean) => {
      const { unmount } = renderWithIntl(
        <ProjectFilesPageContent
          organizationSlug="acme"
          projectId="proj_1"
          canUploadSources={canUploadSources}
        />,
      );
      const names = screen
        .getByLabelText("File actions")
        .textContent!.split(" ")
        .filter((name) => name.startsWith("on"));
      unmount();
      return names;
    };
    const everyone = ["onViewStrings", "onTranslateFile", "onImportFile", "onDownloadFile"];

    expect(fileActionsFor(false)).toEqual(everyone);
    expect(fileActionsFor(true)).toEqual([
      ...everyone,
      "onSegmentationSettings",
      "onMessageFormatSettings",
      "onImportSettings",
      "onUseTranslationAsSource",
      "onMoveFile",
      "onDeleteFile",
    ]);
  });
});

describe("ProjectFilesPageContent for a role that cannot import translations", () => {
  it("offers no import from the toolbar or a file's menu", async () => {
    const user = userEvent.setup();
    searchParamsMock.mockReturnValue("");
    renderWithIntl(
      <ProjectFilesPageContent
        organizationSlug="acme"
        projectId="proj_1"
        canImportTranslations={false}
      />,
    );

    expect(screen.queryByRole("button", { name: "Import translations" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Import pricing from context menu" }));
    expect(screen.queryByRole("dialog", { name: "Import translations" })).not.toBeInTheDocument();
  });
});

describe("ProjectFilesPageContent uploads", () => {
  const en = new File(["{}"], "en.json", { type: "application/json" });
  const home = new File(["{ }"], "home.json", { type: "application/json" });
  const variables = {
    files: [en, home],
    keepApproved: true,
    deleteMissingKeys: false,
    translationImports: [],
  };

  beforeEach(() => {
    searchParamsMock.mockReturnValue("");
    const { storedFile, project } = goSvcClientMock;
    storedFile.startUpload.mockReset();
    storedFile.startUpload.mockImplementation(
      async (_slug: string, input: { filename: string }) => ({
        uploadId: `upload-${input.filename}`,
        upload: { url: "https://s3.example/put", method: "PUT", headers: null, expiresAt: "" },
      }),
    );
    project.uploadFile.mockReset();
    project.uploadFile.mockResolvedValue({});
    project.importTranslations.mockReset();
    stubUploadRequests();
    // The translation imports send their files without reporting how far they are.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 200 })),
    );
    renderWithIntl(<ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("stores each file in S3, then records it as part of one drop", async () => {
    await expect(uploadMutation.run(variables)).resolves.toMatchObject({
      result: { succeeded: [en, home], failed: [] },
      started: [],
    });

    expect(goSvcClientMock.storedFile.startUpload).toHaveBeenCalledWith(
      "acme",
      expect.objectContaining({ purpose: "project_source", storageProvider: "s3" }),
    );
    const recorded = goSvcClientMock.project.uploadFile.mock.calls.map(
      ([, , body]) => body as { workflowRunId: string },
    );
    expect(recorded).toEqual(
      ["en.json", "home.json"].map((sourcePath) => ({
        uploadId: `upload-${sourcePath}`,
        sourcePath,
        branch: "main",
        keepApproved: true,
        deleteMissingKeys: false,
        workflowRunId: expect.stringMatching(/^files-page-/),
        uploadSurface: "files_page",
      })),
    );
    expect(recorded[0]?.workflowRunId).toBe(recorded[1]?.workflowRunId);
  });

  it("goes on in the header once the page is left, with the reason of a file that failed", async () => {
    cleanup();
    const app = (page: ReactNode) => (
      <IntlProvider locale="en" messages={{}}>
        <FollowedUploadsProvider>
          <AppUploadsSign />
          {page}
        </FollowedUploadsProvider>
      </IntlProvider>
    );
    const { rerender } = render(
      app(<ProjectFilesPageContent organizationSlug="acme" projectId="proj_1" />),
    );
    let refuse = (_error: Error) => {};
    goSvcClientMock.project.uploadFile.mockImplementationOnce(
      () => new Promise((_, reject) => (refuse = reject)),
    );
    let run: Promise<unknown> = Promise.resolve();
    await act(async () => {
      run = uploadMutation.run({
        files: [new File(["{}"], "en-US.json")],
        keepApproved: false,
        deleteMissingKeys: false,
        translationImports: [],
      });
      await vi.waitFor(() => expect(goSvcClientMock.project.uploadFile).toHaveBeenCalled());
    });
    expect(screen.queryByRole("button", { name: /Finishing/ })).toBeNull();

    rerender(app(null));
    await userEvent.click(screen.getByRole("button", { name: /Finishing/ }));
    await act(async () => {
      refuse(
        new GoSvcClientError({ code: "empty", message: "The file has no strings", status: 422 }),
      );
      await run;
    });
    expect(await screen.findByText("The file has no strings")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Files" })).toHaveAttribute(
      "href",
      "/org/acme/projects/proj_1/files?branch=main",
    );
  });

  it("names the file when storage or the network fails", async () => {
    stubUploadRequests({ status: 403 });
    await expect(uploadMutation.run(variables)).resolves.toMatchObject({
      result: { failed: [en, home], firstError: new Error("Couldn't upload en.json") },
    });
    expect(goSvcClientMock.project.uploadFile).not.toHaveBeenCalled();
  });

  it("shows go-svc's reason when it refuses the file", async () => {
    goSvcClientMock.project.uploadFile.mockRejectedValue(
      new GoSvcClientError({
        code: "protected_branch",
        message: "This branch is protected.",
        status: 409,
      }),
    );
    await expect(uploadMutation.run(variables)).resolves.toMatchObject({
      result: { firstError: new Error("Couldn't upload en.json: This branch is protected.") },
    });
  });

  it("names an empty file, which go-svc refuses before it is stored", async () => {
    goSvcClientMock.storedFile.startUpload.mockRejectedValue(
      new GoSvcClientError({
        code: "invalid_upload_payload",
        message: "The file is empty",
        status: 400,
      }),
    );
    await expect(uploadMutation.run(variables)).resolves.toMatchObject({
      result: { firstError: new Error("Couldn't upload en.json: The file is empty") },
    });
    expect(goSvcClientMock.project.uploadFile).not.toHaveBeenCalled();
  });

  it("carries on after a file fails and leaves only that file to upload again", async () => {
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [en, home] },
    });
    goSvcClientMock.project.uploadFile.mockRejectedValueOnce(new Error("offline"));
    invalidateQueriesMock.mockClear();

    await act(async () => {
      await uploadMutation.succeed(await uploadMutation.run(variables));
    });

    expect(goSvcClientMock.project.uploadFile).toHaveBeenCalledTimes(2);
    expect(screen.getByText("en.json")).toBeInTheDocument();
    expect(screen.queryByText("home.json")).not.toBeInTheDocument();
    expect(invalidateQueriesMock).toHaveBeenCalledWith({ queryKey: ["project-files"] });
    expect(screen.getByText("File uploaded")).toBeInTheDocument();
    expect(screen.getByText("Couldn't upload 1 file")).toBeInTheDocument();
    expect(screen.getByText("Couldn't upload: offline")).toBeInTheDocument();
  });

  it("names the files that one upload has no room for", () => {
    const files = Array.from({ length: 16 }, (_, index) => new File(["{}"], `${index + 1}.json`));
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files },
    });
    expect(screen.getByText("Couldn't add 6 files")).toBeInTheDocument();
    expect(
      screen.getByText(/then add 11\.json, 12\.json, 13\.json, and 3 more\./),
    ).toBeInTheDocument();
  });

  it("says on the row that one file uploaded, and at the list's title that several did", async () => {
    await act(async () => {
      await uploadMutation.succeed(await uploadMutation.run({ ...variables, files: [en] }));
    });
    expect(screen.getByRole("status", { name: "Result on en.json" })).toHaveTextContent(
      "File uploaded",
    );

    await act(async () => {
      await uploadMutation.succeed(await uploadMutation.run(variables));
    });
    expect(screen.getByRole("status", { name: "Result on en.json" })).toBeEmptyDOMElement();
    expect(screen.getByText("2 files uploaded")).toBeInTheDocument();
  });

  it("starts no translation import for a file that did not upload", async () => {
    goSvcClientMock.project.uploadFile.mockRejectedValue(new Error("offline"));
    await uploadMutation.run({
      ...variables,
      files: [en],
      translationImports: [
        {
          file: en,
          locale: "vi",
          status: "needs_review",
          protections: { allowEqualToSource: false, overwriteApproved: false },
        },
      ],
    });
    expect(goSvcClientMock.project.importTranslations).not.toHaveBeenCalled();
  });

  it("keeps the uploads when a translation import cannot start", async () => {
    const { importTranslations } = goSvcClientMock.project;
    importTranslations.mockResolvedValueOnce({ import: { id: "file_1" } });
    importTranslations.mockRejectedValueOnce(
      new Error("Locale is not a target locale of this project."),
    );
    const bilingual = {
      file: en,
      status: "needs_review",
      protections: { allowEqualToSource: false, overwriteApproved: false },
    };

    await expect(
      uploadMutation.run({
        ...variables,
        files: [en],
        translationImports: [
          { ...bilingual, locale: "vi" },
          { ...bilingual, locale: "fr-FR" },
        ],
      }),
    ).resolves.toMatchObject({
      started: [
        { locale: "vi", importId: "file_1", startError: null },
        {
          locale: "fr-FR",
          importId: null,
          startError: "Locale is not a target locale of this project.",
        },
      ],
    });
  });
});
