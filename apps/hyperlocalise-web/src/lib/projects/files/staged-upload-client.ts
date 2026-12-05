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
import { upload } from "@vercel/blob/client";

import { stagedProjectUploadPrefix } from "./staged-upload-path";

/**
 * Request bodies above this size are rejected by the hosting platform (4.5 MB on
 * Vercel) before they reach the API, so larger files go to blob storage first.
 */
export const DIRECT_UPLOAD_MAX_BYTES = 4 * 1024 * 1024;

export function stagedUploadTokenApiPath(organizationSlug: string, projectId: string) {
  return `/api/orgs/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/files/uploads`;
}

/** Keeps the original name readable while removing characters that break a blob pathname. */
export function stagedUploadFilename(filename: string) {
  const cleaned = filename.replace(/[/\\?#%]+/g, "_").trim();
  return cleaned.length > 0 ? cleaned.slice(-200) : "upload";
}

type UploadFn = typeof upload;

/**
 * Adds a file to an upload or import form. Small files go in the request body.
 * Larger files are uploaded to blob storage first and referenced by pathname.
 */
export async function setProjectUploadFile(
  formData: FormData,
  input: {
    organizationSlug: string;
    projectId: string;
    file: File;
    /** Shown instead of the storage client's own error text, which is not user copy. */
    fallbackMessage: string;
    signal?: AbortSignal;
  },
  uploadFn: UploadFn = upload,
) {
  if (input.file.size <= DIRECT_UPLOAD_MAX_BYTES) {
    formData.set("file", input.file);
    return;
  }

  const pathname = `${stagedProjectUploadPrefix(input.projectId)}${crypto.randomUUID()}/${stagedUploadFilename(input.file.name)}`;
  let blob: Awaited<ReturnType<UploadFn>>;
  try {
    blob = await uploadFn(pathname, input.file, {
      access: "private",
      handleUploadUrl: stagedUploadTokenApiPath(input.organizationSlug, input.projectId),
      contentType: input.file.type || undefined,
      multipart: true,
      abortSignal: input.signal,
    });
  } catch (error) {
    throw new Error(input.fallbackMessage, { cause: error });
  }

  formData.set("uploadPathname", blob.pathname);
  formData.set("filename", input.file.name);
  if (input.file.type) {
    formData.set("contentType", input.file.type);
  }
}
