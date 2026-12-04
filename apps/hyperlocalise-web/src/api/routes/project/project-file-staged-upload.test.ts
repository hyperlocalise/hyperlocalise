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
import { describe, expect, it } from "vite-plus/test";

import { createMemoryFileStorageAdapter } from "@/lib/file-storage/memory";

import {
  isClientTokenRequest,
  isStagedProjectUploadPathname,
  readStagedProjectUpload,
} from "./project-file-staged-upload";

const projectId = "project_abc";
const stagedPath = `staged-uploads/projects/${projectId}/0b9f/Localizable.xcstrings`;

describe("isStagedProjectUploadPathname", () => {
  it("accepts one id folder and a filename under the project prefix", () => {
    expect(isStagedProjectUploadPathname(projectId, stagedPath)).toBe(true);
  });

  it("accepts a provider project id the browser held percent-encoded", () => {
    expect(
      isStagedProjectUploadPathname(
        "ext:crowdin:42",
        "staged-uploads/projects/ext_crowdin_42/0b9f/file.json",
      ),
    ).toBe(true);
  });

  it.each([
    `staged-uploads/projects/project_other/0b9f/file.json`,
    `staged-uploads/projects/${projectId}/file.json`,
    `staged-uploads/projects/${projectId}/0b9f/nested/file.json`,
    `staged-uploads/projects/${projectId}/../project_other/file.json`,
    `staged-uploads/projects/${projectId}/0b9f/`,
    `stored/${projectId}/0b9f/file.json`,
  ])("rejects %s", (pathname) => {
    expect(isStagedProjectUploadPathname(projectId, pathname)).toBe(false);
  });
});

describe("isClientTokenRequest", () => {
  it("only accepts token requests", () => {
    expect(isClientTokenRequest({ type: "blob.generate-client-token", payload: {} })).toBe(true);
    expect(isClientTokenRequest({ type: "blob.upload-completed" })).toBe(false);
    expect(isClientTokenRequest(null)).toBe(false);
  });
});

describe("readStagedProjectUpload", () => {
  it("reads the staged bytes", async () => {
    const adapter = createMemoryFileStorageAdapter();
    await adapter.put({
      key: stagedPath,
      body: Buffer.from("{}"),
      contentType: "application/json",
    });

    const result = await readStagedProjectUpload({
      adapter,
      projectId,
      pathname: stagedPath,
      maxBytes: 10,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(new TextDecoder().decode(result.content)).toBe("{}");
      expect(result.contentType).toBe("application/json");
    }
  });

  it("rejects files over the limit", async () => {
    const adapter = createMemoryFileStorageAdapter();
    await adapter.put({ key: stagedPath, body: Buffer.alloc(11), contentType: "text/plain" });

    const result = await readStagedProjectUpload({
      adapter,
      projectId,
      pathname: stagedPath,
      maxBytes: 10,
    });

    expect(result).toEqual({ ok: false, error: "too_large" });
  });

  it("rejects another project's pathname without reading it", async () => {
    const adapter = createMemoryFileStorageAdapter();
    await adapter.put({ key: stagedPath, body: Buffer.from("{}"), contentType: "text/plain" });

    const result = await readStagedProjectUpload({
      adapter,
      projectId: "project_other",
      pathname: stagedPath,
      maxBytes: 10,
    });

    expect(result).toEqual({ ok: false, error: "invalid_pathname" });
  });

  it("reports missing staged files", async () => {
    const result = await readStagedProjectUpload({
      adapter: createMemoryFileStorageAdapter(),
      projectId,
      pathname: stagedPath,
      maxBytes: 10,
    });

    expect(result).toEqual({ ok: false, error: "not_found" });
  });
});
