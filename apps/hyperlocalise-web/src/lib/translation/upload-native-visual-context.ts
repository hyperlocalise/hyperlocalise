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
import type {
  ProjectFileContentEditorVisualContextFinalizeResponse,
  ProjectFileContentEditorVisualContextMatchBody,
} from "@/api/routes/project/project.schema";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import {
  VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES,
  type ContentEditorVisualContext,
} from "@/lib/translation/content-editor-visual-context";

const VISUAL_CONTEXT_UPLOAD_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
// The browser sets these from the body and URL; fetch rejects or ignores them.
const BROWSER_MANAGED_HEADERS = new Set(["content-length", "host"]);

export class VisualContextScreenshotTooLargeError extends Error {
  constructor() {
    super("Screenshot exceeds the 10 MB upload limit");
    this.name = "VisualContextScreenshotTooLargeError";
  }
}

export function isVisualContextScreenshotFile(file: File) {
  return VISUAL_CONTEXT_UPLOAD_TYPES.has(file.type);
}

export function isVisualContextScreenshotTooLarge(file: File) {
  return file.size > VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES;
}

/**
 * Uploads one screenshot: create the row, PUT the bytes to object storage, then finalize.
 * The string binding and the match run are optional; a failed upload removes the row.
 */
export async function uploadVisualContextScreenshotFile(input: {
  client: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  file: File;
  /** Binds the new screenshot to one string as it is created. */
  binding?: { sourcePath: string; externalStringId: string };
  /** Starts a match run once the upload is finalized. */
  match?: ProjectFileContentEditorVisualContextMatchBody;
  signal?: AbortSignal;
}): Promise<ProjectFileContentEditorVisualContextFinalizeResponse> {
  if (isVisualContextScreenshotTooLarge(input.file)) {
    throw new VisualContextScreenshotTooLargeError();
  }
  const created = await input.client.cat.createVisualContextScreenshot(
    input.organizationSlug,
    input.projectId,
    {
      filename: input.file.name,
      contentType: input.file.type || "application/octet-stream",
      byteSize: input.file.size,
      name: input.file.name.replace(/\.[^.]+$/, "") || input.file.name,
      ...input.binding,
    },
    { signal: input.signal },
  );
  try {
    const headers = new Headers();
    for (const [name, values] of Object.entries(created.upload.headers)) {
      if (!BROWSER_MANAGED_HEADERS.has(name.toLowerCase())) {
        headers.set(name, values.join(","));
      }
    }
    const uploaded = await fetch(created.upload.url, {
      method: created.upload.method,
      headers,
      body: input.file,
      signal: input.signal,
    });
    if (!uploaded.ok) {
      throw new Error("Failed to upload screenshot");
    }
    return await input.client.cat.finalizeVisualContextScreenshot(
      input.organizationSlug,
      input.projectId,
      created.screenshot.id,
      input.match ? { match: input.match } : {},
      { signal: input.signal },
    );
  } catch (error) {
    await input.client.cat
      .deleteVisualContextScreenshot(input.organizationSlug, input.projectId, created.screenshot.id)
      .catch(() => undefined);
    throw error;
  }
}

export async function uploadNativeVisualContextScreenshot(input: {
  client: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  externalStringId: string;
  file: File;
  match?: ProjectFileContentEditorVisualContextMatchBody;
}): Promise<ContentEditorVisualContext> {
  await uploadVisualContextScreenshotFile({
    client: input.client,
    organizationSlug: input.organizationSlug,
    projectId: input.projectId,
    file: input.file,
    binding: { sourcePath: input.sourcePath, externalStringId: input.externalStringId },
    match: input.match,
  });
  const { visualContext } = await input.client.cat.visualContext(
    input.organizationSlug,
    input.projectId,
    {
      sourcePath: input.sourcePath,
      externalStringId: input.externalStringId,
    },
  );
  return visualContext;
}
