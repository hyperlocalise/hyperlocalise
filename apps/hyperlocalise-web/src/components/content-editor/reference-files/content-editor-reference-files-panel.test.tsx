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
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorReferenceFilesPanel } from "./content-editor-reference-files-panel";
import { OpenReferenceFileStore } from "./open-reference-file-store";

const { job } = vi.hoisted(() => ({
  job: { listReferenceFiles: vi.fn(), referenceFileDownloadUrl: vi.fn() },
}));
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { job }, loading: false }),
}));

const tone = { id: "file_1", filename: "tone.txt", byteSize: 20 };
const terms = { id: "file_2", filename: "terms.txt", byteSize: 20 };

function openPanel(store = new OpenReferenceFileStore()) {
  const onStartReading = vi.fn();
  const onEndReading = vi.fn();
  const view = renderWithContentEditorProviders(
    <ContentEditorReferenceFilesPanel
      organizationSlug="acme"
      jobId="job_1"
      store={store}
      onStartReading={onStartReading}
      onEndReading={onEndReading}
    />,
  );
  return { ...view, store, onStartReading, onEndReading };
}

beforeEach(() => {
  job.referenceFileDownloadUrl.mockImplementation(
    async (_organizationSlug: string, _jobId: string, fileId: string) => ({
      url: `https://files.test/${fileId}`,
    }),
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => new Response(`Text of ${url.split("/").pop()}`)),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("ContentEditorReferenceFilesPanel", () => {
  it("opens the job's only file at once, with no list to go back to", async () => {
    job.listReferenceFiles.mockResolvedValue({ files: [tone] });
    const { onStartReading } = openPanel();

    expect(await screen.findByText("Text of file_1")).toBeInTheDocument();
    expect(job.referenceFileDownloadUrl).toHaveBeenCalledTimes(1);
    expect(onStartReading).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "All reference files" })).toBeNull();
  });

  it("opens one of several files and goes back to the list", async () => {
    const user = userEvent.setup();
    job.listReferenceFiles.mockResolvedValue({ files: [tone, terms] });
    const { onStartReading, onEndReading } = openPanel();

    await user.click(await screen.findByRole("button", { name: /^terms\.txt/ }));
    expect(await screen.findByText("Text of file_2")).toBeInTheDocument();
    expect(onStartReading).toHaveBeenCalledTimes(1);
    expect(onEndReading).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "All reference files" }));
    expect(onEndReading).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /^tone\.txt/ })).toBeInTheDocument();
  });

  it("still has the file open when its panel comes back", async () => {
    job.listReferenceFiles.mockResolvedValue({ files: [tone] });
    const { store, unmount } = openPanel();
    await screen.findByText("Text of file_1");
    unmount();

    openPanel(store);
    expect(await screen.findByText("Text of file_1")).toBeInTheDocument();
    expect(job.referenceFileDownloadUrl).toHaveBeenCalledTimes(1);
  });

  it("tries again after a file did not load", async () => {
    const user = userEvent.setup();
    job.listReferenceFiles.mockResolvedValue({ files: [tone] });
    vi.mocked(fetch).mockResolvedValueOnce(new Response("", { status: 403 }));
    openPanel();

    await user.click(await screen.findByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Text of file_1")).toBeInTheDocument();
    await waitFor(() => expect(job.referenceFileDownloadUrl).toHaveBeenCalledTimes(2));
  });
});
