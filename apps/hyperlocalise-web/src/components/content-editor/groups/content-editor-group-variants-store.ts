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
import { makeAutoObservable, observable, runInAction } from "mobx";

import type { CatGroupOccurrence, CatGroupVariant } from "@/lib/go-svc/go-svc-cat-groups.types";
import type { ContentEditorWorkspaceServices } from "@/components/content-editor/shared/dependencies";
import type {
  ContentEditorFormatCheck,
  ContentEditorGlossaryTerm,
  ContentEditorSegment,
} from "@/components/content-editor/shared/types";

import {
  EDITOR_GUIDELINE_CHECK_DEBOUNCE_MS,
  isGuidelineFormatCheck,
  mergeGuidelineFormatChecks,
  replaceGuidelineFormatCheck,
} from "@/components/content-editor/project-file/content-editor-guideline-checks";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

import type { MultilingualDrafts } from "../multilingual/content-editor-multilingual-drafts";
import type { ContentEditorGroupVariantSaveInput } from "./content-editor-grouping-context";

const FORMAT_CHECK_DELAY_MS = 300;
const FORMAT_CHECK_CONCURRENCY = 3;

export type ContentEditorGroupVariantAction = "save" | "approve" | "all";

export type ContentEditorGroupVariantsServices = {
  validateFormat?: ContentEditorWorkspaceServices["validateFormat"];
  runGuidelineCheck?: ContentEditorWorkspaceServices["runGuidelineCheck"];
  runGuidelineExplain?: ContentEditorWorkspaceServices["runGuidelineExplain"];
  glossaryTerms?: (segmentId: string) => ContentEditorGlossaryTerm[];
};

export type ContentEditorGroupVariantsPorts = {
  canEdit: boolean;
  /** False when the person may edit but not approve. Missing means approving follows editing. */
  canApprove?: boolean;
  saveVariant?: (input: ContentEditorGroupVariantSaveInput) => Promise<void>;
  services?: ContentEditorGroupVariantsServices;
  saveFailedMessage: string;
};

/** Stable across refetches of the same occurrence set, even if the server text changes. */
export function groupVariantIdentity(variant: CatGroupVariant) {
  return variant.occurrences
    .map((occurrence) => occurrence.id)
    .toSorted()
    .join(",");
}

function occurrenceIdsOf(variant: CatGroupVariant) {
  return variant.occurrences.map((occurrence) => occurrence.id);
}

function occurrenceSetsOverlap(left: readonly string[], right: readonly string[]) {
  const wanted = new Set(right);
  return left.some((id) => wanted.has(id));
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function occurrenceMaxLength(maxLength: number | null | undefined) {
  return maxLength != null && maxLength > 0 ? maxLength : undefined;
}

function variantQaContexts(occurrences: CatGroupOccurrence[], fallback: ContentEditorSegment) {
  const seen = new Set<string>();
  const contexts: { sourcePath: string; maxLength?: number }[] = [];
  for (const occurrence of occurrences) {
    const sourcePath = occurrence.sourcePath || fallback.sourcePath || "";
    const maxLength = occurrenceMaxLength(occurrence.maxLength);
    const key = `${sourcePath}\0${maxLength ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    contexts.push({ sourcePath, maxLength });
  }
  if (contexts.length === 0) {
    contexts.push({
      sourcePath: fallback.sourcePath ?? "",
      maxLength: occurrenceMaxLength(fallback.maxLength),
    });
  }
  return contexts;
}

const FORMAT_CHECK_STATUS_RANK = { pass: 0, warn: 1, fail: 2 } as const;

function mergeFormatChecks(groups: ContentEditorFormatCheck[][]) {
  const byId = new Map<string, ContentEditorFormatCheck>();
  for (const checks of groups) {
    for (const check of checks) {
      const current = byId.get(check.id);
      if (
        !current ||
        FORMAT_CHECK_STATUS_RANK[check.status] > FORMAT_CHECK_STATUS_RANK[current.status]
      ) {
        byId.set(check.id, check);
      }
    }
  }
  return [...byId.values()];
}

/**
 * One distinct translation of a grouped row. Its text lives in the workspace's
 * multilingual draft store so unsaved edits survive refetches and count toward the
 * leave-page prompt.
 */
export class ContentEditorGroupVariant {
  readonly id: string;
  variant: CatGroupVariant;
  pendingAction: ContentEditorGroupVariantAction | null = null;
  error: string | null = null;
  formatChecks: ContentEditorFormatCheck[] = [];
  isCheckingFormat = false;
  explainingGuidelineCheckId: string | null = null;
  private checkTimer: ReturnType<typeof setTimeout> | null = null;
  private checkAbort: AbortController | null = null;
  private guidelineTimer: ReturnType<typeof setTimeout> | null = null;
  private guidelineAbort: AbortController | null = null;
  private explainAbort: AbortController | null = null;

  constructor(
    readonly group: ContentEditorGroupVariants,
    variant: CatGroupVariant,
  ) {
    this.id = groupVariantIdentity(variant);
    this.variant = variant;
    makeAutoObservable<
      this,
      "checkTimer" | "checkAbort" | "guidelineTimer" | "guidelineAbort" | "explainAbort"
    >(
      this,
      {
        id: false,
        group: false,
        checkTimer: false,
        checkAbort: false,
        guidelineTimer: false,
        guidelineAbort: false,
        explainAbort: false,
      },
      { autoBind: true },
    );
  }

  get draftKey() {
    return this.group.draftKey(this.id);
  }
  get draft() {
    return this.group.drafts.cells.get(this.draftKey);
  }
  get unlocked(): CatGroupOccurrence[] {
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

  update(variant: CatGroupVariant) {
    this.variant = variant;
  }

  change(text: string) {
    if (this.pending) return;
    this.group.drafts.get(this.draftKey, this.variant.text).change(text);
    this.error = null;
    this.scheduleChecks();
    this.scheduleGuidelineCheck();
  }
  copySource() {
    this.change(this.group.segment.sourceText);
  }
  clear() {
    this.change("");
  }

  saveDraft() {
    if (!this.canSave) return Promise.resolve();
    return this.save("save", this.unlocked, false);
  }
  approve() {
    if (!this.canApprove) return Promise.resolve();
    return this.save("approve", this.unlocked, true);
  }
  applyToAll() {
    if (!this.canApplyToAll) return Promise.resolve();
    return this.save("all", this.group.allUnlocked, false);
  }

  private async save(
    action: ContentEditorGroupVariantAction,
    occurrences: CatGroupOccurrence[],
    approve: boolean,
  ) {
    const { saveVariant, saveFailedMessage } = this.group.ports;
    if (!saveVariant || occurrences.length === 0) return;
    this.pendingAction = action;
    if (action === "all") this.group.isApplyingToAll = true;
    this.error = null;
    const { segment, locale } = this.group;
    const write = (text: string) =>
      saveVariant({ segment, locale, occurrences, text, approve, formatChecks: this.formatChecks });
    const draft = this.draft;
    try {
      if (!draft || this.text === this.savedText) await write(this.text);
      else {
        await draft.save(write);
        if (draft.error !== null) throw new Error(draft.error);
      }
      if (action === "all") this.group.reconcileUnlockedDrafts(this.text, this);
    } catch (error) {
      runInAction(() => {
        this.error = errorMessage(error, saveFailedMessage);
      });
    } finally {
      runInAction(() => {
        this.pendingAction = null;
        if (action === "all") this.group.isApplyingToAll = false;
      });
      this.group.flushHeldText();
    }
  }

  scheduleChecks(delayMs = FORMAT_CHECK_DELAY_MS) {
    if (!this.group.ports.services?.validateFormat) return;
    if (this.checkTimer) clearTimeout(this.checkTimer);
    this.checkAbort?.abort();
    this.checkAbort = null;
    this.isCheckingFormat = true;
    this.checkTimer = setTimeout(() => void this.runChecks(), delayMs);
  }

  async runChecks() {
    this.checkTimer = null;
    const { validateFormat, glossaryTerms } = this.group.ports.services ?? {};
    if (!validateFormat) {
      this.isCheckingFormat = false;
      return;
    }
    this.checkAbort?.abort();
    const abort = new AbortController();
    this.checkAbort = abort;
    this.isCheckingFormat = true;
    const { segment } = this.group;
    const occurrences = this.unlocked.length > 0 ? this.unlocked : this.variant.occurrences;
    try {
      const checkGroups = await mapWithConcurrency(
        variantQaContexts(occurrences, segment),
        FORMAT_CHECK_CONCURRENCY,
        (context) =>
          validateFormat(
            { ...segment, sourcePath: context.sourcePath, maxLength: context.maxLength },
            this.text,
            glossaryTerms?.(segment.id),
            { signal: abort.signal },
          ),
      );
      if (abort.signal.aborted) return;
      runInAction(() => {
        const guideline = this.formatChecks.filter((check) => isGuidelineFormatCheck(check));
        this.formatChecks = mergeGuidelineFormatChecks(mergeFormatChecks(checkGroups), guideline);
      });
    } catch (error) {
      if (abort.signal.aborted || (error as Error)?.name === "AbortError") return;
      runInAction(() => {
        const guideline = this.formatChecks.filter((check) => isGuidelineFormatCheck(check));
        this.formatChecks = mergeGuidelineFormatChecks([], guideline);
      });
    } finally {
      if (this.checkAbort === abort) {
        runInAction(() => {
          this.checkAbort = null;
          this.isCheckingFormat = false;
        });
      }
    }
  }

  private abortGuidelineExplain() {
    this.explainAbort?.abort();
    this.explainAbort = null;
    this.explainingGuidelineCheckId = null;
  }

  async explainGuideline(check: ContentEditorFormatCheck) {
    const runGuidelineExplain = this.group.ports.services?.runGuidelineExplain;
    if (!runGuidelineExplain) return;
    this.abortGuidelineExplain();
    const abort = new AbortController();
    this.explainAbort = abort;
    this.explainingGuidelineCheckId = check.id;
    const text = this.text;
    try {
      const replacements = await runGuidelineExplain(
        { ...this.group.segment, targetLocale: this.group.locale },
        text,
        check,
        { signal: abort.signal },
      );
      if (abort.signal.aborted || this.text !== text) return;
      runInAction(() => {
        this.formatChecks = replaceGuidelineFormatCheck(this.formatChecks, check.id, replacements);
      });
    } catch (error) {
      if (abort.signal.aborted || (error as Error)?.name === "AbortError") return;
      throw error;
    } finally {
      if (this.explainAbort === abort) {
        runInAction(() => {
          this.explainAbort = null;
          if (this.explainingGuidelineCheckId === check.id) {
            this.explainingGuidelineCheckId = null;
          }
        });
      }
    }
  }

  scheduleGuidelineCheck() {
    this.abortGuidelineExplain();
    if (!this.group.ports.services?.runGuidelineCheck) {
      if (this.guidelineTimer) clearTimeout(this.guidelineTimer);
      this.guidelineTimer = null;
      this.guidelineAbort?.abort();
      this.guidelineAbort = null;
      runInAction(() => {
        this.formatChecks = this.formatChecks.filter((check) => !isGuidelineFormatCheck(check));
      });
      return;
    }
    if (this.guidelineTimer) clearTimeout(this.guidelineTimer);
    this.guidelineAbort?.abort();
    this.guidelineAbort = null;
    if (!this.text.trim()) {
      runInAction(() => {
        this.formatChecks = this.formatChecks.filter((check) => !isGuidelineFormatCheck(check));
      });
      return;
    }
    this.guidelineTimer = setTimeout(
      () => void this.runGuidelineCheck(),
      EDITOR_GUIDELINE_CHECK_DEBOUNCE_MS,
    );
  }

  private async runGuidelineCheck() {
    this.guidelineTimer = null;
    const runGuidelineCheck = this.group.ports.services?.runGuidelineCheck;
    if (!runGuidelineCheck) return;
    this.guidelineAbort?.abort();
    const abort = new AbortController();
    this.guidelineAbort = abort;
    const text = this.text;
    try {
      const checks = await runGuidelineCheck(
        { ...this.group.segment, targetLocale: this.group.locale },
        text,
        { signal: abort.signal },
      );
      if (abort.signal.aborted || this.text !== text) return;
      runInAction(() => {
        this.formatChecks = mergeGuidelineFormatChecks(this.formatChecks, checks);
      });
    } catch (error) {
      if (abort.signal.aborted || (error as Error)?.name === "AbortError") return;
    } finally {
      if (this.guidelineAbort === abort) {
        runInAction(() => {
          this.guidelineAbort = null;
        });
      }
    }
  }

  /** Stops pending checks and drops a clean draft; the variant stays usable after `sync`. */
  release() {
    if (this.checkTimer) clearTimeout(this.checkTimer);
    this.checkTimer = null;
    this.checkAbort?.abort();
    this.checkAbort = null;
    if (this.guidelineTimer) clearTimeout(this.guidelineTimer);
    this.guidelineTimer = null;
    this.guidelineAbort?.abort();
    this.guidelineAbort = null;
    this.abortGuidelineExplain();
    this.isCheckingFormat = false;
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
  private heldText: { occurrenceIds: string[]; text: string }[] = [];
  ports: ContentEditorGroupVariantsPorts;

  constructor(input: {
    segment: ContentEditorSegment;
    locale: string;
    projectId: string;
    variants: CatGroupVariant[];
    drafts: MultilingualDrafts;
    ports: ContentEditorGroupVariantsPorts;
  }) {
    this.segment = input.segment;
    this.locale = input.locale;
    this.projectId = input.projectId;
    this.drafts = input.drafts;
    this.ports = input.ports;
    this.canEdit = input.ports.canEdit;
    this.canApprove = input.ports.canApprove !== false;
    this.variants = input.variants.map((variant) => new ContentEditorGroupVariant(this, variant));
    makeAutoObservable<this, "projectId" | "heldText">(
      this,
      {
        segment: false,
        locale: false,
        drafts: false,
        projectId: false,
        ports: false,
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
  get canApplyTextToAll() {
    return (
      this.canEdit &&
      this.allUnlocked.length > 0 &&
      !this.isApplyingToAll &&
      !this.variants.some((variant) => variant.pending)
    );
  }

  setPorts(ports: ContentEditorGroupVariantsPorts) {
    this.ports = ports;
    this.canEdit = ports.canEdit;
    this.canApprove = ports.canApprove !== false;
  }

  /** Reconciles with the server's variants, keeping drafts and checks of unchanged ones. */
  sync(variants: CatGroupVariant[]) {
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
        this.holdText(removed, dirty);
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

  /** Creates drafts (refreshing clean ones from the server text) and checks every variant. */
  attach() {
    for (const variant of this.variants) {
      this.drafts.get(variant.draftKey, variant.variant.text);
      variant.scheduleChecks(0);
    }
    const active =
      (this.focusedVariantId && this.getVariant(this.focusedVariantId)) || this.variants[0];
    active?.scheduleGuidelineCheck();
  }

  release() {
    for (const variant of this.variants) variant.release();
  }

  focus(variantId: string) {
    this.focusedVariantId = variantId;
    this.getVariant(variantId)?.scheduleGuidelineCheck();
  }

  /** Re-runs the active translation's guideline check after the service changes. */
  rescheduleGuidelineCheck() {
    const active =
      (this.focusedVariantId && this.getVariant(this.focusedVariantId)) || this.variants[0];
    active?.scheduleGuidelineCheck();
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
    const remaining: { occurrenceIds: string[]; text: string }[] = [];
    for (const held of this.heldText) {
      const target = this.findVariantForOccurrences(held.occurrenceIds);
      if (target && !target.pending && this.useTextIn(target.id, held.text)) continue;
      if (target?.pending || (!target && !dropMissing)) remaining.push(held);
    }
    this.heldText = remaining;
  }

  private holdText(variant: ContentEditorGroupVariant, text: string) {
    const occurrenceIds = occurrenceIdsOf(variant.variant);
    this.dropHeldOverlapping(occurrenceIds);
    this.heldText.push({ occurrenceIds, text });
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

  async applyTextToAll(text: string) {
    const { saveVariant, saveFailedMessage } = this.ports;
    if (!saveVariant || !text.trim() || !this.canApplyTextToAll) return;
    const occurrences = this.allUnlocked;
    this.isApplyingToAll = true;
    this.applyError = null;
    try {
      await saveVariant({
        segment: this.segment,
        locale: this.locale,
        occurrences,
        text,
        approve: false,
        formatChecks: this.variants.flatMap((variant) => variant.formatChecks),
      });
      runInAction(() => {
        this.reconcileUnlockedDrafts(text);
      });
    } catch (error) {
      runInAction(() => {
        this.applyError = errorMessage(error, saveFailedMessage);
      });
    } finally {
      runInAction(() => {
        this.isApplyingToAll = false;
      });
      this.flushHeldText();
    }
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

function registryKey(segmentId: string, locale: string) {
  return JSON.stringify([segmentId, locale]);
}

/**
 * Mounted variant groups, so workspace actions such as "Use" on a translation memory match
 * reach the translation the user is editing instead of the row's single target.
 */
export class ContentEditorGroupVariantsRegistry {
  private readonly groups = observable.map<string, ContentEditorGroupVariants>([], {
    deep: false,
  });
  private readonly expected = observable.set<string>();
  private readonly heldText = observable.map<string, string>();
  services: ContentEditorGroupVariantsServices = {};

  constructor() {
    makeAutoObservable(this, { services: false }, { autoBind: true });
  }

  setServices(services: ContentEditorGroupVariantsServices) {
    const previous = this.services.runGuidelineCheck;
    this.services = services;
    for (const group of this.groups.values()) {
      group.ports = {
        ...group.ports,
        services: {
          ...group.ports.services,
          runGuidelineCheck: services.runGuidelineCheck,
          runGuidelineExplain: services.runGuidelineExplain,
        },
      };
    }
    if (previous !== services.runGuidelineCheck) {
      for (const group of this.groups.values()) {
        group.rescheduleGuidelineCheck();
      }
    }
  }

  /** Mounted groups unregister themselves on unmount; only text held for them is file-scoped. */
  resetForFileScope() {
    this.heldText.clear();
  }

  /** The single-target editor is hidden while this row's variant editors load or stay mounted. */
  expect(segmentId: string, locale: string) {
    const key = registryKey(segmentId, locale);
    this.expected.add(key);
    return () => {
      this.expected.delete(key);
    };
  }

  takeHeldText(segmentId: string, locale: string) {
    const key = registryKey(segmentId, locale);
    const text = this.heldText.get(key);
    this.heldText.delete(key);
    return text;
  }

  dropHeld(segmentId: string, locale: string) {
    this.heldText.delete(registryKey(segmentId, locale));
  }

  /**
   * Puts text in the translation being edited. Returns true when the single-target draft
   * must not receive it: a group is mounted, or variant editors are expected and the text
   * is held until they register.
   */
  routeText(segmentId: string, locale: string, text: string) {
    const key = registryKey(segmentId, locale);
    const group = this.groups.get(key);
    if (group) {
      group.useText(text);
      return true;
    }
    if (this.expected.has(key)) {
      this.heldText.set(key, text);
      return true;
    }
    return false;
  }

  register(group: ContentEditorGroupVariants) {
    const key = registryKey(group.segment.id, group.locale);
    this.groups.set(key, group);
    const held = this.heldText.get(key);
    if (held) {
      this.heldText.delete(key);
      group.useText(held);
    }
    return () => {
      if (this.groups.get(key) === group) this.unregister(key);
    };
  }

  private unregister(key: string) {
    this.groups.delete(key);
  }

  get(segmentId: string, locale: string) {
    return this.groups.get(registryKey(segmentId, locale)) ?? null;
  }
}
