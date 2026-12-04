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
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";

import { stagedProjectUploadPrefix } from "@/lib/projects/files/staged-upload-path";

import type { FileStorageAdapter } from "@/lib/file-storage/types";

/**
 * Files above the hosting platform's request body limit go straight from the
 * browser to blob storage. The upload and import routes then read them from
 * there by pathname instead of from the request body.
 */

const STAGED_UPLOAD_TOKEN_TTL_MS = 10 * 60 * 1000;
/** Staged files are deleted once read; this only cleans up abandoned uploads. */
const STAGED_UPLOAD_TTL_DAYS = 1;
const MAX_STAGED_FILENAME_LENGTH = 512;

export function isStagedProjectUploadPathname(projectId: string, pathname: string) {
  const prefix = stagedProjectUploadPrefix(projectId);
  if (!pathname.startsWith(prefix)) {
    return false;
  }
  const rest = pathname.slice(prefix.length);
  const segments = rest.split("/");
  return (
    segments.length === 2 &&
    segments.every(
      (segment) =>
        segment.length > 0 &&
        segment !== "." &&
        segment !== ".." &&
        segment.length <= MAX_STAGED_FILENAME_LENGTH,
    )
  );
}

export function isClientTokenRequest(body: unknown): body is HandleUploadBody {
  return (
    typeof body === "object" &&
    body !== null &&
    (body as { type?: unknown }).type === "blob.generate-client-token"
  );
}

/** Issues a client token that only allows writing one staged file for this project. */
export async function issueStagedProjectUploadToken(input: {
  request: Request;
  body: HandleUploadBody;
  projectId: string;
  maxBytes: number;
  token?: string;
}) {
  const result = await handleUpload({
    request: input.request,
    body: input.body,
    token: input.token,
    onBeforeGenerateToken: async (pathname) => {
      if (!isStagedProjectUploadPathname(input.projectId, pathname)) {
        throw new Error("Invalid upload pathname");
      }
      return {
        maximumSizeInBytes: input.maxBytes,
        addRandomSuffix: false,
        allowOverwrite: false,
        validUntil: Date.now() + STAGED_UPLOAD_TOKEN_TTL_MS,
        ttlDays: STAGED_UPLOAD_TTL_DAYS,
      };
    },
  });

  if (result.type !== "blob.generate-client-token") {
    throw new Error("Unexpected upload event");
  }
  return result.clientToken;
}

export type StagedProjectUploadReadResult =
  | { ok: true; content: ArrayBuffer; contentType: string | null }
  | { ok: false; error: "invalid_pathname" | "not_found" | "too_large" };

/** Reads a staged file the browser uploaded. Size is checked here, since blob storage does not enforce it. */
export async function readStagedProjectUpload(input: {
  adapter: FileStorageAdapter;
  projectId: string;
  pathname: string;
  maxBytes: number;
}): Promise<StagedProjectUploadReadResult> {
  if (!isStagedProjectUploadPathname(input.projectId, input.pathname)) {
    return { ok: false, error: "invalid_pathname" };
  }

  const object = await input.adapter
    .get({ keyOrUrl: input.pathname, access: "private" })
    .catch(() => null);
  if (!object) {
    return { ok: false, error: "not_found" };
  }

  const reader = object.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > input.maxBytes) {
      await reader.cancel().catch(() => undefined);
      return { ok: false, error: "too_large" };
    }
    chunks.push(value);
  }

  const content = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    content.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, content: content.buffer, contentType: object.contentType };
}

export async function deleteStagedProjectUpload(adapter: FileStorageAdapter, pathname: string) {
  await adapter.delete({ keyOrUrl: pathname }).catch(() => undefined);
}
