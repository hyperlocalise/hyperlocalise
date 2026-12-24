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
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  listReferenceFiles: vi.fn(),
  addReferenceFile: vi.fn(),
  removeReferenceFile: vi.fn(),
  uploadProjectFile: vi.fn(),
  toastError: vi.fn(),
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
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));

import { JobReferenceFiles } from "./job-reference-files";

const brief = {
  id: "file_1",
  filename: "brief.pdf",
  contentType: "application/pdf",
  byteSize: 2048,
  addedAt: "2026-12-24T00:00:00Z",
  addedBy: "Mia Manager",
  canRemove: true,
};

function renderFiles(canAdd: boolean) {
  return render(
    <IntlProvider locale="en" onError={() => undefined}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <JobReferenceFiles organizationSlug="acme" projectId="p1" jobId="job_1" canAdd={canAdd} />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

const pick = (container: HTMLElement, files: File[]) =>
  userEvent
    .setup({ pointerEventsCheck: 0 })
    .upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, files);

describe("JobReferenceFiles", () => {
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

  it("shows nothing when there are no files and the person can't add any", async () => {
    mocks.listReferenceFiles.mockResolvedValue({ files: [] });
    const { container } = renderFiles(false);

    await waitFor(() => expect(mocks.listReferenceFiles).toHaveBeenCalled());
    await waitFor(() => expect(container.textContent).toBe(""));
  });

  it("adds the picked files in order, and says which one failed", async () => {
    mocks.listReferenceFiles.mockResolvedValue({ files: [] });
    mocks.uploadProjectFile
      .mockResolvedValueOnce("up_1")
      .mockImplementationOnce(async (_client, input: { fallbackMessage: string }) => {
        throw new Error(input.fallbackMessage);
      });
    mocks.addReferenceFile.mockResolvedValue({});
    const { container } = renderFiles(true);

    await screen.findByRole("button", { name: "Add reference files" });
    await pick(container, [new File(["a"], "a.txt"), new File(["b"], "b.txt")]);

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("Couldn't upload b.txt. Try again."),
    );
    expect(mocks.addReferenceFile.mock.calls).toEqual([
      ["acme", "p1", { uploadId: "up_1", jobIds: ["job_1"] }],
    ]);
    // Read again, because the first file was added.
    expect(mocks.listReferenceFiles).toHaveBeenCalledTimes(2);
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
});
