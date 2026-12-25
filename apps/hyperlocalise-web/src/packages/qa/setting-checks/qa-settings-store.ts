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

import type { TranslationQaCheckType } from "./qa-check";
import {
  DEFAULT_QA_POLICY,
  normalizeQaLocale,
  type QaCheckLevel,
  type QaCheckPolicy,
  type QaCustomCheck,
} from "./qa-policy";
import type { MqmSeverity, QaScoringPolicy } from "./qa-scoring";
import type { QaCadence } from "./qa-settings";

export type QaSettingsTab = "checks" | "score";
/** A check's level as the settings show it: off, warning, or blocking (`error`). */
export type QaCheckLevelChoice = "off" | "warning" | "error";

function levelFromChoice(choice: QaCheckLevelChoice, fallback: QaCheckLevel): QaCheckLevel {
  return choice === "off"
    ? { enabled: false, severity: fallback.severity }
    : { enabled: true, severity: choice };
}

/** Whether the QA settings are open, and what people changed there but didn't save. */
export class QaSettingsStore {
  isOpen = false;
  tab: QaSettingsTab = "checks";
  /** The check the settings were opened for, from a finding. */
  check: string | null = null;
  draftCadence: QaCadence | null = null;
  draftPolicy: QaCheckPolicy | null = null;
  draftScoring: QaScoringPolicy | null = null;
  /** The custom check in the open form. It joins `draftPolicy` when it is applied. */
  customCheckDraft: QaCustomCheck | null = null;

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get hasDraft() {
    return this.draftCadence !== null || this.draftPolicy !== null || this.draftScoring !== null;
  }

  open(check: string | null = null) {
    this.isOpen = true;
    this.check = check;
    this.tab = "checks";
  }

  /** Closing without saving discards unsaved setting changes. */
  close() {
    this.isOpen = false;
    this.check = null;
    this.tab = "checks";
    this.clearDraft();
  }

  setTab(tab: QaSettingsTab) {
    this.tab = tab;
  }

  setDraftCadence(cadence: QaCadence) {
    this.draftCadence = cadence;
  }

  updateRule(
    currentPolicy: QaCheckPolicy,
    check: TranslationQaCheckType,
    change: Partial<QaCheckPolicy[TranslationQaCheckType]>,
  ) {
    this.draftPolicy = {
      ...currentPolicy,
      [check]: { ...currentPolicy[check], ...change },
    };
  }

  /** `mustFix` is blocking that translators can't dismiss, so `error` lets them again. */
  setCheckLevel(
    currentPolicy: QaCheckPolicy,
    check: TranslationQaCheckType,
    choice: QaCheckLevelChoice | "mustFix",
  ) {
    const mustFix = choice === "mustFix";
    this.updateRule(currentPolicy, check, {
      ...levelFromChoice(mustFix ? "error" : choice, currentPolicy[check]),
      ...(mustFix || choice === "error" ? { dismissible: !mustFix } : null),
    });
  }

  setCheckDismissible(
    currentPolicy: QaCheckPolicy,
    check: TranslationQaCheckType,
    dismissible: boolean,
  ) {
    this.updateRule(currentPolicy, check, { dismissible });
  }

  /** `null` puts the locale back on the check's own level. */
  setLocaleLevel(
    currentPolicy: QaCheckPolicy,
    check: TranslationQaCheckType,
    locale: string,
    choice: QaCheckLevelChoice | null,
  ) {
    const setting = currentPolicy[check];
    const key = normalizeQaLocale(locale);
    const locales = { ...setting.locales };
    if (choice === null) {
      delete locales[key];
    } else {
      locales[key] = levelFromChoice(choice, locales[key] ?? setting);
    }
    const { locales: _previous, ...rest } = setting;
    this.draftPolicy = {
      ...currentPolicy,
      [check]: Object.keys(locales).length > 0 ? { ...rest, locales } : rest,
    };
  }

  /** Puts every level back. The project's own rules stay: they have no default. */
  resetChecksToDefaults(currentPolicy: QaCheckPolicy) {
    const { rules } = currentPolicy.custom_check;
    const defaults = structuredClone(DEFAULT_QA_POLICY);
    this.draftPolicy = rules
      ? { ...defaults, custom_check: { ...defaults.custom_check, rules } }
      : defaults;
  }

  addCustomCheck() {
    this.customCheckDraft = { id: crypto.randomUUID(), name: "", kind: "forbidden", pattern: "" };
  }

  editCustomCheck(rule: QaCustomCheck) {
    this.customCheckDraft = { ...rule };
  }

  updateCustomCheck(change: Partial<Omit<QaCustomCheck, "id">>) {
    if (!this.customCheckDraft) return;
    this.customCheckDraft = { ...this.customCheckDraft, ...change };
  }

  cancelCustomCheck() {
    this.customCheckDraft = null;
  }

  /** Adds the open custom check to the unsaved settings, or replaces the one it edits. */
  applyCustomCheck(currentPolicy: QaCheckPolicy) {
    const draft = this.customCheckDraft;
    if (!draft) return;
    const rule = { ...draft, name: draft.name.trim() };
    const rules = currentPolicy.custom_check.rules ?? [];
    this.updateRule(currentPolicy, "custom_check", {
      rules: rules.some((entry) => entry.id === rule.id)
        ? rules.map((entry) => (entry.id === rule.id ? rule : entry))
        : [...rules, rule],
    });
    this.customCheckDraft = null;
  }

  /** An empty list stays in the policy: it tells go-svc to delete the saved rules. */
  removeCustomCheck(currentPolicy: QaCheckPolicy, id: string) {
    this.updateRule(currentPolicy, "custom_check", {
      rules: (currentPolicy.custom_check.rules ?? []).filter((rule) => rule.id !== id),
    });
  }

  updateScoring(currentScoring: QaScoringPolicy, change: Partial<QaScoringPolicy>) {
    this.draftScoring = { ...currentScoring, ...change };
  }

  /** `null` puts the check back on its QA severity (warning → minor, error → major). */
  updatePenalty(
    currentScoring: QaScoringPolicy,
    check: TranslationQaCheckType,
    penalty: MqmSeverity | null,
  ) {
    const penalties = { ...currentScoring.penalties };
    if (penalty) {
      penalties[check] = penalty;
    } else {
      delete penalties[check];
    }
    this.draftScoring = { ...currentScoring, penalties };
  }

  clearDraft() {
    this.draftCadence = null;
    this.draftPolicy = null;
    this.draftScoring = null;
    this.customCheckDraft = null;
  }
}
