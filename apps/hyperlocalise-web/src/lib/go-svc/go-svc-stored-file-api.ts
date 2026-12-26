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
import { goSvcResponseError, orgPath, type GoSvcRequest } from "./go-svc-request";

/** Names one stored file to go-svc, which finds its store from the row. */
export type GoSvcStoredFileRef = {
  organizationId: string;
  storedFileId: string;
};

/** Names a stored file's object, which outlives its row while the caller cleans up. */
export type GoSvcStoredFileObjectRef = {
  organizationId: string;
  storageProvider: string;
  storageKey: string;
};

/** A link to a stored file. `expiresAt` is null for an older Vercel Blob file. */
export type GoSvcStoredFileDownload = {
  url: string;
  expiresAt: string | null;
};

/** A stored file as go-svc reports it after writing it. */
export type GoSvcStoredFile = {
  id: string;
  organizationId: string;
  projectId: string | null;
  storageProvider: string;
  storageKey: string;
  filename: string;
  contentType: string;
  byteSize: number;
  sha256: string;
};

/**
 * Where a new file is written. Only new files choose: reads and deletes follow the provider in
 * the file's row. go-svc uses its configured default when a request names none.
 */
export type GoSvcNewFileStorageProvider = "s3" | "vercel_blob";

/** The provider the web app asks for when it stores a new file. */
export const NEW_FILE_STORAGE_PROVIDER: GoSvcNewFileStorageProvider = "s3";

export type GoSvcStoredFileCreateInput = {
  storageProvider?: GoSvcNewFileStorageProvider;
  id?: string;
  organizationId: string;
  projectId?: string | null;
  createdByUserId?: string | null;
  sourceInteractionId?: string | null;
  sourceJobId?: string | null;
  role: string;
  sourceKind: string;
  filename: string;
  contentType: string;
  metadata?: Record<string, unknown>;
  content: Uint8Array;
};

export type GoSvcUploadPurpose =
  | "project_source"
  | "translation_import"
  | "bilingual_import"
  | "job_reference"
  | "conversation_attachment"
  | "editor_image"
  | "automation_file";

export type GoSvcUploadClaimInput = {
  uploadId: string;
  organizationId: string;
  purpose: GoSvcUploadPurpose | "web_chat_image";
  projectId?: string | null;
  role: string;
  sourceKind: string;
  sourceInteractionId?: string | null;
  sourceJobId?: string | null;
  metadata?: Record<string, unknown>;
} & (
  | { userId: string; visitor?: never }
  // A web chat visitor, named as in `startVisitorUpload`.
  | { visitor: string; userId?: never }
);

export type GoSvcUploadStart = {
  uploadId: string;
  upload: {
    url: string;
    method: string;
    headers: Record<string, string[]> | null;
    expiresAt: string;
  };
};

/**
 * Stored file bytes live in go-svc's stores (S3 or Vercel Blob). The service-token methods are
 * for web server code and workflows; the others act as the signed-in person.
 */
export class GoSvcStoredFileApi {
  constructor(private readonly request: GoSvcRequest) {}

  /** Streams a stored file's bytes, or null when the file or its object is gone. */
  async read(
    ref: GoSvcStoredFileRef,
    options: { signal?: AbortSignal } = {},
  ): Promise<{
    body: ReadableStream<Uint8Array>;
    contentType: string | null;
    etag: string | null;
  } | null> {
    const response = await this.request.response("/internal/stored-files/read", {
      method: "POST",
      body: ref,
      signal: options.signal,
    });
    if (response.status === 404) {
      await response.body?.cancel();
      return null;
    }
    if (!response.ok || !response.body) {
      throw await goSvcResponseError(response);
    }
    return {
      body: response.body,
      contentType: response.headers.get("content-type"),
      etag: response.headers.get("etag"),
    };
  }

  /** Removes a stored file's bytes. The caller owns the row and may have removed it already. */
  async delete(ref: GoSvcStoredFileObjectRef): Promise<void> {
    const response = await this.request.response("/internal/stored-files/delete", {
      method: "POST",
      body: ref,
    });
    if (response.status === 404 || response.ok) {
      await response.body?.cancel();
      return;
    }
    throw await goSvcResponseError(response);
  }

  /** A link to a stored file, or null when the file is gone. */
  async downloadUrl(
    ref: GoSvcStoredFileRef & { expiresInSeconds?: number },
  ): Promise<GoSvcStoredFileDownload | null> {
    const response = await this.request.response("/internal/stored-files/download-url", {
      method: "POST",
      body: ref,
    });
    if (response.status === 404) {
      await response.body?.cancel();
      return null;
    }
    if (!response.ok) {
      throw await goSvcResponseError(response);
    }
    return (await response.json()) as GoSvcStoredFileDownload;
  }

  /** Stores a file the server made and records it. */
  async create(input: GoSvcStoredFileCreateInput): Promise<GoSvcStoredFile> {
    const { content, ...metadata } = input;
    const form = new FormData();
    // go-svc reads the metadata part first, so the file can stream with its size known.
    form.set("metadata", JSON.stringify({ ...metadata, byteSize: content.byteLength }));
    form.set(
      "file",
      new Blob([new Uint8Array(content)], {
        type: input.contentType || "application/octet-stream",
      }),
      input.filename,
    );
    const body = await this.request.json<{ file: GoSvcStoredFile }>("/internal/stored-files", {
      method: "POST",
      body: form,
    });
    return body.file;
  }

  /** Asks for a signed upload for a web chat visitor the caller has checked. */
  startVisitorUpload(input: {
    organizationId: string;
    visitor: string;
    purpose: "web_chat_image";
    storageProvider?: GoSvcNewFileStorageProvider;
    filename: string;
    contentType: string;
    byteSize: number;
  }): Promise<GoSvcUploadStart> {
    return this.request.json<GoSvcUploadStart>("/internal/uploads", {
      method: "POST",
      body: input,
    });
  }

  /** Records a file uploaded with `startUpload` or `startVisitorUpload`. */
  async claimUpload(input: GoSvcUploadClaimInput): Promise<GoSvcStoredFile> {
    const body = await this.request.json<{ file: GoSvcStoredFile }>("/internal/uploads/claim", {
      method: "POST",
      body: input,
    });
    return body.file;
  }

  /** Asks for a signed upload, as the signed-in person. */
  startUpload(
    organizationSlug: string,
    input: {
      purpose: GoSvcUploadPurpose;
      storageProvider?: GoSvcNewFileStorageProvider;
      filename: string;
      contentType: string;
      byteSize: number;
      projectId?: string | null;
    },
  ): Promise<GoSvcUploadStart> {
    return this.request.json<GoSvcUploadStart>(orgPath(organizationSlug, "uploads"), {
      method: "POST",
      body: input,
    });
  }

  /** A short-lived link to a stored file the signed-in person may see. */
  memberDownloadUrl(
    organizationSlug: string,
    fileId: string,
    options: { expiresInSeconds?: number } = {},
  ): Promise<GoSvcStoredFileDownload> {
    return this.request.json<GoSvcStoredFileDownload>(
      orgPath(organizationSlug, "files", fileId, "download-url"),
      { query: { expiresInSeconds: options.expiresInSeconds } },
    );
  }
}

/**
 * Uploads a file through go-svc: asks for a signed PUT, sends the bytes straight to object
 * storage, and returns the uploadId the feature using the file claims.
 */
export async function uploadFileThroughGoSvc(
  api: Pick<GoSvcStoredFileApi, "startUpload">,
  organizationSlug: string,
  input: {
    purpose: GoSvcUploadPurpose;
    file: File;
    projectId?: string | null;
    signal?: AbortSignal;
  },
  fetchImpl: typeof fetch = (url, init) => globalThis.fetch(url, init),
): Promise<string> {
  const contentType = input.file.type || "application/octet-stream";
  const started = await api.startUpload(organizationSlug, {
    purpose: input.purpose,
    storageProvider: NEW_FILE_STORAGE_PROVIDER,
    filename: input.file.name,
    contentType,
    byteSize: input.file.size,
    projectId: input.projectId ?? null,
  });
  await putSignedUpload(started.upload, input.file, { signal: input.signal, fetchImpl });
  return started.uploadId;
}

/** Sends a file's bytes to the signed URL go-svc returned for it. */
export async function putSignedUpload(
  upload: GoSvcUploadStart["upload"],
  file: File,
  options: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<void> {
  const fetchImpl = options.fetchImpl ?? ((url, init) => globalThis.fetch(url, init));
  const headers = new Headers();
  for (const [name, values] of Object.entries(upload.headers ?? {})) {
    // The browser sets Host and Content-Length itself.
    if (/^(host|content-length)$/i.test(name)) continue;
    for (const value of values) headers.append(name, value);
  }
  if (!headers.has("content-type")) {
    headers.set("content-type", file.type || "application/octet-stream");
  }
  const response = await fetchImpl(upload.url, {
    method: upload.method || "PUT",
    headers,
    body: file,
    signal: options.signal,
  });
  if (!response.ok) {
    throw new Error(`Upload failed with status ${response.status}`);
  }
}
