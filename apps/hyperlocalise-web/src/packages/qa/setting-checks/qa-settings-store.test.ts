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

import { DEFAULT_QA_POLICY } from "./qa-policy";
import { QaSettingsStore } from "./qa-settings-store";

describe("QaSettingsStore", () => {
  it("drafts schedule and rule edits together and discards them when settings close", () => {
    const store = new QaSettingsStore();
    store.open();

    store.setDraftCadence("daily");
    store.updateRule(DEFAULT_QA_POLICY, "length", { severity: "warning" });
    expect(store.hasDraft).toBe(true);
    expect(store.draftPolicy?.length).toEqual({
      enabled: true,
      severity: "warning",
      dismissible: false,
    });
    expect(store.draftPolicy?.spelling).toEqual(DEFAULT_QA_POLICY.spelling);

    store.close();
    expect(store.isOpen).toBe(false);
    expect(store.draftCadence).toBeNull();
    expect(store.draftPolicy).toBeNull();
    expect(store.hasDraft).toBe(false);
  });

  it("sets a check's level, dismissing and per-locale levels in the draft", () => {
    const store = new QaSettingsStore();

    store.setCheckLevel(DEFAULT_QA_POLICY, "spelling", "error");
    store.setCheckDismissible(store.draftPolicy!, "spelling", false);
    store.setLocaleLevel(store.draftPolicy!, "spelling", "ja_JP", "off");
    expect(store.draftPolicy!.spelling).toEqual({
      enabled: true,
      severity: "error",
      dismissible: false,
      ai: false,
      locales: { "ja-jp": { enabled: false, severity: "error" } },
    });

    store.setLocaleLevel(store.draftPolicy!, "spelling", "ja-JP", null);
    expect(store.draftPolicy!.spelling).toEqual({
      enabled: true,
      severity: "error",
      dismissible: false,
      ai: false,
    });

    store.setCheckLevel(store.draftPolicy!, "spelling", "off");
    expect(store.draftPolicy!.spelling.enabled).toBe(false);
  });

  it("resets checks to defaults and returns to the checks tab on close", () => {
    const store = new QaSettingsStore();
    store.open();
    store.setTab("score");
    store.resetChecksToDefaults(DEFAULT_QA_POLICY);
    expect(store.draftPolicy).toEqual(DEFAULT_QA_POLICY);

    store.close();
    expect(store.tab).toBe("checks");
    expect(store.draftPolicy).toBeNull();
  });

  it("adds, edits and deletes custom checks in the unsaved settings", () => {
    const store = new QaSettingsStore();
    store.open();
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
    store.close();
    expect(store.customCheckDraft).toBeNull();
  });
});
