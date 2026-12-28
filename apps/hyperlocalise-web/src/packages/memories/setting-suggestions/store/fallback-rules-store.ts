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

import type { MemoryLocaleFallback } from "../memory-settings";

/** go-svc takes at most this many (`memoryMaxLocaleFallbacks`). */
export const MAX_FALLBACK_RULES = 50;

export type FallbackRule = MemoryLocaleFallback & {
  /** Names the row on the page. It is not saved. */
  key: number;
};

export type FallbackProblem = "incomplete" | "same" | "duplicate";

/**
 * The fallback rules of a memory on a page that saves each as soon as it is right. They are saved
 * as one list, so a rule with a problem goes along as it was last saved, or not at all.
 */
export class FallbackRulesStore {
  rules: FallbackRule[];
  private saved: FallbackRule[];
  private nextKey = 0;

  constructor(saved: MemoryLocaleFallback[]) {
    this.saved = saved.map((rule) => ({ ...rule, key: this.nextKey++ }));
    this.rules = this.saved.map(copyOf);
    makeAutoObservable(this, {}, { autoBind: true });
  }

  addRule() {
    this.rules.push({ key: this.nextKey++, locales: [], fallbackLocale: "", enabled: true });
  }

  updateRule(key: number, change: Partial<MemoryLocaleFallback>) {
    const rule = this.find(key);
    if (rule) Object.assign(rule, change);
  }

  removeRule(key: number) {
    this.rules = this.rules.filter((rule) => rule.key !== key);
  }

  /** Puts a rule in its place, whether or not it is still there. */
  putRule(rule: FallbackRule, index: number) {
    const last = this.rules.findIndex(({ key }) => key === rule.key);
    this.rules.splice(last < 0 ? index : last, last < 0 ? 0 : 1, copyOf(rule));
  }

  find(key: number) {
    return this.rules.find((rule) => rule.key === key);
  }

  savedRule(key: number) {
    return this.saved.find((rule) => rule.key === key);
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

  /** The list as it can be saved now. */
  get ready(): FallbackRule[] {
    const right = this.rules.filter((rule) => this.problem(rule) === null);
    const taken = new Set(right.flatMap((rule) => rule.locales));
    return this.rules.flatMap((rule) => {
      if (right.includes(rule)) return [copyOf(rule)];
      const saved = this.savedRule(rule.key);
      // A language can be in one rule only, and a right one may have taken it over.
      const locales = saved?.locales.filter((locale) => !taken.has(locale)) ?? [];
      return saved && locales.length > 0 ? [{ ...copyOf(saved), locales }] : [];
    });
  }

  get hasChangesToSave() {
    const { ready } = this;
    return (
      ready.length !== this.saved.length ||
      ready.some((rule, index) => !isSameRule(rule, this.saved[index]))
    );
  }

  /** Whether something would be lost. A new rule with nothing in it isn't. */
  get isDirty() {
    return (
      this.hasChangesToSave ||
      this.rules.some((rule) => {
        const saved = this.savedRule(rule.key);
        return saved
          ? !isSameRule(rule, saved)
          : rule.locales.length > 0 || rule.fallbackLocale !== "";
      })
    );
  }

  /** Says that this list is saved. */
  storeSaved(rules: FallbackRule[]) {
    this.saved = rules.map(copyOf);
  }
}

export function copyOf(rule: FallbackRule): FallbackRule {
  return { ...rule, locales: [...rule.locales] };
}

function isSameRule(left: FallbackRule, right: FallbackRule | undefined) {
  return (
    right !== undefined &&
    left.key === right.key &&
    left.enabled === right.enabled &&
    left.fallbackLocale === right.fallbackLocale &&
    left.locales.length === right.locales.length &&
    left.locales.every((locale, position) => locale === right.locales[position])
  );
}
