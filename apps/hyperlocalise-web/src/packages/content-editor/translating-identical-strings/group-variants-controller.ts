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
import type { StringCopy, CopiesTranslation } from "./string-copies";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import type {
  ContentEditorFormatCheck,
  ContentEditorGlossaryTerm,
  ContentEditorSegment,
} from "@/packages/strings/describing-strings/string-types";
import { EDITOR_GUIDELINE_CHECK_DEBOUNCE_MS } from "@/packages/content-editor/showing-checks/guideline-check-rules";

import type { MultilingualDrafts } from "@/packages/content-editor/keeping-drafts/drafts-store";
import { saveMultilingualDraft } from "@/packages/content-editor/keeping-drafts/save-draft";
import {
  ContentEditorGroupVariants,
  occurrenceMaxLength,
  type ContentEditorGroupVariant,
  type ContentEditorGroupVariantAction,
  type ContentEditorGroupVariantsPermissions,
} from "./group-variants-store";

const FORMAT_CHECK_DELAY_MS = 300;
const FORMAT_CHECK_CONCURRENCY = 3;

export type ContentEditorGroupVariantSaveInput = {
  /** The grouped queue row. */
  segment: ContentEditorSegment;
  locale: string;
  /** Unlocked occurrences to write; other occurrences keep their translation. */
  occurrences: StringCopy[];
  text: string;
  approve: boolean;
  /** Every text the person was shown for `occurrences`: the server refuses to replace another. */
  seenTexts: readonly string[];
  /** Checks already shown for this translation, including guideline findings. */
  formatChecks?: readonly ContentEditorFormatCheck[];
};

/** A save refused because one of the strings holds a text the person had not been shown. */
export class ContentEditorOtherTextError extends Error {
  override readonly name = "ContentEditorOtherTextError";
  constructor(
    message: string,
    /** The message says what it is. */
    readonly theirs: string,
  ) {
    super(message);
  }
}

type CheckOptions = { signal?: AbortSignal };

/** The checks that the app can run. A check that is missing is not made. */
export type ContentEditorGroupVariantsServices = {
  validateFormat?: (
    segment: ContentEditorSegment,
    value: string,
    glossaryTerms?: ContentEditorGlossaryTerm[],
    options?: CheckOptions,
  ) => Promise<ContentEditorFormatCheck[]>;
  runGuidelineCheck?: (
    segment: ContentEditorSegment,
    value: string,
    options?: CheckOptions,
  ) => Promise<ContentEditorFormatCheck[]>;
  runGuidelineExplain?: (
    segment: ContentEditorSegment,
    value: string,
    check: ContentEditorFormatCheck,
    options?: CheckOptions,
  ) => Promise<ContentEditorFormatCheck[]>;
  glossaryTerms?: (segmentId: string) => ContentEditorGlossaryTerm[];
};

export type ContentEditorGroupVariantsPorts = ContentEditorGroupVariantsPermissions & {
  saveVariant?: (input: ContentEditorGroupVariantSaveInput) => Promise<void>;
  saveFailedMessage: string;
};

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function variantQaContexts(occurrences: StringCopy[], fallback: ContentEditorSegment) {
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

function isAbortError(error: unknown) {
  return (error as Error | undefined)?.name === "AbortError";
}

/** One kind of request for one translation: starting or scheduling it cancels the one before. */
class LatestRequest {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private abort: AbortController | null = null;

  schedule(run: () => void, delayMs: number) {
    this.cancel();
    this.timer = setTimeout(run, delayMs);
  }

  /** The signal is aborted as soon as another request takes over, so its answer is stale. */
  start() {
    this.cancel();
    this.abort = new AbortController();
    return this.abort.signal;
  }

  cancel() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.abort?.abort();
    this.abort = null;
  }
}

class VariantRequests {
  readonly format = new LatestRequest();
  readonly guideline = new LatestRequest();
  readonly explain = new LatestRequest();

  cancelAll() {
    this.format.cancel();
    this.guideline.cancel();
    this.explain.cancel();
  }
}

/**
 * Saves and checks the translations of one grouped row in one locale. It owns the row's
 * {@link ContentEditorGroupVariants} and lives as long as the row's variant list is on screen.
 */
export class ContentEditorGroupVariantsController {
  readonly store: ContentEditorGroupVariants;
  private ports: ContentEditorGroupVariantsPorts;
  private readonly services: () => ContentEditorGroupVariantsServices;
  private readonly requests = new Map<ContentEditorGroupVariant, VariantRequests>();
  private attached = false;

  constructor(input: {
    segment: ContentEditorSegment;
    locale: string;
    projectId: string;
    variants: CopiesTranslation[];
    drafts: MultilingualDrafts;
    ports: ContentEditorGroupVariantsPorts;
    /** Read when a check runs, so it always uses the workspace's current services. */
    services?: () => ContentEditorGroupVariantsServices;
  }) {
    this.ports = input.ports;
    this.services = input.services ?? (() => ({}));
    this.store = new ContentEditorGroupVariants({
      segment: input.segment,
      locale: input.locale,
      projectId: input.projectId,
      variants: input.variants,
      drafts: input.drafts,
      permissions: input.ports,
      onTextEdited: (variant) => {
        // `attach` checks everything, so edits made before it need no check of their own.
        if (!this.attached) return;
        this.scheduleFormatCheck(variant);
        this.scheduleGuidelineCheck(variant);
      },
    });
  }

  configure(ports: ContentEditorGroupVariantsPorts) {
    this.ports = ports;
    this.store.setPermissions(ports);
  }

  /** Takes the server's variants, and stops the checks of those that are gone. */
  sync(variants: CopiesTranslation[]) {
    this.store.sync(variants);
    const current = new Set(this.store.variants);
    for (const [variant, requests] of this.requests) {
      if (current.has(variant)) continue;
      requests.cancelAll();
      this.requests.delete(variant);
    }
  }

  /** Opens the drafts and checks every translation. */
  attach() {
    this.attached = true;
    this.store.openDrafts();
    for (const variant of this.store.variants) this.scheduleFormatCheck(variant, 0);
    this.scheduleActiveGuidelineCheck();
  }

  /** Stops every check. The row can be attached again. */
  release() {
    this.attached = false;
    for (const requests of this.requests.values()) requests.cancelAll();
    this.requests.clear();
    this.store.release();
  }

  focus(variant: ContentEditorGroupVariant) {
    this.store.focus(variant.id);
    this.scheduleGuidelineCheck(variant);
  }

  saveDraft(variant: ContentEditorGroupVariant) {
    return variant.canSave ? this.save(variant, "save") : Promise.resolve();
  }

  approve(variant: ContentEditorGroupVariant) {
    return variant.canApprove ? this.save(variant, "approve") : Promise.resolve();
  }

  applyToAll(variant: ContentEditorGroupVariant) {
    return variant.canApplyToAll ? this.save(variant, "all") : Promise.resolve();
  }

  /** Writes text that is not in any translation yet, such as a suggestion, to every string. */
  async applyTextToAll(text: string) {
    const { store } = this;
    const { saveVariant, saveFailedMessage } = this.ports;
    if (!saveVariant || !text.trim() || !store.canApplyTextToAll) return;
    store.startApplyingText();
    try {
      await saveVariant({
        segment: store.segment,
        locale: store.locale,
        occurrences: store.allUnlocked,
        text,
        approve: false,
        seenTexts: store.seenTexts,
        formatChecks: store.variants.flatMap((variant) => variant.formatChecks),
      });
      store.reconcileUnlockedDrafts(text);
      store.finishApplyingText();
    } catch (error) {
      store.finishApplyingText(errorMessage(error, saveFailedMessage));
    }
    store.flushHeldText();
  }

  private async save(variant: ContentEditorGroupVariant, action: ContentEditorGroupVariantAction) {
    const { store } = this;
    const { saveVariant, saveFailedMessage } = this.ports;
    const occurrences = action === "all" ? store.allUnlocked : variant.unlocked;
    if (!saveVariant || occurrences.length === 0) return;
    variant.startAction(action);
    const write = async (text: string) => {
      try {
        await saveVariant({
          segment: store.segment,
          locale: store.locale,
          occurrences,
          text,
          approve: action === "approve",
          seenTexts: action === "all" ? store.seenTexts : variant.seenTexts,
          formatChecks: variant.formatChecks,
        });
      } catch (error) {
        // The message under the field quotes this text, so saving again may replace it.
        if (error instanceof ContentEditorOtherTextError) variant.showTexts([error.theirs]);
        throw error;
      }
    };
    const draft = variant.draft;
    try {
      if (!draft || variant.text === variant.savedText) await write(variant.text);
      else {
        await saveMultilingualDraft(draft, write);
        if (draft.error !== null) throw new Error(draft.error);
      }
      if (action === "all") store.reconcileUnlockedDrafts(variant.text, variant);
      variant.finishAction();
    } catch (error) {
      variant.finishAction(errorMessage(error, saveFailedMessage));
    }
    store.flushHeldText();
  }

  private requestsFor(variant: ContentEditorGroupVariant) {
    let requests = this.requests.get(variant);
    if (!requests) {
      requests = new VariantRequests();
      this.requests.set(variant, requests);
    }
    return requests;
  }

  private scheduleFormatCheck(variant: ContentEditorGroupVariant, delayMs = FORMAT_CHECK_DELAY_MS) {
    if (!this.services().validateFormat) return;
    variant.startFormatCheck();
    this.requestsFor(variant).format.schedule(() => void this.checkFormat(variant), delayMs);
  }

  private async checkFormat(variant: ContentEditorGroupVariant) {
    const { validateFormat, glossaryTerms } = this.services();
    if (!validateFormat) {
      variant.finishFormatCheck();
      return;
    }
    const signal = this.requestsFor(variant).format.start();
    const { segment } = this.store;
    const occurrences =
      variant.unlocked.length > 0 ? variant.unlocked : variant.variant.occurrences;
    try {
      const checkGroups = await mapWithConcurrency(
        variantQaContexts(occurrences, segment),
        FORMAT_CHECK_CONCURRENCY,
        (context) =>
          validateFormat(
            { ...segment, sourcePath: context.sourcePath, maxLength: context.maxLength },
            variant.text,
            glossaryTerms?.(segment.id),
            { signal },
          ),
      );
      if (!signal.aborted) variant.finishFormatCheck(mergeFormatChecks(checkGroups));
    } catch (error) {
      if (!signal.aborted) variant.finishFormatCheck(isAbortError(error) ? undefined : []);
    }
  }

  /** Checks the active translation again, for example after the service changes. */
  scheduleActiveGuidelineCheck() {
    const active = this.store.activeVariant;
    if (active) this.scheduleGuidelineCheck(active);
  }

  private scheduleGuidelineCheck(variant: ContentEditorGroupVariant) {
    const { explain, guideline } = this.requestsFor(variant);
    explain.cancel();
    variant.stopExplaining();
    if (!this.services().runGuidelineCheck || !variant.hasText) {
      guideline.cancel();
      variant.clearGuidelineChecks();
      return;
    }
    guideline.schedule(() => void this.checkGuideline(variant), EDITOR_GUIDELINE_CHECK_DEBOUNCE_MS);
  }

  private async checkGuideline(variant: ContentEditorGroupVariant) {
    const { runGuidelineCheck } = this.services();
    if (!runGuidelineCheck) return;
    const signal = this.requestsFor(variant).guideline.start();
    const text = variant.text;
    try {
      const checks = await runGuidelineCheck(this.localeSegment, text, { signal });
      if (!signal.aborted && variant.text === text) variant.setGuidelineChecks(checks);
    } catch {
      // A background check that fails leaves what is shown.
    }
  }

  async explainGuideline(variant: ContentEditorGroupVariant, check: ContentEditorFormatCheck) {
    const { runGuidelineExplain } = this.services();
    if (!runGuidelineExplain) return;
    const signal = this.requestsFor(variant).explain.start();
    variant.startExplaining(check.id);
    const text = variant.text;
    try {
      const replacements = await runGuidelineExplain(this.localeSegment, text, check, { signal });
      if (signal.aborted) return;
      variant.finishExplaining(check.id, variant.text === text ? replacements : undefined);
    } catch (error) {
      if (signal.aborted) return;
      variant.stopExplaining();
      if (!isAbortError(error)) throw error;
    }
  }

  private get localeSegment(): ContentEditorSegment {
    return { ...this.store.segment, targetLocale: this.store.locale };
  }
}
