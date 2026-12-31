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

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { createProjectFileRecord } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files.fixture";

function renderWithIntl(ui: ReactElement) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      {ui}
    </IntlProvider>,
  );
}

const { routerPushMock } = vi.hoisted(() => ({ routerPushMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => null,
  useRouter: () => ({
    push: routerPushMock,
  }),
}));

vi.mock("@/packages/files/browsing-files/project-files-tree", () => ({
  ProjectFilesTree: ({
    files,
    onOpenFile,
  }: {
    files: Array<{ sourcePath: string }>;
    onOpenFile?: (sourcePath: string, options: { inNewTab: boolean }) => void;
  }) => (
    <div>
      {files.map(({ sourcePath }) => (
        <button
          key={sourcePath}
          type="button"
          onClick={(event) => onOpenFile?.(sourcePath, { inNewTab: event.ctrlKey })}
        >
          {sourcePath}
        </button>
      ))}
    </div>
  ),
}));

import { WorkspaceJobSourceFiles } from "./workspace-job-source-files";

const nativeFile = createProjectFileRecord({
  sourcePath: "en-US.json",
  storedFileId: "en-US.json",
  filename: "en-US.json",
});
const secondFile = createProjectFileRecord({
  sourcePath: "home.json",
  storedFileId: "home.json",
  filename: "home.json",
});
const EDITOR_HREF =
  "/org/acme/projects/proj_1/jobs/job_1/strings?targetLocale=vi&storedFileId=en-US.json";

function renderFiles(files: ReturnType<typeof createProjectFileRecord>[]) {
  return renderWithIntl(
    <WorkspaceJobSourceFiles
      organizationSlug="acme"
      projectId="proj_1"
      encodedJobId="job_1"
      files={files}
      highlightLocale="vi"
    />,
  );
}

describe("WorkspaceJobSourceFiles", () => {
  it("links the only file of a job to the editor", () => {
    renderFiles([nativeFile]);

    expect(screen.getByRole("link", { name: "en-US.json" })).toHaveAttribute("href", EDITOR_HREF);
    expect(screen.getByText(/Click a file to translate it into/)).toBeInTheDocument();
  });

  it("opens one of several files with one click", async () => {
    const user = userEvent.setup();
    routerPushMock.mockClear();
    renderFiles([nativeFile, secondFile]);

    await user.click(screen.getByRole("button", { name: "en-US.json" }));

    expect(routerPushMock).toHaveBeenCalledWith(EDITOR_HREF);
  });

  it("opens a file in a new tab when asked to", async () => {
    const user = userEvent.setup();
    routerPushMock.mockClear();
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    renderFiles([nativeFile, secondFile]);

    await user.keyboard("{Control>}");
    await user.click(screen.getByRole("button", { name: "en-US.json" }));

    expect(open).toHaveBeenCalledWith(EDITOR_HREF, "_blank", "noopener");
    expect(routerPushMock).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it("shows the original filename when sourcePath is a stored file id", () => {
    renderFiles([
      createProjectFileRecord({
        sourcePath: "file_3b017712-ec57-448f-8015-ca282a5a103a",
        storedFileId: "file_3b017712-ec57-448f-8015-ca282a5a103a",
        filename: "home.json",
      }),
    ]);

    expect(screen.getByRole("link", { name: "home.json" })).toBeInTheDocument();
  });
});
