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
import { makeAutoObservable } from "mobx";

import type {
  MemoryLocaleFallback,
  MemoryProvenanceVisibility,
  MemorySettings,
} from "../memory-settings";

export const MIN_SUGGESTION_SCORE = 50;
export const MAX_SUGGESTION_SCORE = 100;
export const MAX_DRAFT_PENALTY = 50;
/** go-svc takes at most this many (`memoryMaxLocaleFallbacks`). */
export const MAX_FALLBACK_RULES = 50;

export type FallbackRule = MemoryLocaleFallback & {
  /** Names the row on the page. It is not saved. */
  key: number;
};

export type FallbackProblem = "incomplete" | "same" | "duplicate";

/** The number typed, or null when it is not a whole number in the range. */
function wholeNumber(text: string, min: number, max: number) {
  const value = Number(text);
  return text.trim() !== "" && Number.isInteger(value) && value >= min && value <= max
    ? value
    : null;
}

/** The unsaved settings of a memory. Nothing is written until Save. */
export class MemorySettingsStore {
  minScoreText = "";
  draftPenaltyText = "";
  autoAddFromProjects = true;
  provenanceVisibility: MemoryProvenanceVisibility = "workspace";
  rules: FallbackRule[] = [];
  /** Unfinished rules are only pointed out once the person tried to save. */
  triedToSave = false;
  private saved: MemorySettings;
  private nextKey = 0;

  constructor(settings: MemorySettings) {
    this.saved = settings;
    makeAutoObservable(this, {}, { autoBind: true });
    this.reset(settings);
  }

  /** Starts again from the saved settings. */
  reset(settings: MemorySettings) {
    this.saved = settings;
    this.minScoreText = String(settings.suggestionMinScore);
    this.draftPenaltyText = String(settings.draftPenalty);
    this.autoAddFromProjects = settings.autoAddFromProjects;
    this.provenanceVisibility = settings.provenanceVisibility;
    this.rules = settings.localeFallbacks.map((rule) => ({ ...rule, key: this.nextKey++ }));
    this.triedToSave = false;
  }

  get minScore() {
    return wholeNumber(this.minScoreText, MIN_SUGGESTION_SCORE, MAX_SUGGESTION_SCORE);
  }

  get draftPenalty() {
    return wholeNumber(this.draftPenaltyText, 0, MAX_DRAFT_PENALTY);
  }

  setMinScoreText(text: string) {
    this.minScoreText = text;
  }

  setDraftPenaltyText(text: string) {
    this.draftPenaltyText = text;
  }

  setAutoAddFromProjects(on: boolean) {
    this.autoAddFromProjects = on;
  }

  setProvenanceVisibility(visibility: MemoryProvenanceVisibility) {
    this.provenanceVisibility = visibility;
  }

  addRule() {
    this.rules.push({ key: this.nextKey++, locales: [], fallbackLocale: "", enabled: true });
    this.triedToSave = false;
  }

  updateRule(key: number, change: Partial<MemoryLocaleFallback>) {
    const rule = this.rules.find((item) => item.key === key);
    if (rule) Object.assign(rule, change);
  }

  removeRule(key: number) {
    this.rules = this.rules.filter((rule) => rule.key !== key);
  }

  problem(rule: FallbackRule): FallbackProblem | null {
    if (rule.locales.length === 0 || !rule.fallbackLocale) return "incomplete";
    if (rule.locales.includes(rule.fallbackLocale)) return "same";
    const usedElsewhere = this.rules.some(
      (other) =>
        other.key !== rule.key && other.locales.some((locale) => rule.locales.includes(locale)),
    );
    return usedElsewhere ? "duplicate" : null;
  }

  get isValid() {
    return (
      this.minScore !== null &&
      this.draftPenalty !== null &&
      this.rules.every((rule) => this.problem(rule) === null)
    );
  }

  /** Only what changed, so another person's change to another setting is kept. */
  get changes(): Partial<MemorySettings> {
    const localeFallbacks = this.rules.map(({ locales, fallbackLocale, enabled }) => ({
      locales: [...locales],
      fallbackLocale,
      enabled,
    }));
    return {
      ...(this.minScoreText === String(this.saved.suggestionMinScore)
        ? {}
        : { suggestionMinScore: this.minScore ?? undefined }),
      ...(this.draftPenaltyText === String(this.saved.draftPenalty)
        ? {}
        : { draftPenalty: this.draftPenalty ?? undefined }),
      ...(this.autoAddFromProjects === this.saved.autoAddFromProjects
        ? {}
        : { autoAddFromProjects: this.autoAddFromProjects }),
      ...(this.provenanceVisibility === this.saved.provenanceVisibility
        ? {}
        : { provenanceVisibility: this.provenanceVisibility }),
      ...(sameRules(localeFallbacks, this.saved.localeFallbacks) ? {} : { localeFallbacks }),
    };
  }

  get isDirty() {
    return Object.keys(this.changes).length > 0;
  }

  /** Whether the settings can be sent. If not, the page starts to say what is missing. */
  readyToSave() {
    this.triedToSave = true;
    return this.isValid;
  }
}

function sameRules(left: MemoryLocaleFallback[], right: MemoryLocaleFallback[]) {
  return (
    left.length === right.length &&
    left.every((rule, index) => {
      const other = right[index]!;
      return (
        rule.enabled === other.enabled &&
        rule.fallbackLocale === other.fallbackLocale &&
        rule.locales.length === other.locales.length &&
        rule.locales.every((locale, position) => locale === other.locales[position])
      );
    })
  );
}
