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

import {
  applyQaFindingFocus,
  DEFAULT_QA_STATUS_FILTER,
  emptyQaFindingFilters,
  hasQaFindingFilters,
  QA_FILTER_ALL,
  type QaFindingFilterState,
  type QaFindingFocus,
} from "@/components/qa/qa-filters-store";
import { QaSearchStore } from "@/components/qa/qa-search-store";
import {
  DEFAULT_QA_POLICY,
  normalizeQaLocale,
  type QaCheckLevel,
  type QaCheckPolicy,
} from "@/lib/qa/qa-policy";
import type { MqmSeverity, QaScoringPolicy } from "@/lib/qa/qa-scoring";
import type { TranslationQaCheckType } from "@/lib/qa/types";

export type QaCadence = "off" | "daily";
export type QaSettingsTab = "checks" | "score" | "schedule";
/** A check's level as the settings show it: off, warning, or blocking (`error`). */
export type QaCheckLevelChoice = "off" | "warning" | "error";

function levelFromChoice(choice: QaCheckLevelChoice, fallback: QaCheckLevel): QaCheckLevel {
  return choice === "off"
    ? { enabled: false, severity: fallback.severity }
    : { enabled: true, severity: choice };
}

export class QaProjectUiStore {
  readonly organizationSlug: string;
  readonly projectId: string;
  readonly search = new QaSearchStore();
  locale = QA_FILTER_ALL;
  checkType = QA_FILTER_ALL;
  severity = QA_FILTER_ALL;
  status = DEFAULT_QA_STATUS_FILTER;
  selectedRunId: string | null = null;
  settingsOpen = false;
  settingsTab: QaSettingsTab = "checks";
  /** The check the settings were opened for, from a finding. */
  settingsCheck: string | null = null;
  draftCadence: QaCadence | null = null;
  draftPolicy: QaCheckPolicy | null = null;
  draftScoring: QaScoringPolicy | null = null;

  constructor(organizationSlug: string, projectId: string) {
    this.organizationSlug = organizationSlug;
    this.projectId = projectId;
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get isFiltered() {
    return hasQaFindingFilters(this) || this.search.text !== "";
  }

  get hasSettingsDraft() {
    return this.draftCadence !== null || this.draftPolicy !== null || this.draftScoring !== null;
  }

  setFilter(key: keyof QaFindingFilterState, value: string) {
    this[key] = value;
  }

  setLocale(locale: string) {
    this.locale = locale;
  }

  setCheckType(checkType: string) {
    this.checkType = checkType;
  }

  setSeverity(severity: string) {
    this.severity = severity;
  }

  setStatus(status: string) {
    this.status = status;
  }

  showFindingsFor(filter: QaFindingFocus) {
    applyQaFindingFocus(this, filter);
  }

  clearFindingFilters() {
    const empty = emptyQaFindingFilters();
    this.locale = empty.locale;
    this.checkType = empty.checkType;
    this.severity = empty.severity;
    this.status = empty.status;
    this.search.clear();
  }

  selectLatestRun() {
    this.selectedRunId = null;
  }

  /** Keeps filters so the same slice can be compared across scans. */
  selectRun(runId: string, latestRunId?: string) {
    this.selectedRunId = runId === latestRunId ? null : runId;
  }

  resetAfterScanStart() {
    this.selectedRunId = null;
  }

  openSettings(check: string | null = null) {
    this.settingsOpen = true;
    this.settingsCheck = check;
    this.settingsTab = "checks";
  }

  /** Closing without saving discards unsaved setting changes. */
  closeSettings() {
    this.settingsOpen = false;
    this.settingsCheck = null;
    this.settingsTab = "checks";
    this.clearSettingsDraft();
  }

  setSettingsTab(tab: QaSettingsTab) {
    this.settingsTab = tab;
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

  setCheckLevel(
    currentPolicy: QaCheckPolicy,
    check: TranslationQaCheckType,
    choice: QaCheckLevelChoice,
  ) {
    this.updateRule(currentPolicy, check, levelFromChoice(choice, currentPolicy[check]));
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

  resetChecksToDefaults() {
    this.draftPolicy = structuredClone(DEFAULT_QA_POLICY);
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

  clearSettingsDraft() {
    this.draftCadence = null;
    this.draftPolicy = null;
    this.draftScoring = null;
  }
}
