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
import type { ContentEditorChangesBaseline } from "@/components/content-editor/workspace/content-editor-density";
import type { CatSegmentRevision } from "@/lib/go-svc/go-svc-cat-revisions.types";

/** Who wrote a version. Two saves in a row by one person are one round of edits. */
function writerOf(revision: CatSegmentRevision) {
  return `${revision.actor.kind}:${revision.actor.userId ?? revision.provenance}`;
}

/**
 * The versions that changed the text, newest first. An approval saves a version too, with the same
 * text: the text still belongs to whoever wrote it, and there is nothing to compare.
 */
function textVersions(revisions: readonly CatSegmentRevision[]) {
  const withText = revisions.filter((revision) => revision.text.trim() !== "");
  return withText.filter((revision, index) => revision.text !== withText[index + 1]?.text);
}

/**
 * The version to compare a translation with, or null when the string has none. `revisions` are
 * newest first, and `currentText` is what the editor holds now, saved or not.
 */
export function findChangesBaseline(
  revisions: readonly CatSegmentRevision[],
  baseline: ContentEditorChangesBaseline,
  currentText: string,
): CatSegmentRevision | null {
  if (baseline === "approved") {
    return revisions.find((revision) => revision.status === "approved") ?? null;
  }
  const versions = textVersions(revisions);
  if (baseline === "machine") {
    return versions.find((revision) => revision.origin === "machine") ?? null;
  }
  const newest = versions[0];
  if (!newest) return null;
  const beforeEdits = versions.find(
    (revision) => writerOf(revision) !== writerOf(newest) && revision.text !== newest.text,
  );
  // Only one person ever wrote it: the version before their last one. A first version that is
  // being edited is compared with itself as it was saved.
  return beforeEdits ?? versions[1] ?? (newest.text === currentText ? null : newest);
}
