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
import { describe, expect, it } from "vite-plus/test";

import { QA_FILTER_ALL } from "@/components/qa/qa-filters-store";
import { DEFAULT_QA_POLICY } from "@/lib/qa/qa-policy";

import { QaProjectUiStore } from "./qa-project-ui-store";

describe("QaProjectUiStore", () => {
  it("selects an older run and keeps finding filters for comparison", () => {
    const store = new QaProjectUiStore("acme", "project_web");
    store.setLocale("fr-FR");

    store.selectRun("run_old", "run_latest");
    expect(store.selectedRunId).toBe("run_old");
    expect(store.locale).toBe("fr-FR");

    store.selectRun("run_latest", "run_latest");
    expect(store.selectedRunId).toBeNull();
  });

  it("sets and clears finding filters by key", () => {
    const store = new QaProjectUiStore("acme", "project_web");
    store.setFilter("severity", "error");
    store.setFilter("checkType", "spelling");
    expect(store.isFiltered).toBe(true);

    store.clearFindingFilters();
    expect(store.severity).toBe(QA_FILTER_ALL);

    store.search.setDraft("pay");
    store.search.commit();
    expect(store.isFiltered).toBe(true);
    store.clearFindingFilters();
    expect(store.search.draft).toBe("");
    expect(store.checkType).toBe(QA_FILTER_ALL);
    expect(store.isFiltered).toBe(false);
  });

  it("resets the selected run after a new scan starts without touching setting drafts", () => {
    const store = new QaProjectUiStore("acme", "project_web");
    store.selectedRunId = "run_old";
    store.updateRule(DEFAULT_QA_POLICY, "spelling", { enabled: false });

    store.resetAfterScanStart();
    expect(store.selectedRunId).toBeNull();
    expect(store.draftPolicy?.spelling.enabled).toBe(false);
  });

  it("drafts schedule and rule edits together and discards them when settings close", () => {
    const store = new QaProjectUiStore("acme", "project_web");
    store.openSettings();

    store.setDraftCadence("daily");
    store.updateRule(DEFAULT_QA_POLICY, "length", { severity: "warning" });
    expect(store.hasSettingsDraft).toBe(true);
    expect(store.draftPolicy?.length).toEqual({
      enabled: true,
      severity: "warning",
      dismissible: false,
    });
    expect(store.draftPolicy?.spelling).toEqual(DEFAULT_QA_POLICY.spelling);

    store.closeSettings();
    expect(store.settingsOpen).toBe(false);
    expect(store.draftCadence).toBeNull();
    expect(store.draftPolicy).toBeNull();
    expect(store.hasSettingsDraft).toBe(false);
  });

  it("sets a check's level, dismissing and per-locale levels in the draft", () => {
    const store = new QaProjectUiStore("acme", "project_web");

    store.setCheckLevel(DEFAULT_QA_POLICY, "spelling", "error");
    store.setCheckDismissible(store.draftPolicy!, "spelling", false);
    store.setLocaleLevel(store.draftPolicy!, "spelling", "ja_JP", "off");
    expect(store.draftPolicy!.spelling).toEqual({
      enabled: true,
      severity: "error",
      dismissible: false,
      locales: { "ja-jp": { enabled: false, severity: "error" } },
    });

    store.setLocaleLevel(store.draftPolicy!, "spelling", "ja-JP", null);
    expect(store.draftPolicy!.spelling).toEqual({
      enabled: true,
      severity: "error",
      dismissible: false,
    });

    store.setCheckLevel(store.draftPolicy!, "spelling", "off");
    expect(store.draftPolicy!.spelling.enabled).toBe(false);
  });

  it("resets checks to defaults and returns to the checks tab on close", () => {
    const store = new QaProjectUiStore("acme", "project_web");
    store.openSettings();
    store.setSettingsTab("score");
    store.resetChecksToDefaults(DEFAULT_QA_POLICY);
    expect(store.draftPolicy).toEqual(DEFAULT_QA_POLICY);

    store.closeSettings();
    expect(store.settingsTab).toBe("checks");
    expect(store.draftPolicy).toBeNull();
  });

  it("adds, edits and deletes custom checks in the unsaved settings", () => {
    const store = new QaProjectUiStore("acme", "project_web");
    store.openSettings();
    store.addCustomCheck();
    store.updateCustomCheck({ name: " No cheap ", pattern: "pas cher" });
    expect(store.draftPolicy).toBeNull();
    store.applyCustomCheck(DEFAULT_QA_POLICY);
    expect(store.customCheckDraft).toBeNull();
    const [rule] = store.draftPolicy!.custom_check.rules!;
    expect(rule).toMatchObject({ name: "No cheap", kind: "forbidden", pattern: "pas cher" });

    store.editCustomCheck(rule!);
    store.updateCustomCheck({ kind: "required" });
    store.applyCustomCheck(store.draftPolicy!);
    expect(store.draftPolicy!.custom_check.rules).toEqual([{ ...rule, kind: "required" }]);

    // The defaults have no rules of their own, so a reset must not lose the project's.
    store.resetChecksToDefaults(store.draftPolicy!);
    expect(store.draftPolicy!.custom_check.rules).toHaveLength(1);

    // go-svc deletes the saved rules only when it gets an empty list.
    store.removeCustomCheck(store.draftPolicy!, rule!.id);
    expect(store.draftPolicy!.custom_check.rules).toEqual([]);

    store.addCustomCheck();
    store.closeSettings();
    expect(store.customCheckDraft).toBeNull();
  });
});
