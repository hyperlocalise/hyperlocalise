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
import { z } from "zod";

import { invalidInput } from "./workspace-tool";

/** A remote server cannot open a path on the caller's computer, so the file comes in the call. */
export const uploadedFileFields = {
  filename: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .describe("The file's name with its extension, such as de.json."),
  content: z.string().min(1).optional().describe("The file's text. For text files only."),
  contentBase64: z
    .string()
    .min(1)
    .optional()
    .describe("The file's bytes as base64. Use this for binary files."),
};

const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

export function uploadedBytes({
  content,
  contentBase64,
}: {
  content?: string;
  contentBase64?: string;
}): Buffer<ArrayBuffer> {
  if ((content === undefined) === (contentBase64 === undefined)) {
    throw invalidInput("Pass the file as either content or contentBase64.");
  }
  if (content !== undefined) return Buffer.from(content, "utf8");
  const base64 = contentBase64!.replace(/\s+/g, "");
  if (!BASE64.test(base64)) throw invalidInput("contentBase64 is not valid base64.");
  return Buffer.from(base64, "base64");
}
