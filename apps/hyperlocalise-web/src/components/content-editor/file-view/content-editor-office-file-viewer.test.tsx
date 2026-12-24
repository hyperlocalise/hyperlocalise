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

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import {
  ContentEditorStaleFileError,
  type ContentEditorSaveFile,
} from "@/components/content-editor/shared/content-editor-file-save";

import {
  emptyOfficeSnapshot,
  exportOfficeSnapshotToFile,
  loadOfficeSnapshotFromUrl,
} from "./content-editor-office-convert";
import { ContentEditorOfficeFileViewerPane } from "./content-editor-office-file-viewer";
import {
  mountCatUniverHost,
  type ContentEditorUniverHostHandle,
} from "./content-editor-univer-host";

// These tests cover when the editor mounts, not how a Word file is read.
vi.mock("./content-editor-office-convert", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./content-editor-office-convert")>()),
  exportOfficeSnapshotToFile: vi.fn(),
  loadOfficeSnapshotFromUrl: vi.fn(),
}));

// Univer draws on canvas, which happy-dom does not provide.
vi.mock("./content-editor-univer-host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./content-editor-univer-host")>()),
  mountCatUniverHost: vi.fn(),
}));

const loadSnapshot = vi.mocked(loadOfficeSnapshotFromUrl);
const mountHost = vi.mocked(mountCatUniverHost);

function createHost(): ContentEditorUniverHostHandle {
  return {
    getSnapshot: vi.fn<ContentEditorUniverHostHandle["getSnapshot"]>(),
    dispose: vi.fn<ContentEditorUniverHostHandle["dispose"]>(),
  };
}

function renderPane(
  src: string | null,
  props: Partial<Parameters<typeof ContentEditorOfficeFileViewerPane>[0]> = {},
) {
  return (
    <ContentEditorTestProviders>
      <ContentEditorOfficeFileViewerPane
        kind="docx"
        role="target"
        src={src}
        filename="brief.docx"
        onSave={() => undefined}
        {...props}
      />
    </ContentEditorTestProviders>
  );
}

async function waitForEditorReady() {
  await waitFor(() => {
    expect(screen.getByRole("button", { name: /save edits/i })).toBeEnabled();
  });
}

beforeEach(() => {
  loadSnapshot.mockImplementation(async ({ kind, filename }) =>
    emptyOfficeSnapshot(kind, filename),
  );
});

afterEach(() => {
  loadSnapshot.mockReset();
  mountHost.mockReset();
});

describe("ContentEditorOfficeFileViewerPane", () => {
  it("mounts the editor once and keeps it across re-renders", async () => {
    const host = createHost();
    mountHost.mockResolvedValue(host);

    const { rerender } = render(renderPane("https://example.com/brief.docx"));
    await waitForEditorReady();

    rerender(renderPane("https://example.com/brief.docx"));
    await waitForEditorReady();

    expect(mountHost).toHaveBeenCalledTimes(1);
    expect(host.dispose).not.toHaveBeenCalled();
  });

  it("disposes the editor when the file changes and when the pane unmounts", async () => {
    const first = createHost();
    const second = createHost();
    mountHost.mockResolvedValueOnce(first).mockResolvedValueOnce(second);

    const { rerender, unmount } = render(renderPane("https://example.com/brief.docx"));
    await waitForEditorReady();

    rerender(renderPane("https://example.com/brief-v2.docx"));
    await waitFor(() => {
      expect(mountHost).toHaveBeenCalledTimes(2);
    });
    await waitForEditorReady();

    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(second.dispose).not.toHaveBeenCalled();

    unmount();
    expect(second.dispose).toHaveBeenCalledTimes(1);
  });

  it("disposes an editor that finishes mounting after the file changed", async () => {
    const stale = createHost();
    const current = createHost();
    let finishStaleMount: (host: ContentEditorUniverHostHandle) => void = () => undefined;
    mountHost
      .mockImplementationOnce(
        () =>
          new Promise<ContentEditorUniverHostHandle>((resolve) => {
            finishStaleMount = resolve;
          }),
      )
      .mockResolvedValueOnce(current);

    const { rerender } = render(renderPane("https://example.com/brief.docx"));
    await waitFor(() => {
      expect(mountHost).toHaveBeenCalledTimes(1);
    });
    expect(mountHost.mock.calls[0]?.[0].signal?.aborted).toBe(false);

    rerender(renderPane("https://example.com/brief-v2.docx"));
    await waitForEditorReady();
    expect(mountHost.mock.calls[0]?.[0].signal?.aborted).toBe(true);

    finishStaleMount(stale);
    await waitFor(() => {
      expect(stale.dispose).toHaveBeenCalledTimes(1);
    });
    expect(current.dispose).not.toHaveBeenCalled();
  });

  it("opens the source in an editable Word target that has no translated file", async () => {
    mountHost.mockResolvedValue(createHost());

    render(renderPane(null, { seedSrc: "https://example.com/source.docx" }));
    await waitForEditorReady();

    expect(loadSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ src: "https://example.com/source.docx" }),
    );
  });

  it("opens the translated file when one exists", async () => {
    mountHost.mockResolvedValue(createHost());

    render(
      renderPane("https://example.com/target.docx", { seedSrc: "https://example.com/source.docx" }),
    );
    await waitForEditorReady();

    expect(loadSnapshot).toHaveBeenCalledTimes(1);
    expect(loadSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ src: "https://example.com/target.docx" }),
    );
  });

  it("keeps unsaved edits when someone else saves, and saves them only on request", async () => {
    const user = userEvent.setup();
    const [opened, theirs, mine] = ["brief", "theirs", "mine"].map(
      (name) => `https://example.com/${name}.docx`,
    ) as [string, string, string];
    const snapshot = emptyOfficeSnapshot("docx", "brief.docx");
    mountHost.mockResolvedValue({ ...createHost(), getSnapshot: () => snapshot });
    vi.mocked(exportOfficeSnapshotToFile).mockResolvedValue(new File(["docx"], "brief.docx"));
    const onSave = vi
      .fn<ContentEditorSaveFile>()
      .mockRejectedValueOnce(new ContentEditorStaleFileError("changed", { theirsSrc: theirs }))
      .mockResolvedValue({ targetAssetUrl: mine });

    const { rerender } = render(renderPane(opened, { onSave }));
    await waitForEditorReady();
    act(() => mountHost.mock.calls[0]?.[0].onEdit?.());
    rerender(renderPane(theirs, { onSave }));
    await waitForEditorReady();
    expect(mountHost).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /save edits/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]?.[1]).toEqual({ shownSrc: opened });

    const staleFile = { theirsSrc: theirs };
    rerender(renderPane(theirs, { onSave, staleFile }));
    await user.click(await screen.findByRole("button", { name: "Keep mine" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave.mock.calls[1]?.[1]).toEqual({ shownSrc: theirs, keepMine: true });
  });

  it("does not open the source in a read-only target", async () => {
    render(renderPane(null, { seedSrc: "https://example.com/source.docx", canEdit: false }));

    expect(await screen.findByText("No translated file yet")).toBeVisible();
    expect(loadSnapshot).not.toHaveBeenCalled();
    expect(mountHost).not.toHaveBeenCalled();
  });

  it("renders Save in the given container instead of in the pane", async () => {
    mountHost.mockResolvedValue(createHost());
    const header = document.createElement("header");
    document.body.append(header);

    const { container } = render(
      renderPane("https://example.com/brief.docx", { saveActionsContainer: header }),
    );
    await waitForEditorReady();

    const save = screen.getByRole("button", { name: /save edits/i });
    expect(header).toContainElement(save);
    expect(container).not.toContainElement(save);
    header.remove();
  });

  it("previews each paragraph of a story Word file separately", async () => {
    loadSnapshot.mockImplementation(async ({ kind, filename }) => {
      const snapshot = emptyOfficeSnapshot(kind, filename);
      if (snapshot.kind === "docx") {
        snapshot.data.body = { dataStream: "Product brief\rShips in May\r\n" };
      }
      return snapshot;
    });

    render(renderPane("/storybook/cat/docs/product-brief.target.docx"));

    expect(await screen.findByText("Product brief")).toBeVisible();
    expect(screen.getByText("Ships in May")).toBeVisible();
    expect(mountHost).not.toHaveBeenCalled();
  });
});
