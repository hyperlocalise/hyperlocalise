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
import type { ContentEditorLiveDrafts } from "@/packages/content-editor/working-together/live-editing";
import { TranslationStatus, type Translation } from "@/lib/harmonia/gen/harmonia/v1/entities_pb";
import {
  RejectReason,
  type Rejected,
  type SaveGroup,
} from "@/lib/harmonia/gen/harmonia/v1/mutation_pb";
import { editedKey, ownText, type Pending } from "@/lib/harmonia/replica";
import type { TranslationSaveQaReport } from "@/lib/qa/revision-qa-check";
import { presenceFileKey as liveFileKey } from "@/packages/content-editor/working-together/presence-store";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";
import type { ContentEditorQueueRow } from "../queue-sync/content-editor-row-mutation";
import type {
  ContentEditorCell,
  ContentEditorCellNotice,
} from "@/packages/content-editor/working-together/conflicts-store";
import type { ContentEditorSourceChange } from "@/packages/content-editor/working-together/typed-over";
import { ContentEditorEditsStore } from "./content-editor-edits-store";
import {
  cellKey,
  fileKey,
  pendingSave,
  savedGroup,
  withText,
  type ContentEditorLiveCell,
  type ContentEditorLiveFile,
  type ContentEditorLiveSave,
  type ContentEditorLiveTarget,
} from "./content-editor-live-file";
import type { FileView } from "@/lib/harmonia/file-parts";
import type { ContentEditorLiveFiles } from "./content-editor-live-files";
import type { ContentEditorLiveTranslations } from "./content-editor-live-translations";

type ConflictNotice = Extract<ContentEditorCellNotice, { kind: "conflict" }>;

/** Runs before a save. Resolves with its QA report, and rejects when the text may not be saved. */
export type ContentEditorSaveCheck = (save: {
  segment: Pick<ContentEditorQueueRow, "externalStringId" | "sourceText" | "maxLength">;
  sourcePath: string;
  targetLocale: string;
  text: string;
  reportedChecks?: readonly ContentEditorFormatCheck[];
}) => Promise<TranslationSaveQaReport | undefined>;

export type ContentEditorSettledEdit = {
  edit: Pending;
  segmentId: string;
  targetLocale: string;
  sourcePath: string;
} & (
  | { version: number }
  | {
      rejection: Rejected;
      /** The refused text is in its input again. */
      isRestored: boolean;
      /** Whoever sent it waited for the answer, and shows it. */
      isAwaited: boolean;
    }
);

/**
 * What becomes of the person's text when someone else changed the string first: it shows both, and
 * saves again or drops the text as the person decides.
 */
export class ContentEditorLiveConflicts {
  private checkSave: ContentEditorSaveCheck | null = null;
  /** By {@link cellKey}: the strings a refused save would have written, to save to them again. */
  private readonly refusedGroups = new Map<string, NonNullable<ContentEditorLiveSave["group"]>>();
  /** Refused edits whose scope has not been published without them yet. */
  private refusals: { edit: Pending; rejection: Rejected; isAwaited: boolean }[] = [];

  constructor(
    private readonly files: ContentEditorLiveFiles,
    private readonly translations: ContentEditorLiveTranslations,
    private readonly edits: ContentEditorEditsStore,
    private readonly deps: {
      drafts: () => ContentEditorLiveDrafts | null;
      /** A row of the open list. */
      row: (segmentId: string) => ContentEditorQueueRow | undefined;
      save: (save: ContentEditorLiveSave) => Promise<ContentEditorLiveTarget | undefined>;
      report: (settled: ContentEditorSettledEdit) => void;
      refreshRows: (segmentIds: readonly string[]) => Promise<void>;
    },
  ) {}

  private get drafts() {
    return this.deps.drafts();
  }

  /** Forgets every notice, for another file or language. */
  clear() {
    this.refusals = [];
    this.edits.conflicts.reset();
  }

  /** The checks of the editor's own saves, for saves made from a conflict. */
  attachSaveCheck(check: ContentEditorSaveCheck) {
    this.checkSave = check;
    return () => {
      if (this.checkSave === check) this.checkSave = null;
    };
  }

  /** The server refused an edit. It is settled once its file is published without it. */
  refuse(edit: Pending, rejection: Rejected, isAwaited: boolean) {
    this.refusals.push({ edit, rejection, isAwaited });
    // Whoever waited still has the text, in the input it was saved from.
    if (isAwaited) this.edits.dismiss([edit.mutation.mutationId]);
  }

  /** Shows the server's translation again in place of a refused one, and keeps its text. */
  settleRefusals(file: ContentEditorLiveFile) {
    const { view } = file;
    const refusals = this.refusals.filter(
      ({ edit }) => liveFileKey(edit.scope.fileId, edit.scope.locale) === fileKey(file),
    );
    if (!view || refusals.length === 0) return;
    this.refusals = this.refusals.filter((refusal) => !refusals.includes(refusal));
    for (const { edit, rejection, isAwaited } of refusals) {
      const segmentId = editedKey(view, edit);
      if (!segmentId) continue;
      let isRestored = false;
      if (edit.mutation.intent.case === "saveTranslation" && !pendingSave(view, segmentId)) {
        const record = view.rows.get(segmentId);
        this.translations.showServerTarget(file, segmentId);
        this.translations.stopHolding(segmentId, file.targetLocale);
        const text = ownText(edit);
        isRestored =
          !isAwaited &&
          text !== undefined &&
          (this.drafts?.restore?.({
            sourcePath: file.sourcePath,
            targetLocale: file.targetLocale,
            segmentId,
            text,
            savedText: record?.text ?? "",
          }) ??
            false);
        const { sourcePath, targetLocale } = file;
        const cell = { sourcePath, targetLocale, segmentId };
        if (text !== undefined && this.drafts?.isDirty(segmentId, file.targetLocale)) {
          // An awaited edit was dismissed already: its text never left the input.
          const mutationId = isAwaited ? undefined : edit.mutation.mutationId;
          const { approve, group, baseSourceText } = edit.mutation.intent.value;
          if (rejection.reason === RejectReason.CONFLICT) {
            this.edits.conflicts.show({
              ...cell,
              ...this.refusedOver(cell, rejection, record, group),
              kind: "conflict",
              changedBy: rejection.changedByName,
              mutationId,
              approve,
            });
          } else if (rejection.reason === RejectReason.SOURCE_CHANGED) {
            // The string is in the feed, and so is its new source.
            const newerSource = view.keys.get(segmentId)?.sourceText;
            this.edits.conflicts.typedOver.refuse(cell, {
              sourceText: baseSourceText,
              newerSource,
              approve,
            });
            if (group) this.refusedGroups.set(cellKey(segmentId, targetLocale), savedGroup(group));
          } else if (rejection.reason === RejectReason.NOT_FOUND) {
            this.edits.conflicts.show({ ...cell, kind: "deleted", mutationId });
          }
        }
      }
      const { sourcePath, targetLocale } = file;
      this.deps.report({
        edit,
        segmentId,
        sourcePath,
        targetLocale,
        rejection,
        isRestored,
        isAwaited,
      });
    }
  }

  /**
   * What the server holds in place of a refused save. A save to several identical strings can be
   * refused for another one than the row's own.
   */
  private refusedOver(
    { segmentId, targetLocale }: { segmentId: string; targetLocale: string },
    rejection: Rejected,
    record: Translation | undefined,
    group: SaveGroup | undefined,
  ) {
    const current =
      rejection.current?.entity.case === "translation" ? rejection.current.entity.value : record;
    const theirs = current?.text ?? "";
    const isApproved = current?.status === TranslationStatus.APPROVED;
    if (!group) return { theirs, isApproved };
    const saved = savedGroup(group);
    const seenTexts = withText(saved.baseTexts, theirs);
    this.refusedGroups.set(cellKey(segmentId, targetLocale), saved);
    const copies = { changed: rejection.changedCopies, total: rejection.copies };
    return { theirs, isApproved, seenTexts, ...(copies.total > 1 ? { copies } : {}) };
  }

  /**
   * REST refused a save as out of date, and the translation has been read again. Shows it next to
   * the person's text.
   */
  showConflict(
    cell: ContentEditorLiveCell,
    conflict: Pick<ConflictNotice, "changedBy" | "approve"> &
      Partial<Pick<ConflictNotice, "theirs" | "isApproved" | "copies" | "seenTexts">>,
    group?: ContentEditorLiveSave["group"],
  ) {
    const { sourcePath, targetLocale, externalStringId: segmentId } = cell;
    const file = this.files.find(sourcePath, targetLocale);
    if (!file || !this.drafts?.isDirty(segmentId, targetLocale)) return;
    this.translations.showUnseen(segmentId, targetLocale);
    const target = this.translations.cachedTarget(file, segmentId);
    if (group) this.refusedGroups.set(cellKey(segmentId, targetLocale), group);
    this.edits.conflicts.show({
      theirs: target?.text ?? "",
      isApproved: target?.isApproved ?? false,
      ...conflict,
      kind: "conflict",
      sourcePath,
      targetLocale,
      segmentId,
    });
  }

  /**
   * Keeps the person's text over someone else's, which they have seen. After a refused save this
   * saves it again; text that was never saved only stays, to be saved over the newer version.
   * Resolves false when the text could not be saved and is still unsaved, and rejects when the
   * checks every save goes through stop it.
   */
  async keepMine(notice: ContentEditorCellNotice): Promise<boolean> {
    const { segmentId, sourcePath, targetLocale } = notice;
    const file = this.files.find(sourcePath, targetLocale);
    if (!file) return false;
    if (notice.kind !== "conflict") {
      this.translations.stopHolding(segmentId, targetLocale);
      this.translations.showServerTarget(file, segmentId);
      this.edits.conflicts.clear(segmentId, targetLocale);
      return true;
    }
    return await this.saveAgain(notice, notice.approve, notice.seenTexts);
  }

  /**
   * The person's text fits the changed source. When a save was refused for that change this saves
   * it again; otherwise the text only stays, to be saved for the new source.
   */
  async keepOverSource(change: ContentEditorSourceChange): Promise<boolean> {
    const { segmentId, sourcePath, targetLocale } = change;
    const file = this.files.find(sourcePath, targetLocale);
    if (!file) return false;
    this.edits.conflicts.typedOver.accept(change);
    if (change.refused) return await this.saveAgain(change, change.refused.approve);
    // The change also gave the translation a new version. A new text has a notice of its own.
    if (!this.edits.conflicts.noticeOn([segmentId], targetLocale)) {
      this.translations.stopHolding(segmentId, targetLocale);
      this.translations.showServerTarget(file, segmentId);
    }
    return true;
  }

  private async saveAgain(
    { segmentId, sourcePath, targetLocale }: ContentEditorCell,
    approve: boolean,
    seenTexts?: readonly string[],
  ): Promise<boolean> {
    const file = this.files.find(sourcePath, targetLocale);
    const cell = { sourcePath, targetLocale, segmentId };
    const text = this.drafts?.unsavedText?.(cell);
    if (!file || text === undefined) return false;
    const { conflicts } = this.edits;
    // Read before the checks: a change that arrives during them has not been seen.
    const theirs = this.translations.cachedTarget(file, segmentId);
    const key = file.view?.keys.get(segmentId);
    const baseSourceText =
      conflicts.typedOver.sourceText(segmentId, targetLocale) ?? key?.sourceText;
    const group = this.refusedGroups.get(cellKey(segmentId, targetLocale));
    const qa = await this.checkSave?.({
      segment: this.deps.row(segmentId) ?? {
        externalStringId: segmentId,
        sourceText: key?.sourceText ?? "",
        maxLength: key?.maxLength,
      },
      sourcePath,
      targetLocale,
      text,
      reportedChecks: this.drafts?.reportedChecks?.(cell),
    });
    const saved = await this.deps.save({
      sourcePath,
      targetLocale,
      externalStringId: segmentId,
      text,
      approve,
      baseVersion: theirs?.version ?? 0,
      baseText: theirs?.text,
      baseSourceText,
      group: group && { ...group, baseTexts: seenTexts ?? group.baseTexts },
      qa,
    });
    if (!saved) return false;
    // Typing went on while the browser stored the save.
    if (this.drafts?.unsavedText?.(cell) === text) {
      this.drafts.discard?.({ ...cell, savedText: text });
    }
    this.refusedGroups.delete(cellKey(segmentId, targetLocale));
    conflicts.clear(segmentId, targetLocale);
    return true;
  }

  /** Drops the person's text for the translation someone else saved. */
  takeTheirs(notice: ContentEditorCellNotice) {
    const { segmentId, sourcePath, targetLocale } = notice;
    const file = this.files.find(sourcePath, targetLocale);
    if (!file) return;
    if (notice.kind === "changed") {
      this.translations.stopHolding(segmentId, targetLocale);
      this.translations.showServerTarget(file, segmentId);
    }
    const savedText = this.translations.cachedTarget(file, segmentId)?.text ?? "";
    this.drafts?.discard?.({ sourcePath, targetLocale, segmentId, savedText });
    if ("mutationId" in notice && notice.mutationId) this.edits.dismiss([notice.mutationId]);
    this.refusedGroups.delete(cellKey(segmentId, targetLocale));
    this.edits.conflicts.clear(segmentId, targetLocale);
    // The strings of the row now say different things, which only go-svc knows.
    if (notice.kind === "conflict" && notice.copies) void this.deps.refreshRows([segmentId]);
  }

  /** Leaves text the person has typed since. */
  dropRefusedText(edit: Pending) {
    const file = this.files.get(edit.scope.fileId, edit.scope.locale);
    const { intent } = edit.mutation;
    if (!file || intent.case !== "saveTranslation") return;
    const { sourcePath, targetLocale } = file;
    const cell = { sourcePath, targetLocale, segmentId: intent.value.keyId };
    if (this.drafts?.unsavedText?.(cell) !== intent.value.text) return;
    const savedText = this.translations.cachedTarget(file, cell.segmentId)?.text ?? "";
    this.drafts.discard?.({ ...cell, savedText });
    this.edits.conflicts.clear(cell.segmentId, targetLocale);
  }

  /** The person saved or dropped their text, which leaves nothing to choose. */
  clearSettledNotices() {
    const { conflicts } = this.edits;
    for (const { kind, segmentId, targetLocale } of conflicts.all) {
      if (kind !== "deleted" && !this.drafts?.isDirty(segmentId, targetLocale)) {
        conflicts.clear(segmentId, targetLocale);
      }
    }
  }

  /** Says which strings on screen, or with unsaved text, were deleted. */
  noteDeletedStrings(file: ContentEditorLiveFile, previous: FileView, view: FileView) {
    const { sourcePath, targetLocale } = file;
    // Strings also leave the view of a large file as the person scrolls, so it names the deleted ones.
    const deleted = view.partial
      ? [...view.partial.removed].filter((id) => !previous.partial?.removed.has(id))
      : [...previous.keys.keys()].filter((id) => !view.keys.has(id));
    for (const segmentId of deleted) {
      const isShown = this.files.isOpenLocale(file) && this.deps.row(segmentId) !== undefined;
      if (isShown || this.drafts?.isDirty(segmentId, targetLocale)) {
        this.edits.conflicts.show({ kind: "deleted", sourcePath, targetLocale, segmentId });
      }
    }
    for (const { kind, segmentId, targetLocale: locale } of this.edits.conflicts.all) {
      if (kind === "deleted" && locale === targetLocale && view.keys.has(segmentId)) {
        this.edits.conflicts.clear(segmentId, locale);
      }
    }
  }
}
