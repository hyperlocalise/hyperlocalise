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
import { gunzipSync } from "node:zlib";

import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import type {
  GitLabArchiveInput,
  GitLabArchiveOutput,
  GitLabForwardInput,
  GitLabForwardOutput,
} from "@/lib/go-svc/go-svc-gitlab-api";

export const GITLAB_EGRESS_MAX_FILES = 5000;
export const GITLAB_EGRESS_MAX_BYTES = 50 << 20;
export const GITLAB_EGRESS_MAX_PATH_LENGTH = 1024;

export type GitLabArchiveFile = { path: string; content: Buffer };

export async function forwardGitLabRequestViaGoSvc(
  input: GitLabForwardInput,
): Promise<GitLabForwardOutput> {
  return createGoSvcServerClient().gitlab.forward(input);
}

export async function fetchGitLabArchiveViaGoSvc(
  input: GitLabArchiveInput,
): Promise<GitLabArchiveOutput> {
  return createGoSvcServerClient().gitlab.archive(input);
}

/** Parse a `.tar` buffer, accepting regular files only. Directories are skipped. */
export function extractTarFiles(tar: Buffer): GitLabArchiveFile[] {
  const files: GitLabArchiveFile[] = [];
  let offset = 0;
  let totalBytes = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    const name = readTarString(header.subarray(0, 100));
    if (!name) break;
    const size = parseTarOctal(header.subarray(124, 136));
    const typeflag = String.fromCharCode(header[156] ?? 0);
    const prefix = readTarString(header.subarray(345, 500));
    const fullName = prefix ? `${prefix}/${name}` : name;
    offset += 512;
    if (typeflag === "5" || fullName.endsWith("/")) {
      continue;
    }
    if (!Number.isSafeInteger(size) || size < 0 || offset + size > tar.length) {
      throw new Error("invalid tar entry size");
    }
    if (typeflag !== "0" && typeflag !== "\0") {
      // Skip hardlinks, symlinks, and other non-regular entries. go-svc's
      // archive builder already excludes them, but be lenient rather than
      // aborting the whole extraction if one slips through.
      offset += Math.ceil(size / 512) * 512;
      continue;
    }
    validateArchivePath(fullName);
    const content = Buffer.from(tar.subarray(offset, offset + size));
    totalBytes += content.length;
    if (totalBytes > GITLAB_EGRESS_MAX_BYTES) {
      throw new Error("gitlab repository is too large");
    }
    files.push({ path: fullName, content });
    if (files.length > GITLAB_EGRESS_MAX_FILES) {
      throw new Error("gitlab repository has too many files");
    }
    offset += Math.ceil(size / 512) * 512;
  }
  return files;
}

export function extractTarGzFiles(archive: Buffer): GitLabArchiveFile[] {
  const tar = gunzipSync(archive);
  if (tar.length > GITLAB_EGRESS_MAX_BYTES + 1024 * 1024) {
    throw new Error("gitlab repository is too large");
  }
  return extractTarFiles(Buffer.from(tar));
}

function validateArchivePath(path: string): void {
  if (!path || path.length > GITLAB_EGRESS_MAX_PATH_LENGTH) {
    throw new Error("invalid gitlab archive path");
  }
  if (path.startsWith("/") || path.includes("\\") || /(^|\/)(\.\.?)(\/|$)/.test(path)) {
    throw new Error("invalid gitlab archive path");
  }
  if (path.includes("\0")) {
    throw new Error("invalid gitlab archive path");
  }
}

function readTarString(bytes: Buffer): string {
  const end = bytes.indexOf(0);
  return bytes.subarray(0, end === -1 ? bytes.length : end).toString("utf8");
}

function parseTarOctal(bytes: Buffer): number {
  const text = readTarString(bytes).trim();
  if (!/^[0-7]*$/.test(text) || text === "") return Number.NaN;
  return Number.parseInt(text, 8);
}
