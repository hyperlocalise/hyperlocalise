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

import { DEFAULT_GO_SVC_BASE_URL, GoSvcClientError, GoSvcRequest } from "./go-svc-request";
import { GoSvcStoredFileApi, uploadFileThroughGoSvc } from "./go-svc-stored-file-api";

function storedFileApi(
  fetchMock: ReturnType<typeof vi.fn>,
  auth: "service" | "session" = "service",
) {
  return new GoSvcStoredFileApi(
    new GoSvcRequest({
      ...(auth === "service"
        ? { getServiceToken: () => "svc-token" }
        : { getAccessToken: () => "session-token" }),
      fetch: fetchMock as unknown as typeof fetch,
    }),
  );
}

const ref = { organizationId: "org_1", storedFileId: "file_1" };

describe("GoSvcStoredFileApi", () => {
  it("streams a stored file's bytes with the service token", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("hello", {
        status: 200,
        headers: { "content-type": "text/plain", etag: '"e1"' },
      }),
    );
    const object = await storedFileApi(fetchMock).read(ref);

    expect(object?.contentType).toBe("text/plain");
    expect(object?.etag).toBe('"e1"');
    await expect(new Response(object?.body).text()).resolves.toBe("hello");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${DEFAULT_GO_SVC_BASE_URL}/internal/stored-files/read`);
    expect(new Headers(init.headers).get("X-Go-Svc-Research-Token")).toBe("svc-token");
    expect(JSON.parse(init.body as string)).toEqual(ref);
  });

  it("reads a missing file as null and reports other failures", async () => {
    const missing = vi
      .fn()
      .mockResolvedValue(Response.json({ error: "stored_file_not_found" }, { status: 404 }));
    await expect(storedFileApi(missing).read(ref)).resolves.toBeNull();

    const unavailable = vi
      .fn()
      .mockResolvedValue(Response.json({ error: "object_storage_unavailable" }, { status: 503 }));
    await expect(storedFileApi(unavailable).read(ref)).rejects.toMatchObject({
      code: "object_storage_unavailable",
      status: 503,
    } satisfies Partial<GoSvcClientError>);
  });

  it("deletes by object so it works after the row is gone", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    await storedFileApi(fetchMock).delete({
      organizationId: "org_1",
      storageProvider: "primary",
      storageKey: "organizations/org_1/workspace/files/file_1/a.json",
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${DEFAULT_GO_SVC_BASE_URL}/internal/stored-files/delete`);
    expect(JSON.parse(init.body as string)).toEqual({
      organizationId: "org_1",
      storageProvider: "primary",
      storageKey: "organizations/org_1/workspace/files/file_1/a.json",
    });
  });

  it("sends the metadata part before the file part on create", async () => {
    const file = {
      id: "file_1",
      organizationId: "org_1",
      projectId: null,
      storageProvider: "primary",
      storageKey: "organizations/org_1/workspace/files/file_1/a.json",
      filename: "a.json",
      contentType: "application/json",
      byteSize: 7,
      sha256: "x",
    };
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ file }, { status: 201 }));
    const created = await storedFileApi(fetchMock).create({
      organizationId: "org_1",
      role: "reference",
      sourceKind: "upload",
      filename: "a.json",
      contentType: "application/json",
      content: new TextEncoder().encode('{"a":1}'),
    });

    expect(created).toEqual(file);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const form = init.body as FormData;
    expect([...form.keys()]).toEqual(["metadata", "file"]);
    expect(JSON.parse(form.get("metadata") as string)).toMatchObject({
      organizationId: "org_1",
      byteSize: 7,
    });
    await expect((form.get("file") as Blob).text()).resolves.toBe('{"a":1}');
  });

  it("asks for a member's download link with the session token", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ url: "https://s3.example/a", expiresAt: "2026-01-01" }));
    await storedFileApi(fetchMock, "session").memberDownloadUrl("acme", "file_1", {
      expiresInSeconds: 60,
    });
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/files/file_1/download-url?expiresInSeconds=60`,
    );
  });
});

describe("uploadFileThroughGoSvc", () => {
  it("puts the file to the signed URL and returns the uploadId", async () => {
    const startUpload = vi.fn().mockResolvedValue({
      uploadId: "upload-token",
      upload: {
        url: "https://s3.example/put",
        method: "PUT",
        headers: { "If-None-Match": ["*"], Host: ["s3.example"] },
        expiresAt: "2026-01-01T00:00:00Z",
      },
    });
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    const file = new File(["hello"], "en.json", { type: "application/json" });

    const uploadId = await uploadFileThroughGoSvc(
      { startUpload },
      "acme",
      { purpose: "project_source", file, projectId: "proj_1" },
      fetchMock as unknown as typeof fetch,
    );

    expect(uploadId).toBe("upload-token");
    expect(startUpload).toHaveBeenCalledWith("acme", {
      purpose: "project_source",
      filename: "en.json",
      contentType: "application/json",
      byteSize: 5,
      projectId: "proj_1",
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://s3.example/put");
    const headers = new Headers(init.headers);
    expect(headers.get("if-none-match")).toBe("*");
    expect(headers.has("host")).toBe(false);
    expect(headers.get("content-type")).toBe("application/json");
  });

  it("fails when storage refuses the upload", async () => {
    const startUpload = vi.fn().mockResolvedValue({
      uploadId: "u",
      upload: { url: "https://s3.example/put", method: "PUT", headers: null, expiresAt: "" },
    });
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 403 }));
    await expect(
      uploadFileThroughGoSvc(
        { startUpload },
        "acme",
        { purpose: "editor_image", file: new File(["x"], "a.png") },
        fetchMock as unknown as typeof fetch,
      ),
    ).rejects.toThrow("Upload failed with status 403");
  });
});
