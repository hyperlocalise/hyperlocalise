/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { makeAutoObservable } from "mobx";

import type { StringCopy, CopiesTranslation } from "./string-copies";
import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
} from "@/packages/strings/describing-strings/string-types";
import {
  mergeGuidelineFormatChecks,
  replaceGuidelineFormatCheck,
} from "@/packages/content-editor/showing-checks/guideline-check-rules";
import { isGuidelineFormatCheck } from "@/packages/content-editor/showing-checks/guideline-check-rules";

import type { MultilingualDrafts } from "@/packages/content-editor/keeping-drafts/drafts-store";

export type ContentEditorGroupVariantAction = "save" | "approve" | "all";

export type ContentEditorGroupVariantsPermissions = {
  canEdit: boolean;
  /** False when the person may edit but not approve. Missing means approving follows editing. */
  canApprove?: boolean;
};

/** Stable across refetches of the same occurrence set, even if the server text changes. */
export function groupVariantIdentity(variant: CopiesTranslation) {
  return variant.occurrences
    .map((occurrence) => occurrence.id)
    .toSorted()
    .join(",");
}

function occurrenceIdsOf(variant: CopiesTranslation) {
  return variant.occurrences.map((occurrence) => occurrence.id);
}

function occurrenceSetsOverlap(left: readonly string[], right: readonly string[]) {
  const wanted = new Set(right);
  return left.some((id) => wanted.has(id));
}

export function occurrenceMaxLength(maxLength: number | null | undefined) {
  return maxLength != null && maxLength > 0 ? maxLength : undefined;
}

/**
 * One distinct translation of a grouped row. Its text lives in the workspace's
 * multilingual draft store so unsaved edits survive refetches and count toward the
 * leave-page prompt. {@link ContentEditorGroupVariantsController} saves and checks it.
 */
export class ContentEditorGroupVariant {
  readonly id: string;
  variant: CopiesTranslation;
  pendingAction: ContentEditorGroupVariantAction | null = null;
  error: string | null = null;
  formatChecks: ContentEditorFormatCheck[] = [];
  isCheckingFormat = false;
  explainingGuidelineCheckId: string | null = null;
  /** Texts shown to the person since they began typing, or that they typed over in another variant. */
  private shownTexts: readonly string[] | null = null;

  constructor(
    readonly group: ContentEditorGroupVariants,
    variant: CopiesTranslation,
  ) {
    this.id = groupVariantIdentity(variant);
    this.variant = variant;
    makeAutoObservable(this, { id: false, group: false }, { autoBind: true });
  }

  get draftKey() {
    return this.group.draftKey(this.id);
  }
  get draft() {
    return this.group.drafts.cells.get(this.draftKey);
  }
  get unlocked(): StringCopy[] {
    return this.variant.occurrences.filter((occurrence) => !occurrence.isLocked);
  }
  get canEdit() {
    return this.group.canEdit && this.unlocked.length > 0;
  }
  get text() {
    return this.draft?.text ?? this.variant.text;
  }
  get savedText() {
    return this.draft?.savedText ?? this.variant.text;
  }
  /** Every text the person was shown for these strings, which a save may therefore replace. */
  get seenTexts(): readonly string[] {
    return (this.shownTexts ?? [this.savedText]).filter((text) => text.trim() !== "");
  }
  get hasText() {
    return this.text.trim().length > 0;
  }
  get pending() {
    return this.pendingAction !== null || Boolean(this.draft?.saving) || this.group.isApplyingToAll;
  }
  get canSave() {
    return this.canEdit && !this.pending && this.hasText && this.text !== this.savedText;
  }
  get canApprove() {
    return (
      this.group.canApprove &&
      this.canEdit &&
      !this.pending &&
      this.hasText &&
      !(this.variant.isApproved && this.text === this.savedText)
    );
  }
  get canApplyToAll() {
    return this.canEdit && !this.pending && this.hasText;
  }
  get displayError() {
    return this.error ?? this.draft?.error ?? null;
  }
  get qaIssues() {
    return this.formatChecks.filter((check) => check.status !== "pass");
  }

  /** Tightest character limit among the strings this translation can write. */
  get editorMaxLength() {
    let tightest: number | undefined;
    for (const occurrence of this.unlocked.length > 0 ? this.unlocked : this.variant.occurrences) {
      const limit = occurrenceMaxLength(occurrence.maxLength);
      if (limit == null) continue;
      tightest = tightest == null ? limit : Math.min(tightest, limit);
    }
    return tightest;
  }

  update(variant: CopiesTranslation) {
    this.variant = variant;
  }

  /** The person has these texts in front of them, besides the one they typed over. */
  showTexts(texts: readonly string[]) {
    this.shownTexts = [...new Set([...this.seenTexts, ...texts])];
  }
  /** Their text was typed over these, and not over what these strings hold now. */
  typedOver(texts: readonly string[]) {
    this.shownTexts = texts;
  }

  change(text: string) {
    if (this.pending) return;
    this.group.drafts.get(this.draftKey, this.variant.text).change(text);
    this.error = null;
    this.group.onTextEdited?.(this);
  }
  copySource() {
    this.change(this.group.segment.sourceText);
  }
  clear() {
    this.change("");
  }

  startAction(action: ContentEditorGroupVariantAction) {
    this.pendingAction = action;
    this.error = null;
    if (action === "all") this.group.isApplyingToAll = true;
  }

  finishAction(error: string | null = null) {
    if (this.pendingAction === "all") this.group.isApplyingToAll = false;
    this.pendingAction = null;
    this.error = error;
    if (error === null) this.shownTexts = null;
  }

  startFormatCheck() {
    this.isCheckingFormat = true;
  }

  /** Guideline findings come from their own check, so they stay. Without `checks`, all stay. */
  finishFormatCheck(checks?: ContentEditorFormatCheck[]) {
    this.isCheckingFormat = false;
    if (checks) {
      const guideline = this.formatChecks.filter((check) => isGuidelineFormatCheck(check));
      this.formatChecks = mergeGuidelineFormatChecks(checks, guideline);
    }
  }

  setGuidelineChecks(checks: ContentEditorFormatCheck[]) {
    this.formatChecks = mergeGuidelineFormatChecks(this.formatChecks, checks);
  }

  clearGuidelineChecks() {
    this.formatChecks = this.formatChecks.filter((check) => !isGuidelineFormatCheck(check));
  }

  startExplaining(checkId: string) {
    this.explainingGuidelineCheckId = checkId;
  }

  finishExplaining(checkId: string, replacements?: ContentEditorFormatCheck[]) {
    this.explainingGuidelineCheckId = null;
    if (replacements) {
      this.formatChecks = replaceGuidelineFormatCheck(this.formatChecks, checkId, replacements);
    }
  }

  stopExplaining() {
    this.explainingGuidelineCheckId = null;
  }

  /** Drops a clean draft; the variant stays usable after `openDrafts`. */
  release() {
    this.isCheckingFormat = false;
    this.explainingGuidelineCheckId = null;
    this.group.drafts.release(this.draftKey);
  }
}

/** Every distinct translation of one grouped row in one locale. */
export class ContentEditorGroupVariants {
  readonly segment: ContentEditorSegment;
  readonly locale: string;
  readonly drafts: MultilingualDrafts;
  private readonly projectId: string;
  variants: ContentEditorGroupVariant[] = [];
  focusedVariantId: string | null = null;
  canEdit: boolean;
  canApprove: boolean;
  isApplyingToAll = false;
  applyError: string | null = null;
  private heldText: { occurrenceIds: string[]; text: string; seenTexts?: readonly string[] }[] = [];
  /** Told about every edit, also from a panel or text that was held, so its checks can run. */
  readonly onTextEdited?: (variant: ContentEditorGroupVariant) => void;

  constructor(input: {
    segment: ContentEditorSegment;
    locale: string;
    projectId: string;
    variants: CopiesTranslation[];
    drafts: MultilingualDrafts;
    permissions: ContentEditorGroupVariantsPermissions;
    onTextEdited?: (variant: ContentEditorGroupVariant) => void;
  }) {
    this.segment = input.segment;
    this.locale = input.locale;
    this.projectId = input.projectId;
    this.drafts = input.drafts;
    this.onTextEdited = input.onTextEdited;
    this.canEdit = input.permissions.canEdit;
    this.canApprove = input.permissions.canApprove !== false;
    this.variants = input.variants.map((variant) => new ContentEditorGroupVariant(this, variant));
    makeAutoObservable<this, "projectId" | "heldText">(
      this,
      {
        segment: false,
        locale: false,
        drafts: false,
        projectId: false,
        onTextEdited: false,
        heldText: false,
      },
      { autoBind: true },
    );
  }

  draftKey(variantId: string) {
    // `MultilingualDrafts.releaseInactive` reads the segment id and locale at index 2 and 3.
    return JSON.stringify([
      "group-variant",
      this.projectId,
      this.segment.id,
      this.locale,
      variantId,
    ]);
  }

  /** What the strings that a save to all of them replaces held when the person was shown them. */
  get seenTexts(): readonly string[] {
    const written = this.variants.filter((variant) => variant.unlocked.length > 0);
    return [...new Set(written.flatMap((variant) => variant.seenTexts))];
  }
  get allUnlocked() {
    return this.variants.flatMap((variant) => variant.unlocked);
  }
  get focusedVariant() {
    return this.variants.find((variant) => variant.id === this.focusedVariantId) ?? null;
  }
  /** Where text from the details panel lands: the focused translation, else the first editable one. */
  get targetVariant() {
    const focused = this.focusedVariant;
    if (focused?.canEdit) return focused;
    return this.variants.find((variant) => variant.canEdit) ?? null;
  }
  /** The translation being worked on, whose guideline check runs without an edit. */
  get activeVariant() {
    return this.focusedVariant ?? this.variants[0] ?? null;
  }
  get canApplyTextToAll() {
    return (
      this.canEdit &&
      this.allUnlocked.length > 0 &&
      !this.isApplyingToAll &&
      !this.variants.some((variant) => variant.pending)
    );
  }

  setPermissions({ canEdit, canApprove }: ContentEditorGroupVariantsPermissions) {
    this.canEdit = canEdit;
    this.canApprove = canApprove !== false;
  }

  /** Reconciles with the server's variants, keeping drafts and checks of unchanged ones. */
  sync(variants: CopiesTranslation[]) {
    const existing = new Map(this.variants.map((variant) => [variant.id, variant]));
    const next = variants.map((variant) => {
      const id = groupVariantIdentity(variant);
      const current = existing.get(id);
      existing.delete(id);
      if (current) {
        current.update(variant);
        return current;
      }
      return new ContentEditorGroupVariant(this, variant);
    });
    for (const removed of existing.values()) {
      const dirty = removed.draft?.dirty ? removed.draft.text : null;
      if (dirty != null) {
        this.holdText(removed, dirty, removed.seenTexts);
        removed.draft?.accept(dirty);
      }
      removed.release();
    }
    this.variants = next;
    if (this.focusedVariantId && !next.some((variant) => variant.id === this.focusedVariantId)) {
      this.focusedVariantId = null;
    }
    this.flushHeldText(true);
  }

  /** Creates drafts, refreshing clean ones from the server text. */
  openDrafts() {
    for (const variant of this.variants) this.drafts.get(variant.draftKey, variant.variant.text);
  }

  release() {
    for (const variant of this.variants) variant.release();
  }

  focus(variantId: string) {
    this.focusedVariantId = variantId;
  }

  getVariant(variantId: string) {
    return this.variants.find((variant) => variant.id === variantId) ?? null;
  }

  /** Puts text into a translation's draft without saving it. Returns false when nothing could take it. */
  useTextIn(variantId: string, text: string) {
    const variant = this.getVariant(variantId);
    if (!variant?.canEdit || variant.pending) return false;
    variant.change(text);
    this.focusedVariantId = variant.id;
    return true;
  }

  useText(text: string) {
    const target = this.targetVariant;
    if (!target) return false;
    if (this.useTextIn(target.id, text)) {
      this.dropHeldOverlapping(occurrenceIdsOf(target.variant));
      return true;
    }
    if (target.pending) {
      this.holdText(target, text);
      this.focusedVariantId = target.id;
      return true;
    }
    return false;
  }

  /** Applies text that arrived while a specific translation was busy. */
  flushHeldText(dropMissing = false) {
    if (this.heldText.length === 0) return;
    const remaining: typeof this.heldText = [];
    for (const held of this.heldText) {
      const target = this.findVariantForOccurrences(held.occurrenceIds);
      if (target && !target.pending && this.useTextIn(target.id, held.text)) {
        // The strings came apart or changed under it: a save must not take that as seen.
        if (held.seenTexts) target.typedOver(held.seenTexts);
        continue;
      }
      if (target?.pending || (!target && !dropMissing)) remaining.push(held);
    }
    this.heldText = remaining;
  }

  private holdText(
    variant: ContentEditorGroupVariant,
    text: string,
    seenTexts?: readonly string[],
  ) {
    const occurrenceIds = occurrenceIdsOf(variant.variant);
    this.dropHeldOverlapping(occurrenceIds);
    this.heldText.push({ occurrenceIds, text, seenTexts });
  }

  private dropHeldOverlapping(occurrenceIds: readonly string[]) {
    this.heldText = this.heldText.filter(
      (held) => !occurrenceSetsOverlap(held.occurrenceIds, occurrenceIds),
    );
  }

  /** Prefers a translation that still owns every held string, else any overlapping editable one. */
  private findVariantForOccurrences(occurrenceIds: readonly string[]) {
    const wanted = new Set(occurrenceIds);
    let partial: ContentEditorGroupVariant | null = null;
    for (const variant of this.variants) {
      if (!variant.canEdit) continue;
      let overlap = 0;
      for (const occurrence of variant.variant.occurrences) {
        if (wanted.has(occurrence.id)) overlap += 1;
      }
      if (overlap === 0) continue;
      if (overlap === wanted.size) return variant;
      partial ??= variant;
    }
    return partial;
  }

  startApplyingText() {
    this.isApplyingToAll = true;
    this.applyError = null;
  }

  finishApplyingText(error: string | null = null) {
    this.isApplyingToAll = false;
    this.applyError = error;
  }

  /** After a write that covered every unlocked occurrence, drop leftover dirty drafts. */
  reconcileUnlockedDrafts(text: string, except?: ContentEditorGroupVariant) {
    for (const variant of this.variants) {
      if (variant === except || variant.unlocked.length === 0) continue;
      const draft = variant.draft ?? this.drafts.get(variant.draftKey, variant.variant.text);
      draft.accept(text);
    }
  }
}
