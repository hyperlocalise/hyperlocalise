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

import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { createProjectFileRecord } from "./project-files.fixture";
import { ProjectFilesTree, type ProjectFilesTreeFileSends } from "./project-files-tree";

vi.mock("@/lib/billing/use-ai-features-access", () => ({
  useAiFeaturesAccess: () => ({ status: "allowed" }),
}));

async function openOptionsMenu(container: HTMLElement) {
  const host = container.querySelector("file-tree-container");
  expect(host).toBeTruthy();

  const row = host?.shadowRoot?.querySelector(
    '[data-source-path="marketing/pricing.json"]',
  ) as HTMLElement | null;
  expect(row).toBeTruthy();
  await userEvent.hover(row!);

  const trigger = host?.shadowRoot?.querySelector('[aria-label="Options"]') as HTMLElement | null;
  expect(trigger).toBeTruthy();
  await userEvent.click(trigger!);
}

/**
 * Recreate the production failure mode: parent re-renders with a new `files`
 * array identity (and opens a modal) after Translate with agent. Pierre's host
 * effect used to drop React `renderContextMenu` wiring; the "..." trigger then
 * stayed expanded with no menu content.
 */
function FilesPageWithChurningFiles() {
  const [translateOpen, setTranslateOpen] = useState(false);
  const [renderCount, setRenderCount] = useState(0);

  const file = createProjectFileRecord({
    sourcePath: "marketing/pricing.json",
    storedFileId: "file_pricing",
    provider: null,
  });

  return (
    <>
      <div style={{ width: 640, height: 480 }}>
        <ProjectFilesTree
          files={[file]}
          selectedSourcePath={file.sourcePath}
          onSelectFile={vi.fn()}
          fileActions={{
            organizationSlug: "acme",
            projectId: "proj_1",
            highlightLocale: null,
            projectTargetLocales: ["fr"],
            sourceLocale: "en",
            onViewStrings: vi.fn(),
            onTranslateFile: () => {
              setRenderCount((count) => count + 1);
              setTranslateOpen(true);
            },
            onImportFile: vi.fn(),
            onDownloadFile: vi.fn(),
          }}
        />
      </div>
      <p data-testid="render-count">{renderCount}</p>
      <Dialog open={translateOpen} onOpenChange={setTranslateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Translate with agent</DialogTitle>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" onClick={() => setTranslateOpen(false)}>
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

describe("ProjectFilesTree context menu", () => {
  it("shows Translate with agent in the row Options menu", async () => {
    const file = createProjectFileRecord({
      sourcePath: "marketing/pricing.json",
      storedFileId: "file_pricing",
      provider: null,
    });

    const { container } = render(
      <IntlProvider locale="en" messages={{}}>
        <div style={{ width: 640, height: 480 }}>
          <ProjectFilesTree
            files={[file]}
            selectedSourcePath={file.sourcePath}
            onSelectFile={vi.fn()}
            fileActions={{
              organizationSlug: "acme",
              projectId: "proj_1",
              highlightLocale: null,
              projectTargetLocales: ["fr"],
              sourceLocale: "en",
              onViewStrings: vi.fn(),
              onTranslateFile: vi.fn(),
              onImportFile: vi.fn(),
              onDownloadFile: vi.fn(),
            }}
          />
        </div>
      </IntlProvider>,
    );

    await waitFor(() => {
      expect(container.querySelector("file-tree-container")).toBeTruthy();
    });

    await openOptionsMenu(container);

    await waitFor(() => {
      const menu = document.querySelector('[data-file-tree-context-menu-root="true"]');
      expect(menu).toBeTruthy();
      expect(menu?.textContent).toContain("Translate with agent");
    });
  });

  it("keeps Options menu content after translate dialog open/close with files churn", async () => {
    const { container } = render(
      <IntlProvider locale="en" messages={{}}>
        <FilesPageWithChurningFiles />
      </IntlProvider>,
    );

    await waitFor(() => {
      expect(container.querySelector("file-tree-container")).toBeTruthy();
    });

    await openOptionsMenu(container);
    const firstMenu = await waitFor(() => {
      const menu = document.querySelector('[data-file-tree-context-menu-root="true"]');
      expect(menu).toBeTruthy();
      return menu as HTMLElement;
    });

    await userEvent.click(
      within(firstMenu).getByRole("menuitem", { name: "Translate with agent" }),
    );

    const dialog = await screen.findByRole("dialog", { name: "Translate with agent" });
    expect(screen.getByTestId("render-count")).toHaveTextContent("1");
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Translate with agent" }),
      ).not.toBeInTheDocument();
    });

    await openOptionsMenu(container);

    await waitFor(() => {
      const menu = document.querySelector('[data-file-tree-context-menu-root="true"]');
      expect(menu).toBeTruthy();
      expect(menu?.textContent).toContain("Translate with agent");
      expect(menu?.textContent).toContain("Import translations");
      expect(menu?.textContent).toContain("Download");
    });
  });
});

describe("ProjectFilesTree sent mark", () => {
  it("marks a file once its sends to another project arrive", async () => {
    const file = createProjectFileRecord({
      sourcePath: "requests/report.docx",
      storedFileId: "file_report",
      provider: null,
    });
    const tree = (fileSends?: ProjectFilesTreeFileSends) => (
      <IntlProvider locale="en" messages={{}}>
        <div style={{ width: 640, height: 480 }}>
          <ProjectFilesTree
            files={[file]}
            selectedSourcePath={null}
            onSelectFile={vi.fn()}
            fileSends={fileSends}
          />
        </div>
      </IntlProvider>
    );
    const row = () =>
      container
        .querySelector("file-tree-container")
        ?.shadowRoot?.querySelector('[data-source-path="requests/report.docx"]');

    const { container, rerender } = render(tree());
    // The file's latest job status until the sends arrive.
    await waitFor(() => expect(row()?.textContent).toContain("Running"));

    rerender(
      tree(
        new Map([
          [
            file.sourcePath,
            [
              {
                sourcePath: file.sourcePath,
                destinationProjectId: "project_en",
                destinationProjectName: "Requests (English)",
                locale: "en",
                sentAt: "2026-11-10T13:56:58.674Z",
                changedSinceSent: true,
                replacedInDestination: false,
              },
            ],
          ],
        ]),
      ),
    );

    await waitFor(() => expect(row()?.textContent).toContain("Running · Changed since sent"));
    expect(row()?.innerHTML).toContain("Sent to Requests (English) on");
  });

  it("marks a file whose extraction fails after it is listed, until a corrected version is read", async () => {
    const tree = (state: Partial<ProjectFileRecord>) => (
      <IntlProvider locale="en">
        <div style={{ width: 640, height: 480 }}>
          <ProjectFilesTree
            files={[
              createProjectFileRecord({
                sourcePath: "marketing/pricing.json",
                storedFileId: "file_pricing",
                provider: null,
                ...state,
              }),
            ]}
            selectedSourcePath={null}
            onSelectFile={vi.fn()}
          />
        </div>
      </IntlProvider>
    );
    const { container, rerender } = render(tree({ ingestState: "pending" }));
    const row = () =>
      container
        .querySelector("file-tree-container")
        ?.shadowRoot?.querySelector('[data-source-path="marketing/pricing.json"]');
    await waitFor(() => expect(row()).toBeTruthy());
    expect(row()?.textContent).not.toContain("Couldn't read");

    rerender(tree({ ingestState: "failed", ingestError: "unexpected end of JSON input" }));
    await waitFor(() => expect(row()?.textContent).toContain("Couldn't read"));
    expect(
      row()?.querySelector(
        '[title*="Couldn\'t read the text in this file: unexpected end of JSON input"]',
      ),
    ).toBeTruthy();

    rerender(tree({ ingestState: "ingested", ingestError: null }));
    await waitFor(() => expect(row()?.textContent).not.toContain("Couldn't read"));
  });

  it("reports a file clicked again after the caller kept All files", async () => {
    const file = createProjectFileRecord({
      sourcePath: "marketing/pricing.json",
      storedFileId: "file_pricing",
      provider: null,
    });
    const onSelectFile = vi.fn();
    const tree = (selectionRevision: number) => (
      <IntlProvider locale="en" messages={{}}>
        <div style={{ width: 640, height: 480 }}>
          <ProjectFilesTree
            files={[file]}
            selectedSourcePath=""
            selectionRevision={selectionRevision}
            onSelectFile={onSelectFile}
          />
        </div>
      </IntlProvider>
    );
    const row = () =>
      container
        .querySelector("file-tree-container")
        ?.shadowRoot?.querySelector('[data-source-path="marketing/pricing.json"]') as
        | HTMLElement
        | null
        | undefined;

    const { container, rerender } = render(tree(0));
    await waitFor(() => expect(row()).toBeTruthy());
    await userEvent.click(row()!);
    expect(onSelectFile).toHaveBeenCalledTimes(1);

    // The caller asks to stay (the leave dialog's Stay) and keeps All files.
    rerender(tree(1));
    await userEvent.click(row()!);
    expect(onSelectFile).toHaveBeenCalledTimes(2);
  });

  it("marks a file sent here from another project", async () => {
    const file = createProjectFileRecord({
      sourcePath: "requests/report.docx",
      storedFileId: "file_report",
      provider: null,
      latestJob: null,
    });
    const { container } = render(
      <IntlProvider locale="en" messages={{}}>
        <div style={{ width: 640, height: 480 }}>
          <ProjectFilesTree
            files={[file]}
            selectedSourcePath={null}
            onSelectFile={vi.fn()}
            fileReceipts={
              new Map([
                [
                  file.sourcePath,
                  {
                    sourcePath: file.sourcePath,
                    fromProjectName: "Requests (Chinese)",
                    locale: "en",
                    receivedAt: "2026-11-10T13:56:58.674Z",
                    replaced: null,
                    sentAutomatically: false,
                  },
                ],
              ])
            }
          />
        </div>
      </IntlProvider>,
    );
    const row = () =>
      container
        .querySelector("file-tree-container")
        ?.shadowRoot?.querySelector('[data-source-path="requests/report.docx"]');

    await waitFor(() => expect(row()?.textContent).toContain("From Requests (Chinese)"));
  });
});

describe("ProjectFilesTree search", () => {
  const files = ["web/messages.json", "mobile/messages.json", "docs/guide.json"].map((sourcePath) =>
    createProjectFileRecord({ sourcePath, storedFileId: `file_${sourcePath}`, provider: null }),
  );
  const tree = (searchQuery?: string) => (
    <IntlProvider locale="en" messages={{}}>
      <div style={{ width: 640, height: 480 }}>
        <ProjectFilesTree
          files={files}
          selectedSourcePath={null}
          onSelectFile={vi.fn()}
          searchQuery={searchQuery}
        />
      </div>
    </IntlProvider>
  );
  const host = (container: HTMLElement) => container.querySelector("file-tree-container");
  const noMatches = "No files match this search.";

  it("says so when nothing matches the caller's search, and brings the files back", async () => {
    const { container, rerender } = render(tree(""));
    await waitFor(() => expect(host(container)).toBeTruthy());
    expect(screen.queryByText(noMatches)).not.toBeInTheDocument();

    rerender(tree("nothing-like-this"));
    expect(await screen.findByText(noMatches)).toBeInTheDocument();
    expect(host(container)).not.toBeVisible();

    rerender(tree("guide"));
    await waitFor(() => expect(screen.queryByText(noMatches)).not.toBeInTheDocument());
    expect(host(container)).toBeVisible();

    rerender(tree(""));
    await waitFor(() =>
      expect(
        host(container)?.shadowRoot?.querySelector('[data-source-path="web/messages.json"]'),
      ).toBeTruthy(),
    );
    expect(screen.queryByText(noMatches)).not.toBeInTheDocument();
  });

  it("says so when nothing matches its own search field", async () => {
    render(tree());
    const input = screen.getByRole("searchbox", { name: "Search files" });

    fireEvent.change(input, { target: { value: "nothing-like-this" } });
    expect(await screen.findByText(noMatches)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "" } });
    await waitFor(() => expect(screen.queryByText(noMatches)).not.toBeInTheDocument());
  });

  it("finds a file by a folder that the list doesn't show, and names the folder on its row", async () => {
    const { container } = render(tree("mobile"));
    const row = await waitFor(() => {
      const element = host(container)?.shadowRoot?.querySelector(
        '[data-source-path="mobile/messages.json"]',
      );
      expect(element).toBeTruthy();
      return element!;
    });
    expect(row.getAttribute("data-item-path")).toBe("messages.json");
    expect(row.textContent).toContain("mobile");
  });

  it("selects the file and not its row when the list shows it outside its folder", async () => {
    const onSelectFile = vi.fn();
    const { container } = render(
      <IntlProvider locale="en" messages={{}}>
        <ProjectFilesTree
          files={files}
          selectedSourcePath={null}
          onSelectFile={onSelectFile}
          searchQuery=""
        />
      </IntlProvider>,
    );
    const row = await waitFor(() => {
      const element = host(container)?.shadowRoot?.querySelector('[data-item-path="guide.json"]');
      expect(element).toBeTruthy();
      return element as HTMLElement;
    });
    await userEvent.click(row);
    expect(onSelectFile).toHaveBeenCalledWith("docs/guide.json");
  });
});
