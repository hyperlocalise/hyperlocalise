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
import { readApiResponseError } from "@/lib/api-error";
import { putSignedUpload, type GoSvcUploadStart } from "@/lib/go-svc/go-svc-stored-file-api";

/**
 * Sends a visitor's images straight to object storage and returns the uploadIds their message
 * claims. The web server checks the visitor and gets the signed URLs.
 */
export async function uploadWebChatImages(
  input: { organizationSlug: string; automationId: string; files: File[] },
  fetchImpl: typeof fetch = (url, init) => globalThis.fetch(url, init),
): Promise<string[]> {
  if (input.files.length === 0) {
    return [];
  }
  const response = await fetchImpl(
    `/api/public/web-chat/${encodeURIComponent(input.organizationSlug)}/${encodeURIComponent(input.automationId)}/uploads`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        files: input.files.map((file) => ({
          filename: file.name,
          contentType: file.type,
          byteSize: file.size,
        })),
      }),
    },
  );
  if (!response.ok) {
    throw await readApiResponseError(response, "Couldn't upload the image");
  }
  const { uploads } = (await response.json()) as { uploads: GoSvcUploadStart[] };
  if (uploads.length !== input.files.length) {
    throw new Error("Couldn't upload the image");
  }
  await Promise.all(
    uploads.map((started, index) =>
      putSignedUpload(started.upload, input.files[index]!, { fetchImpl }),
    ),
  );
  return uploads.map((started) => started.uploadId);
}
