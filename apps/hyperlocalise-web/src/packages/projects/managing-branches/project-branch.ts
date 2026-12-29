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

export type BranchPerson = { id: string; name: string; avatarUrl?: string | null };

/** A version branch of a project's files and strings. */
export type ProjectBranch = {
  id: string;
  /** What it is called in the CLI and API. */
  name: string;
  /** What people see, when it has one. */
  title: string | null;
  /** The branch it was copied from, which it syncs from and merges into. Null for `main`. */
  baseBranchId: string | null;
  isDefault: boolean;
  isProtected: boolean;
  status: "active" | "merged";
  fileCount: number;
  keyCount: number;
  lastSyncedAt: string | null;
  mergedAt: string | null;
  /** Null when nobody made it, or when that person has left. */
  createdBy: BranchPerson | null;
};

/** How a merge settles a string that both branches changed. */
export type BranchMergeStrategy = "use_branch" | "use_base";

export type BranchMergeCounts = {
  added: number;
  changed: number;
  conflicted: number;
  removed: number;
};

export type BranchView = "all" | "active" | "merged";

/** What the list of branches shows. */
export type BranchFilters = { view: BranchView; query: string };

export const EMPTY_BRANCH_FILTERS: BranchFilters = { view: "all", query: "" };

export const BRANCH_NAME_MAX_LENGTH = 128;
export const BRANCH_TITLE_MAX_LENGTH = 256;

/** What people call a branch: its title, or else its name. */
export function branchLabel({ name, title }: Pick<ProjectBranch, "name" | "title">) {
  return title?.trim() || name;
}

const SHORT_LABEL_LENGTH = 40;

/**
 * The same for a sentence, a menu or a button. A title has up to 256 characters, and a dialog names
 * two branches.
 */
export function shortBranchLabel(branch: Pick<ProjectBranch, "name" | "title">) {
  const letters = Array.from(
    new Intl.Segmenter().segment(branchLabel(branch)),
    ({ segment }) => segment,
  );
  return letters.length > SHORT_LABEL_LENGTH
    ? `${letters
        .slice(0, SHORT_LABEL_LENGTH - 1)
        .join("")
        .trimEnd()}…`
    : letters.join("");
}

/** The branch it syncs from and merges into. The server takes the default one when it lost its own. */
export function parentBranch(branch: ProjectBranch, branches: readonly ProjectBranch[]) {
  if (branch.isDefault) return undefined;
  return (
    branches.find(({ id }) => id === branch.baseBranchId) ??
    branches.find(({ isDefault }) => isDefault)
  );
}

/** Branches made from this one that are not merged. The server merges or deletes it only without them. */
export function openChildBranches(branch: ProjectBranch, branches: readonly ProjectBranch[]) {
  return branches.filter(
    ({ baseBranchId, status }) => baseBranchId === branch.id && status === "active",
  );
}

/** A branch with the ones made from it. */
export type BranchNode = {
  branch: ProjectBranch;
  /** False for one that is only there to show where the ones under it came from. */
  isMatch: boolean;
  children: BranchNode[];
};

/**
 * The branches that a view and a search leave, each under the one it merges into, with the merged
 * ones last. The branches above a match stay, so that its place can be seen.
 */
export function branchTree(
  branches: readonly ProjectBranch[],
  filters: BranchFilters,
): BranchNode[] {
  const words = filters.query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (branch: ProjectBranch) => {
    if (filters.view !== "all" && branch.status !== filters.view) return false;
    const text = [branch.title, branch.name, branch.createdBy?.name].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  };
  const placed = new Set<string>();
  const toNodes = (group: readonly ProjectBranch[]): BranchNode[] =>
    group
      .toSorted((a, b) => Number(a.status === "merged") - Number(b.status === "merged"))
      .flatMap((branch) => {
        if (placed.has(branch.id)) return [];
        placed.add(branch.id);
        const children = toNodes(
          branches.filter((other) => parentBranch(other, branches)?.id === branch.id),
        );
        const isMatch = matches(branch);
        return isMatch || children.length > 0 ? [{ branch, isMatch, children }] : [];
      });
  return [
    ...toNodes(branches.filter((branch) => !parentBranch(branch, branches))),
    // Two branches that name each other as their parent have no way up. They still show.
    ...branches.flatMap((branch) => toNodes([branch])),
  ];
}

/** Branch names have no spaces, so a space becomes a dash as people type. */
export function typedBranchName(text: string) {
  return text.replace(/^\s+/, "").replace(/\s+/g, "-");
}

/** Why a new branch can't have this name, or null. */
export function branchNameProblem(name: string, branches: readonly ProjectBranch[]) {
  // The server takes surrounding slashes away.
  const plain = name.trim().replace(/^\/+|\/+$/g, "");
  if (!/^[A-Za-z0-9_](?:[A-Za-z0-9._/-]*[A-Za-z0-9_])?$/.test(plain) || plain.includes("//")) {
    return "invalid";
  }
  return branches.some((branch) => branch.status === "active" && branch.name === plain)
    ? "taken"
    : null;
}
