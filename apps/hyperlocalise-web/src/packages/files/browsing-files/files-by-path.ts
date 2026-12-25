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
/** What tells apart two files at the same path. */
export type LiveFileSourcePathRecord = {
  sourcePath: string;
  provider?: {
    resourceType?: "file" | "key";
    revision?: string | null;
    externalResourceId?: string;
  } | null;
};

function preferLiveFileBySourcePath<T extends LiveFileSourcePathRecord>(
  current: T,
  candidate: T,
): T {
  const currentIsFile = current.provider?.resourceType === "file";
  const candidateIsFile = candidate.provider?.resourceType === "file";
  if (currentIsFile !== candidateIsFile) {
    return candidateIsFile ? candidate : current;
  }

  const currentRevision = current.provider?.revision ?? "";
  const candidateRevision = candidate.provider?.revision ?? "";
  if (candidateRevision > currentRevision) {
    return candidate;
  }
  if (candidateRevision < currentRevision) {
    return current;
  }

  const currentId = current.provider?.externalResourceId ?? "";
  const candidateId = candidate.provider?.externalResourceId ?? "";
  return candidateId.localeCompare(currentId) > 0 ? candidate : current;
}

/**
 * Leaves out the strings listed below a file that is listed itself, as Smartling's are
 * ("app.json/keys/…"). A file tree can't show a path that is both a file and a folder.
 */
function withoutStringsOfFiles<T extends LiveFileSourcePathRecord>(files: T[]): T[] {
  const filePaths = new Set(
    files.flatMap((file) => (file.provider?.resourceType === "file" ? [file.sourcePath] : [])),
  );
  return files.filter((file) => {
    if (file.provider?.resourceType !== "key") {
      return true;
    }
    const segments = file.sourcePath.split("/");
    return !segments.some((_, index) => filePaths.has(segments.slice(0, index).join("/")));
  });
}

/** A connected TMS can list the same path twice; the newest upload is kept. */
export function keepOneFilePerPath<T extends LiveFileSourcePathRecord>(files: T[]): T[] {
  const bySourcePath = new Map<string, T>();
  for (const file of files) {
    const existing = bySourcePath.get(file.sourcePath);
    bySourcePath.set(file.sourcePath, existing ? preferLiveFileBySourcePath(existing, file) : file);
  }
  return withoutStringsOfFiles([...bySourcePath.values()]);
}
