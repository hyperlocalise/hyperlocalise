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

/**
 * Branch merge and sync compare each value (a key's source text, or one locale's translation)
 * three ways: the side being copied (`from`), the side receiving it (`to`) and the base, the
 * value both sides last agreed on (the branch point, or the branch's last sync from its
 * parent). Only a value that changed on the from side alone is copied; one changed on both sides
 * to different values is a conflict, so the receiving side's newer work is never silently lost.
 *
 * Keep in step with `DecideBranchValue` in internal/nativeproject/branch_three_way.go. Both run
 * the cases in internal/nativeproject/testdata/branch-three-way-cases.json.
 */
export type BranchValueDecision = "skip" | "apply" | "conflict";

/** One side's value. A translation has a status; a source text has "". */
export type BranchValue = { text: string; status: string };

/**
 * The value both sides last agreed on. `known` is false when no base was recorded (a branch
 * made before bases were kept): a side then counts as changed when written after the cut.
 */
export type BranchBase = { known: boolean; value: BranchValue | null };

export type BranchSide = { value: BranchValue | null; updatedAfterCut: boolean };

function valuesEqual(left: BranchValue | null, right: BranchValue | null) {
  if (!left || !right) {
    return left === right;
  }
  return left.text === right.text && left.status === right.status;
}

function sideChanged(base: BranchBase, side: BranchSide) {
  return base.known ? !valuesEqual(side.value, base.value) : side.updatedAfterCut;
}

/** What to do with one value when copying from onto to. A removal is never copied. */
export function decideBranchValue(
  base: BranchBase,
  from: BranchSide,
  to: BranchSide,
): BranchValueDecision {
  if (valuesEqual(from.value, to.value) || !from.value) {
    return "skip";
  }
  if (!sideChanged(base, from)) {
    return "skip";
  }
  if (!sideChanged(base, to)) {
    return "apply";
  }
  return "conflict";
}
