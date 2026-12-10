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

const TAR_BLOCK_SIZE = 512;
const EXECUTABLE_FILE_MODE = 0o755;
const REGULAR_FILE_MODE = 0o644;

export type GitLabArchiveFile = { path: string; content: Buffer; mode: number };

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

/**
 * Parse a `.tar` buffer, accepting regular files only. Directories are skipped. PAX `path`
 * records and GNU long names apply to the entry that follows them: Go writes them for
 * non-ASCII names and names longer than the 100-byte header field.
 */
export function extractTarFiles(tar: Buffer): GitLabArchiveFile[] {
  const files: GitLabArchiveFile[] = [];
  let offset = 0;
  let totalBytes = 0;
  let longName: string | null = null;
  while (offset + TAR_BLOCK_SIZE <= tar.length) {
    const header = tar.subarray(offset, offset + TAR_BLOCK_SIZE);
    const name = readTarString(header.subarray(0, 100));
    if (!name) break;
    const size = parseTarOctal(header.subarray(124, 136));
    const typeflag = String.fromCharCode(header[156] ?? 0);
    offset += TAR_BLOCK_SIZE;
    if (!Number.isSafeInteger(size) || size < 0 || offset + size > tar.length) {
      throw new Error("invalid tar entry size");
    }
    const body = tar.subarray(offset, offset + size);
    offset += Math.ceil(size / TAR_BLOCK_SIZE) * TAR_BLOCK_SIZE;

    if (typeflag === "x") {
      longName = readPaxPath(body) ?? longName;
      continue;
    }
    if (typeflag === "L") {
      longName = readTarString(body);
      continue;
    }
    const prefix = readTarString(header.subarray(345, 500));
    const fullName = longName ?? (prefix ? `${prefix}/${name}` : name);
    longName = null;
    if (typeflag === "5" || fullName.endsWith("/")) {
      continue;
    }
    if (typeflag !== "0" && typeflag !== "\0") {
      // Skip hardlinks, symlinks, global PAX headers and other non-regular entries.
      continue;
    }
    validateArchivePath(fullName);
    const content = Buffer.from(body);
    totalBytes += content.length;
    if (totalBytes > GITLAB_EGRESS_MAX_BYTES) {
      throw new Error("gitlab repository is too large");
    }
    const mode = parseTarOctal(header.subarray(100, 108));
    files.push({
      path: fullName,
      content,
      mode: Number.isSafeInteger(mode) && mode & 0o111 ? EXECUTABLE_FILE_MODE : REGULAR_FILE_MODE,
    });
    if (files.length > GITLAB_EGRESS_MAX_FILES) {
      throw new Error("gitlab repository has too many files");
    }
  }
  return files;
}

/** Reads the `path` record from a PAX extended header (`"<len> path=<value>\n"` records). */
function readPaxPath(body: Buffer): string | null {
  let path: string | null = null;
  let position = 0;
  while (position < body.length) {
    const space = body.indexOf(0x20, position);
    if (space === -1) break;
    const length = Number.parseInt(body.subarray(position, space).toString("ascii"), 10);
    if (!Number.isSafeInteger(length) || length <= 0 || position + length > body.length) {
      throw new Error("invalid tar pax header");
    }
    const record = body.subarray(space + 1, position + length - 1).toString("utf8");
    const equals = record.indexOf("=");
    if (equals !== -1 && record.slice(0, equals) === "path") {
      path = record.slice(equals + 1);
    }
    position += length;
  }
  return path;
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
