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
import { exportPathFromSourcePath } from "@/lib/ota/export-path";
import {
  type DistributionBranch,
  type DistributionDestination,
  type DistributionFile,
  type DistributionFormat,
} from "@/packages/releases/browsing-distributions/distribution";

const DEFAULT_BRANCH = "main";
export const DISTRIBUTION_NAME_MAX_LENGTH = 120;

export type DistributionDraft = {
  name: string;
  format: DistributionFormat;
  branchName: string;
  fileIds: string[];
  locales: string[];
  /** Null is the hosted CDN. */
  destinationId: string | null;
};

/** What a new distribution can deliver, and where from. */
export type DistributionOptions = {
  files: DistributionFile[];
  branches: DistributionBranch[];
  locales: string[];
  destinations: DistributionDestination[];
};

/** Keys of one file that would become the same Android resource name. */
export type ResourceNameCollision = { name: string; keys: string[]; sourcePath: string };

/** What the app needs to show the dialog that connects a destination. */
export type StorageDialog = {
  /** The name of the new distribution, "" while it has none. */
  forDistribution: string;
  onClose: () => void;
  /** Call it once the destination is saved and the list has it. */
  onConnected: (destination: { id: string; name: string }) => void;
};

/** The chosen destination is gone. The dialog goes back to our own CDN. */
export class DestinationMissing extends Error {}

export type DuplicateExport = { exportName: string; sourcePaths: string[] };

export function emptyDistributionDraft(branches: readonly DistributionBranch[]): DistributionDraft {
  return {
    name: "",
    format: "json",
    branchName:
      branches.find((branch) => branch.name === DEFAULT_BRANCH)?.name ??
      branches[0]?.name ??
      DEFAULT_BRANCH,
    fileIds: [],
    locales: [],
    destinationId: null,
  };
}

/** Whether closing would lose a choice the member made. */
export function isDistributionDraftDirty(initial: DistributionDraft, draft: DistributionDraft) {
  return (
    draft.name.trim() !== "" ||
    draft.fileIds.length > 0 ||
    draft.locales.length > 0 ||
    draft.format !== initial.format ||
    draft.branchName !== initial.branchName ||
    draft.destinationId !== initial.destinationId
  );
}

/** Selected files that would overwrite each other: apps get each file by its name alone. */
export function findDuplicateExports(
  files: readonly DistributionFile[],
  fileIds: readonly string[],
): DuplicateExport[] {
  const selected = new Set(fileIds);
  const pathsByExport = new Map<string, string[]>();
  for (const file of files) {
    if (!selected.has(file.id)) {
      continue;
    }
    const exportName = exportPathFromSourcePath(file.sourcePath).slice(1);
    const paths = pathsByExport.get(exportName);
    if (paths) {
      paths.push(file.sourcePath);
    } else {
      pathsByExport.set(exportName, [file.sourcePath]);
    }
  }
  return [...pathsByExport]
    .filter(([, sourcePaths]) => sourcePaths.length > 1)
    .map(([exportName, sourcePaths]) => ({ exportName, sourcePaths }));
}

export type MissingChoice = "name" | "files" | "locales";

export function missingChoices(draft: DistributionDraft): MissingChoice[] {
  const missing: MissingChoice[] = [];
  if (draft.name.trim() === "") {
    missing.push("name");
  }
  if (draft.fileIds.length === 0) {
    missing.push("files");
  }
  if (draft.locales.length === 0) {
    missing.push("locales");
  }
  return missing;
}
