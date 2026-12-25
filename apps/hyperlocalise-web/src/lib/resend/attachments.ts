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
type BufferJSON = {
  type: "Buffer";
  data: readonly number[];
};

export type AttachmentContent = Buffer | Uint8Array | ArrayBuffer | readonly number[] | BufferJSON;

export function toAttachmentBuffer(content: AttachmentContent): Buffer {
  if (Buffer.isBuffer(content)) {
    return Buffer.from(content);
  }

  if (content instanceof Uint8Array) {
    return Buffer.from(content);
  }

  if (content instanceof ArrayBuffer) {
    return Buffer.from(content);
  }

  if (Array.isArray(content)) {
    return Buffer.from(content);
  }

  if (
    typeof content === "object" &&
    content !== null &&
    "type" in content &&
    content.type === "Buffer" &&
    "data" in content &&
    Array.isArray(content.data)
  ) {
    return Buffer.from(content.data);
  }

  throw new TypeError("unsupported attachment content");
}

export function toBase64AttachmentContent(content: AttachmentContent): string {
  return toAttachmentBuffer(content).toString("base64");
}

const utf8AttachmentContentTypes: Record<string, string> = {
  ".arb": "application/json; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".sbv": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".toml": "application/toml; charset=utf-8",
  ".tsv": "text/tab-separated-values; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jsonc": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".mdx": "text/markdown; charset=utf-8",
  ".po": "text/x-gettext-translation; charset=utf-8",
  ".pot": "text/x-gettext-translation-template; charset=utf-8",
  ".srt": "application/x-subrip; charset=utf-8",
  ".strings": "text/plain; charset=utf-8",
  ".stringsdict": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".vtt": "text/vtt; charset=utf-8",
  ".xlf": "application/x-xliff+xml; charset=utf-8",
  ".xlif": "application/x-xliff+xml; charset=utf-8",
  ".xliff": "application/x-xliff+xml; charset=utf-8",
  ".sdlxliff": "application/x-xliff+xml; charset=utf-8",
  ".mqxliff": "application/x-xliff+xml; charset=utf-8",
  ".yaml": "text/yaml; charset=utf-8",
  ".yml": "text/yaml; charset=utf-8",
};

export function inferAttachmentContentType(filename: string): string {
  const dotIndex = filename.lastIndexOf(".");
  if (dotIndex === -1) {
    return "application/octet-stream";
  }

  const extension = filename.slice(dotIndex).toLowerCase();
  return utf8AttachmentContentTypes[extension] ?? "application/octet-stream";
}
