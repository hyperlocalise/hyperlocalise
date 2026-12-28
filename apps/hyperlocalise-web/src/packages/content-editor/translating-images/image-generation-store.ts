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
import { makeAutoObservable, observable } from "mobx";

export type ContentEditorImageGenerationStatus = "running" | "failed";

export type ContentEditorImageGenerationFailure = {
  aiCreditExhausted: boolean;
  imageChanged?: boolean;
};

function contentEditorImageGenerationKey(segmentId: string, locale: string) {
  return JSON.stringify([segmentId, locale]);
}

/** One generation attempt for a segment image in one target locale. */
export class ContentEditorImageGeneration {
  status: ContentEditorImageGenerationStatus = "running";
  /** The attempt was refused because the workspace's AI credit is used up. */
  aiCreditExhausted = false;
  /** The edit was refused because someone saved a newer image meanwhile. */
  imageChanged = false;
  readonly startedAt = Date.now();

  constructor(
    readonly segmentId: string,
    readonly locale: string,
  ) {
    makeAutoObservable(
      this,
      { segmentId: false, locale: false, startedAt: false },
      { autoBind: true },
    );
  }

  get isRunning() {
    return this.status === "running";
  }

  fail({ aiCreditExhausted, imageChanged = false }: ContentEditorImageGenerationFailure) {
    this.status = "failed";
    this.aiCreditExhausted = aiCreditExhausted;
    this.imageChanged = imageChanged;
  }
}

/**
 * Per-locale image generation progress for the multilingual gallery.
 * Lives on the workspace so switching File ↔ Multilingual does not drop in-flight work.
 * {@link ContentEditorImageGenerationController} runs the requests.
 *
 * Only the current attempt for a segment and locale may settle: once an attempt is
 * cleared or replaced, its late success or failure is ignored.
 */
export class ContentEditorImageGenerationStore {
  readonly #generations = observable.map<string, ContentEditorImageGeneration>({}, { deep: false });

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get(segmentId: string, locale: string) {
    return this.#generations.get(contentEditorImageGenerationKey(segmentId, locale));
  }

  get runningCount() {
    let count = 0;
    for (const generation of this.#generations.values()) {
      if (generation.isRunning) {
        count += 1;
      }
    }
    return count;
  }

  /** Starts an attempt, or returns null when this segment and locale already has one running. */
  start(segmentId: string, locale: string) {
    if (this.get(segmentId, locale)?.isRunning) {
      return null;
    }
    const generation = new ContentEditorImageGeneration(segmentId, locale);
    this.#generations.set(contentEditorImageGenerationKey(segmentId, locale), generation);
    return generation;
  }

  finish(generation: ContentEditorImageGeneration) {
    if (this.isCurrent(generation)) {
      this.#generations.delete(
        contentEditorImageGenerationKey(generation.segmentId, generation.locale),
      );
    }
  }

  fail(generation: ContentEditorImageGeneration, failure: ContentEditorImageGenerationFailure) {
    if (this.isCurrent(generation)) {
      generation.fail(failure);
    }
  }

  /** Drops all progress, including failures. */
  clear() {
    this.#generations.clear();
  }

  resetForFileScope() {
    this.clear();
  }

  private isCurrent(generation: ContentEditorImageGeneration) {
    return this.get(generation.segmentId, generation.locale) === generation;
  }
}
