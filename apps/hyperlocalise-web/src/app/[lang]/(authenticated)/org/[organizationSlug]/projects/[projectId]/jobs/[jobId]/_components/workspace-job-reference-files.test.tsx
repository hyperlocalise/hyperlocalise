// @vitest-environment happy-dom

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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  listReferenceFiles: vi.fn(),
  addReferenceFile: vi.fn(),
  removeReferenceFile: vi.fn(),
  uploadProjectFile: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    job: {
      listReferenceFiles: mocks.listReferenceFiles,
      addReferenceFile: mocks.addReferenceFile,
      removeReferenceFile: mocks.removeReferenceFile,
    },
  };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});
vi.mock("@/lib/projects/files/project-upload-client", () => ({
  uploadProjectFile: mocks.uploadProjectFile,
}));

import { WorkspaceJobReferenceFiles } from "./workspace-job-reference-files";

const brief = {
  id: "file_1",
  filename: "brief.pdf",
  contentType: "application/pdf",
  byteSize: 2048,
  addedAt: "2026-12-24T00:00:00Z",
  addedBy: { userId: "u1", name: "Mia Manager", avatarUrl: null },
  canRemove: true,
};

function renderFiles(canAdd: boolean) {
  return render(
    <IntlProvider locale="en" onError={() => undefined}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <WorkspaceJobReferenceFiles
          organizationSlug="acme"
          projectId="p1"
          jobId="job_1"
          canAdd={canAdd}
        />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

const pick = (container: HTMLElement, files: File[]) =>
  userEvent
    .setup({ pointerEventsCheck: 0 })
    .upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, files);

describe("WorkspaceJobReferenceFiles", () => {
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it("lets a person who can't change the job download files, and nothing else", async () => {
    mocks.listReferenceFiles.mockResolvedValue({ files: [{ ...brief, canRemove: false }] });
    renderFiles(false);

    expect(await screen.findByText("brief.pdf")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Download brief.pdf" })).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("tells people who do the job that managers see who opened a file, and not who did", async () => {
    mocks.listReferenceFiles.mockResolvedValue({ files: [{ ...brief, opens: null }] });
    renderFiles(false);

    expect(await screen.findByText(/Managers see who opened a file\./)).toBeTruthy();
    expect(screen.queryByText(/Opened by|Nobody has opened/)).toBeNull();
  });

  it("tells a manager who opened a file and who on the job hasn't", async () => {
    const person = { avatarUrl: null, onJob: true, openedAt: null };
    const opens = [
      { ...person, userId: "u2", name: "Rui Reviewer" },
      { ...person, userId: "u3", name: "Tess Translator", openedAt: "2026-12-25T00:00:00Z" },
    ];
    mocks.listReferenceFiles.mockResolvedValue({ files: [{ ...brief, opens }] });
    renderFiles(true);

    await userEvent.click(await screen.findByRole("button", { name: "Opened by 1 of 2" }));
    expect(await screen.findByRole("group", { name: "Not opened yet" })).toHaveTextContent(
      "Rui Reviewer",
    );
    expect(screen.getByRole("group", { name: "Opened" })).toHaveTextContent("Tess Translator");
    expect(screen.queryByText(/Managers see who opened/)).toBeNull();
  });

  it("shows nothing when there are no files and the person can't add any", async () => {
    mocks.listReferenceFiles.mockResolvedValue({ files: [] });
    const { container } = renderFiles(false);

    await waitFor(() => expect(mocks.listReferenceFiles).toHaveBeenCalled());
    await waitFor(() => expect(container.textContent).toBe(""));
  });

  it("adds the rest when one file fails, and tries only that one again", async () => {
    mocks.listReferenceFiles.mockResolvedValue({ files: [] });
    mocks.uploadProjectFile
      .mockRejectedValueOnce(new Error("Couldn't upload a.txt. Try again."))
      .mockResolvedValueOnce("up_b")
      .mockResolvedValueOnce("up_a");
    mocks.addReferenceFile.mockResolvedValue({});
    const { container } = renderFiles(true);

    await screen.findByRole("button", { name: "Add reference files" });
    await pick(container, [new File(["a"], "a.txt"), new File(["b"], "b.txt")]);

    const problem = await screen.findByRole("alert");
    expect(problem).toHaveTextContent("1 of 2 reference files added");
    await userEvent.click(within(problem).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(mocks.addReferenceFile).toHaveBeenCalledTimes(2));
    expect(mocks.addReferenceFile.mock.calls.map(([, , body]) => body)).toEqual([
      { uploadId: "up_b", jobIds: ["job_1"] },
      { uploadId: "up_a", jobIds: ["job_1"] },
    ]);
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("offers to load the files again when they don't load", async () => {
    mocks.listReferenceFiles.mockRejectedValueOnce(new Error("x"));
    mocks.listReferenceFiles.mockResolvedValue({ files: [brief] });
    renderFiles(false);

    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("brief.pdf")).toBeTruthy();
  });

  it("removes a file only after the person confirms", async () => {
    mocks.listReferenceFiles.mockResolvedValue({ files: [brief] });
    mocks.removeReferenceFile.mockResolvedValue(undefined);
    renderFiles(true);

    await userEvent.click(await screen.findByRole("button", { name: /Remove brief\.pdf/ }));
    expect(mocks.removeReferenceFile).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole("button", { name: "Remove file" }));
    await waitFor(() =>
      expect(mocks.removeReferenceFile).toHaveBeenCalledWith("acme", "job_1", "file_1"),
    );
  });

  it("keeps the question open when the file can't be removed", async () => {
    mocks.listReferenceFiles.mockResolvedValue({ files: [brief] });
    mocks.removeReferenceFile.mockRejectedValue(new Error("The server is busy."));
    renderFiles(true);

    await userEvent.click(await screen.findByRole("button", { name: /Remove brief\.pdf/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Remove file" }));
    const dialog = screen.getByRole("alertdialog");
    await waitFor(() =>
      expect(within(dialog).getByRole("alert")).toHaveTextContent("The server is busy."),
    );
  });
});
