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

import {
  DIRECT_UPLOAD_MAX_BYTES,
  setProjectUploadFile,
  stagedUploadFilename,
} from "./staged-upload-client";
import { stagedProjectUploadPrefix } from "./staged-upload-path";

describe("setProjectUploadFile", () => {
  it("puts small files in the form body", async () => {
    const uploadFn = vi.fn();
    const formData = new FormData();
    const file = new File(["{}"], "en.json", { type: "application/json" });

    await setProjectUploadFile(
      formData,
      { organizationSlug: "acme", projectId: "project_1", file, fallbackMessage: "Upload failed" },
      uploadFn,
    );

    expect(uploadFn).not.toHaveBeenCalled();
    expect(formData.get("file")).toBeInstanceOf(File);
    expect(formData.get("uploadPathname")).toBeNull();
  });

  it("stages large files in blob storage and sends the pathname", async () => {
    const uploadFn = vi.fn(async (pathname: string) => ({ pathname }) as never);
    const formData = new FormData();
    const file = new File([new Uint8Array(DIRECT_UPLOAD_MAX_BYTES + 1)], "Localizable.xcstrings");

    await setProjectUploadFile(
      formData,
      {
        organizationSlug: "acme co",
        projectId: "project_1",
        file,
        fallbackMessage: "Upload failed",
      },
      uploadFn,
    );

    expect(uploadFn).toHaveBeenCalledTimes(1);
    const [pathname, body, options] = uploadFn.mock.calls[0] as unknown as [
      string,
      File,
      { access: string; handleUploadUrl: string; multipart: boolean },
    ];
    expect(pathname).toMatch(
      /^staged-uploads\/projects\/project_1\/[0-9a-f-]{36}\/Localizable\.xcstrings$/,
    );
    expect(body).toBe(file);
    expect(options).toMatchObject({
      access: "private",
      handleUploadUrl: "/api/orgs/acme%20co/projects/project_1/files/uploads",
      multipart: true,
    });
    expect(formData.get("file")).toBeNull();
    expect(formData.get("uploadPathname")).toBe(pathname);
    expect(formData.get("filename")).toBe("Localizable.xcstrings");
  });
});

describe("setProjectUploadFile errors", () => {
  it("replaces the storage client's error text with the fallback message", async () => {
    const uploadFn = vi.fn(async () => {
      throw new Error("Vercel Blob: Access denied");
    });
    const file = new File([new Uint8Array(DIRECT_UPLOAD_MAX_BYTES + 1)], "fr.json");

    await expect(
      setProjectUploadFile(
        new FormData(),
        {
          organizationSlug: "acme",
          projectId: "project_1",
          file,
          fallbackMessage: "Upload failed",
        },
        uploadFn,
      ),
    ).rejects.toThrow(/^Upload failed$/);
  });
});

describe("stagedProjectUploadPrefix", () => {
  it("matches for encoded and decoded provider project ids", () => {
    expect(stagedProjectUploadPrefix("ext%3Acrowdin%3Aa%2Fb")).toBe(
      stagedProjectUploadPrefix("ext:crowdin:a/b"),
    );
    expect(stagedProjectUploadPrefix("ext:crowdin:a/b")).toBe(
      "staged-uploads/projects/ext_crowdin_a_b/",
    );
  });
});

describe("stagedUploadFilename", () => {
  it("replaces characters that break a pathname", () => {
    expect(stagedUploadFilename("a/b\\c?d#e%f.json")).toBe("a_b_c_d_e_f.json");
    expect(stagedUploadFilename("  ")).toBe("upload");
  });
});
