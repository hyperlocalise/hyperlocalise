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
import { describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import { uploadProjectFile } from "./project-upload-client";

const file = new File(["{}"], "en.json", { type: "application/json" });
const input = {
  organizationSlug: "acme",
  projectId: "project_1",
  purpose: "project_source" as const,
  file,
  fallbackMessage: "Failed to upload en.json",
};

function clientWith(startUpload: ReturnType<typeof vi.fn>) {
  return { storedFile: { startUpload } } as unknown as Parameters<typeof uploadProjectFile>[0];
}

const started = {
  uploadId: "upload-1",
  upload: { url: "https://s3.example/put", method: "PUT", headers: null, expiresAt: "" },
};

describe("uploadProjectFile", () => {
  it("uploads the file to S3 and returns the uploadId", async () => {
    const startUpload = vi.fn().mockResolvedValue(started);
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));

    await expect(uploadProjectFile(clientWith(startUpload), input, fetchMock)).resolves.toBe(
      "upload-1",
    );
    expect(startUpload).toHaveBeenCalledWith("acme", {
      purpose: "project_source",
      storageProvider: "s3",
      filename: "en.json",
      contentType: "application/json",
      byteSize: 2,
      projectId: "project_1",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://s3.example/put",
      expect.objectContaining({ method: "PUT", body: file }),
    );
  });

  it("shows the fallback message when storage fails", async () => {
    const startUpload = vi.fn().mockResolvedValue(started);
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 403 }));

    await expect(
      uploadProjectFile(clientWith(startUpload), input, fetchMock),
    ).rejects.toMatchObject({
      message: "Failed to upload en.json",
      cause: new Error("Upload failed with status 403"),
    });
  });

  it("keeps the reason go-svc gives for refusing a file", async () => {
    const refusal = new GoSvcClientError({
      code: "file_upload_too_large",
      message: "File upload is too large",
      status: 413,
    });
    const fetchMock = vi.fn();

    await expect(
      uploadProjectFile(clientWith(vi.fn().mockRejectedValue(refusal)), input, fetchMock),
    ).rejects.toBe(refusal);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
