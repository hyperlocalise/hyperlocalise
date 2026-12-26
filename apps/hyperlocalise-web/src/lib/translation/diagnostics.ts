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
import {
  type AttachmentContent,
  inferAttachmentContentType,
  toAttachmentBuffer,
} from "@/lib/resend/attachments";

export type TranslatedFileDiagnostics = {
  byteLength: number;
  sha256: string;
  firstBytesHex: string;
  contentType: string;
  isUtf8: boolean;
  jsonParseOk: boolean | null;
};

async function sha256Hex(content: Buffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest(
    "SHA-256",
    content.buffer.slice(
      content.byteOffset,
      content.byteOffset + content.byteLength,
    ) as ArrayBuffer,
  );
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

function checkIsUtf8(buffer: Buffer): boolean {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    return true;
  } catch {
    return false;
  }
}

export async function getTranslatedFileDiagnostics(
  content: AttachmentContent,
  filename: string,
): Promise<TranslatedFileDiagnostics> {
  const fileContent = toAttachmentBuffer(content);
  const dotIndex = filename.lastIndexOf(".");
  const ext = dotIndex === -1 ? "" : filename.slice(dotIndex).toLowerCase();
  const isJsonLike = ext === ".json" || ext === ".jsonc";
  let jsonParseOk: boolean | null = null;

  if (isJsonLike) {
    try {
      JSON.parse(fileContent.toString("utf8"));
      jsonParseOk = true;
    } catch {
      jsonParseOk = false;
    }
  }

  return {
    byteLength: fileContent.byteLength,
    sha256: await sha256Hex(fileContent),
    // Enough to see a byte order mark or a file signature, and no text of the file.
    firstBytesHex: fileContent.subarray(0, 4).toString("hex"),
    contentType: inferAttachmentContentType(filename),
    isUtf8: checkIsUtf8(fileContent),
    jsonParseOk,
  };
}

export async function logTranslatedFileDiagnostics(
  requestId: string,
  attachmentId: string,
  targetLocale: string,
  translatedContent: Buffer,
  outputFilename: string,
): Promise<void> {
  const diagnostics = await getTranslatedFileDiagnostics(translatedContent, outputFilename);

  console.info(`[sandbox-translation] translated file diagnostics`, {
    requestId,
    attachmentId,
    targetLocale,
    diagnostics,
  });
}
