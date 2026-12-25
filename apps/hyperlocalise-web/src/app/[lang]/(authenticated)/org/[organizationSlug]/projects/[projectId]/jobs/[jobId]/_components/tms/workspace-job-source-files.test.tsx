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

const { routerPushMock, lastTreePropsRef } = vi.hoisted(() => ({
  routerPushMock: vi.fn(),
  lastTreePropsRef: { current: null as { onActivateFile?: (sourcePath: string) => void } | null },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: routerPushMock,
  }),
}));

vi.mock("@/packages/files/browsing-files/project-files-tree", () => ({
  ProjectFilesTree: (props: {
    files: Array<{ sourcePath: string }>;
    onSelectFile: (sourcePath: string) => void;
    onActivateFile?: (sourcePath: string) => void;
  }) => {
    lastTreePropsRef.current = props;

    return (
      <div>
        {props.files.map((file) => (
          <button
            key={file.sourcePath}
            type="button"
            onClick={() => props.onSelectFile(file.sourcePath)}
            onDoubleClick={() => props.onActivateFile?.(file.sourcePath)}
          >
            {file.sourcePath}
          </button>
        ))}
      </div>
    );
  },
}));

import { WorkspaceJobSourceFiles } from "./workspace-job-source-files";

const nativeFile = createProjectFileRecord({
  sourcePath: "en-US.json",
  storedFileId: "en-US.json",
  filename: "en-US.json",
});

describe("WorkspaceJobSourceFiles CAT entry UX", () => {
  it("shows Open Editor when files are selected from the task detail panel", () => {
    renderWithIntl(
      <WorkspaceJobSourceFiles
        organizationSlug="acme"
        projectId="proj_1"
        encodedJobId="job_1"
        files={[nativeFile]}
        highlightLocale="vi"
      />,
    );

    expect(screen.getByRole("link", { name: "Open Editor" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Editor" })).toHaveAttribute(
      "href",
      "/org/acme/projects/proj_1/jobs/job_1/strings?targetLocale=vi&storedFileId=en-US.json",
    );
    expect(screen.getByText(/Double-click a file or use Open Editor to edit/i)).toBeInTheDocument();
  });

  it("opens CAT when a file is double-clicked from the task detail panel", async () => {
    const user = userEvent.setup();
    routerPushMock.mockClear();

    renderWithIntl(
      <WorkspaceJobSourceFiles
        organizationSlug="acme"
        projectId="proj_1"
        encodedJobId="job_1"
        files={[nativeFile]}
        highlightLocale="vi"
      />,
    );

    await user.dblClick(screen.getByRole("button", { name: "en-US.json" }));

    expect(routerPushMock).toHaveBeenCalledWith(
      "/org/acme/projects/proj_1/jobs/job_1/strings?targetLocale=vi&storedFileId=en-US.json",
    );
  });

  it("shows the original filename when sourcePath is a stored file id", () => {
    renderWithIntl(
      <WorkspaceJobSourceFiles
        organizationSlug="acme"
        projectId="proj_1"
        encodedJobId="job_1"
        files={[
          createProjectFileRecord({
            sourcePath: "file_3b017712-ec57-448f-8015-ca282a5a103a",
            storedFileId: "file_3b017712-ec57-448f-8015-ca282a5a103a",
            filename: "home.json",
          }),
        ]}
        highlightLocale="vi"
      />,
    );

    expect(screen.getAllByText("home.json").length).toBeGreaterThan(0);
  });

  it("wires onActivateFile for double-click navigation", () => {
    renderWithIntl(
      <WorkspaceJobSourceFiles
        organizationSlug="acme"
        projectId="proj_1"
        encodedJobId="job_1"
        files={[nativeFile]}
        highlightLocale="vi"
      />,
    );

    expect(lastTreePropsRef.current?.onActivateFile).toBeTypeOf("function");
  });
});
