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
import type { QueryKey } from "@tanstack/react-query";
import type { ProjectFileContentEditorTranslation } from "@/api/routes/project/project.schema";
import type { Comment, Translation } from "@/lib/harmonia/gen/harmonia/v1/entities_pb";
import type { SaveGroup } from "@/lib/harmonia/gen/harmonia/v1/mutation_pb";
import type { ScopeView } from "@/lib/harmonia/harmonia-client";
import type { Pending } from "@/lib/harmonia/replica";
import type { TranslationSaveQaReport } from "@/lib/qa/revision-qa-check";
import { presenceFileKey as liveFileKey } from "@/packages/content-editor/working-together/presence-store";
import type { ContentEditorQueueRow } from "../queue-sync/content-editor-row-mutation";
import { targetFromRecord, type ContentEditorCommentViewer } from "./content-editor-live-records";

export type ContentEditorLiveTarget = ProjectFileContentEditorTranslation;
type Target = ContentEditorLiveTarget;

export type ContentEditorLiveSyncInput = {
  organizationSlug: string;
  projectId: string;
  branch: string;
  targetLocale: string;
  /** What a row's query keys use when the row does not say. */
  fileIdentity: {
    sourcePath: string;
    externalResourceId?: string | null;
    resourceType?: "file" | "key" | null;
  };
  /** The open list's rows. */
  rows: readonly ContentEditorQueueRow[];
  queryKey: QueryKey;
  /** The list shows only some rows, or in an order, that depends on their content. */
  rowsCanMove: boolean;
  /** Rows summarise every occurrence of their source text. */
  grouped: boolean;
  viewer: ContentEditorCommentViewer;
};

/** One file in one language. */
export type ContentEditorLiveFile = {
  fileId: string;
  sourcePath: string;
  targetLocale: string;
  view?: ScopeView;
  stop: () => void;
};

/** One string in one language. */
export type ContentEditorLiveCell = {
  sourcePath: string;
  targetLocale: string;
  externalStringId: string;
};

export type ContentEditorLiveSave = ContentEditorLiveCell & {
  text: string;
  approve: boolean;
  /** The translation the person saw: its version, or 0 for none, and its text. */
  baseVersion: number;
  baseText: string | undefined;
  /** The source text the person translated. */
  baseSourceText?: string;
  /** Every string of a merged row, or some of them, and the texts the person saw in them. */
  group?: {
    sourcePath: string;
    sourcePaths?: string[];
    occurrenceIds?: string[];
    baseTexts: readonly string[];
  } | null;
  qa?: TranslationSaveQaReport;
};

export type ContentEditorLiveScope = { organizationSlug: string; projectId: string };

/** A string of the file, or the file itself, which is the one row of a file without strings. */
export const isInFile = (file: ContentEditorLiveFile, segmentId: string) =>
  file.view !== undefined && (segmentId === file.fileId || file.view.keys.has(segmentId));
export const fileKey = (file: ContentEditorLiveFile) => liveFileKey(file.fileId, file.targetLocale);

export const withText = (texts: readonly string[], text: string) =>
  text.trim() === "" ? [...texts] : [...new Set([...texts, text])];

/** A save to several strings as Harmonia sends it, with the texts the person saw in them. */
export const saveGroup = ({
  baseTexts,
  ...scope
}: NonNullable<ContentEditorLiveSave["group"]>) => ({
  ...scope,
  base: { texts: [...baseTexts] },
});

export const savedGroup = (group: SaveGroup): NonNullable<ContentEditorLiveSave["group"]> => ({
  sourcePath: group.sourcePath,
  sourcePaths: group.sourcePaths,
  occurrenceIds: group.occurrenceIds,
  baseTexts: group.base?.texts ?? [],
});

export const withVersion = (target: Target, version: number): Target => ({
  ...target,
  version,
  revision: String(version),
});

/** The person's last unconfirmed save of a string. */
export function pendingSave(view: ScopeView | undefined, segmentId: string) {
  return view?.pending.findLast(
    ({ mutation: { intent } }) =>
      intent.case === "saveTranslation" && intent.value.keyId === segmentId,
  );
}

/** The string an edit is about. */
export function editedKey(view: ScopeView | undefined, { mutation: { intent } }: Pending) {
  if (intent.case === "resolveComment") return view?.comments.get(intent.value.commentId)?.keyId;
  return intent.value && "keyId" in intent.value ? intent.value.keyId : undefined;
}

/** Keys whose record was added, replaced or removed. Records are never changed in place. */
export function changedIds<T>(
  previous: ReadonlyMap<string, T> | undefined,
  next: ReadonlyMap<string, T>,
): Set<string> {
  const changed = new Set<string>();
  for (const [id, value] of next) if (previous?.get(id) !== value) changed.add(id);
  if (previous) for (const id of previous.keys()) if (!next.has(id)) changed.add(id);
  return changed;
}

export const cellKey = (segmentId: string, targetLocale: string) => `${segmentId}\0${targetLocale}`;

export function isSameTarget(left: Target | null | undefined, right: Target | null | undefined) {
  return (
    left === right ||
    ((left?.version ?? 0) === (right?.version ?? 0) &&
      (left?.externalTranslationId ?? null) === (right?.externalTranslationId ?? null))
  );
}

/** Whether the server says something else about the very version that is cached. */
export function isCorrected(cached: Target, record: Translation) {
  const server = targetFromRecord(record);
  return (
    cached.version === server.version &&
    cached.externalTranslationId === server.externalTranslationId &&
    cached.text === server.text &&
    (cached.status !== server.status ||
      cached.origin !== server.origin ||
      cached.isApproved !== server.isApproved ||
      Boolean(cached.sourceOutdated) !== Boolean(server.sourceOutdated))
  );
}

export function changedCommentKeys(
  previous: ReadonlyMap<string, Comment> | undefined,
  next: ReadonlyMap<string, Comment>,
) {
  return new Set(
    [...changedIds(previous, next)].flatMap((id) => {
      const comment = next.get(id) ?? previous?.get(id);
      return comment ? [comment.keyId] : [];
    }),
  );
}
