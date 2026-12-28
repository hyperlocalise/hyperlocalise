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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { EDITOR_GUIDELINE_CHECK_DEBOUNCE_MS } from "@/packages/content-editor/showing-checks/guideline-check-rules";
import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
} from "@/packages/strings/describing-strings/string-types";

import { ContentEditorOtherTextError } from "./group-variants-controller";
import { ContentEditorGroupVariantsRegistry } from "./group-variants-registry";
import { createGroup, occurrence, segment, variants } from "./group-variants.fixture";

afterEach(() => {
  vi.useRealTimers();
});

describe("ContentEditorGroupVariantsController", () => {
  it("checks guidelines against the group locale", async () => {
    vi.useFakeTimers();
    const runGuidelineCheck = vi.fn().mockResolvedValue([]);
    createGroup({
      groupSegment: { ...segment, targetLocale: "de" },
      locale: "vi-VN",
      services: { runGuidelineCheck },
    });

    await vi.advanceTimersByTimeAsync(EDITOR_GUIDELINE_CHECK_DEBOUNCE_MS);

    expect(runGuidelineCheck).toHaveBeenCalledWith(
      expect.objectContaining({ id: "k1", targetLocale: "vi-VN" }),
      "Membre",
      { signal: expect.any(AbortSignal) },
    );
  });

  it("drops guideline rows when the check service is removed", () => {
    const runGuidelineCheck = vi.fn().mockResolvedValue([]);
    const registry = new ContentEditorGroupVariantsRegistry();
    registry.setServices({ runGuidelineCheck });
    const { controller, group } = createGroup({ services: () => registry.services });
    const first = group.variants[0]!;
    first.formatChecks = [
      {
        id: "guideline-0",
        label: "Guideline",
        status: "fail",
        message: "Use vous.",
        appliesToText: first.text,
        appliesToLocale: "fr",
      },
    ];
    registry.register(controller);
    registry.setServices({});

    expect(first.formatChecks).toEqual([]);
  });

  it("replaces a classifier guideline row after Explain returns Luna copy", async () => {
    const classifier: ContentEditorFormatCheck = {
      id: "guideline-0",
      label: "Guideline",
      status: "warn",
      message: "This text may not match a project guideline.",
      reasoningAvailable: true,
      passageId: "p1",
    };
    const explained: ContentEditorFormatCheck = {
      id: "guideline-0",
      label: "Guideline",
      status: "warn",
      message: "Use the formal vous. Suggestion: vous",
      relatedTokens: ["tu", "vous"],
      passageId: "p1",
    };
    const runGuidelineExplain = vi.fn().mockResolvedValue([explained]);
    const { controller, group } = createGroup({ services: { runGuidelineExplain } });
    const first = group.variants[0]!;
    first.formatChecks = [classifier];

    await controller.explainGuideline(first, classifier);

    expect(runGuidelineExplain).toHaveBeenCalledWith(
      expect.objectContaining({ id: "k1", targetLocale: "fr" }),
      "Membre",
      classifier,
      { signal: expect.any(AbortSignal) },
    );
    expect(first.formatChecks).toEqual([explained]);
    expect(first.explainingGuidelineCheckId).toBeNull();
  });

  it("keeps the classifier row when Explain returns nothing", async () => {
    const classifier: ContentEditorFormatCheck = {
      id: "guideline-0",
      label: "Guideline",
      status: "warn",
      message: "This text may not match a project guideline.",
      reasoningAvailable: true,
      passageId: "p1",
    };
    const { controller, group } = createGroup({
      services: { runGuidelineExplain: vi.fn().mockResolvedValue([]) },
    });
    const first = group.variants[0]!;
    first.formatChecks = [classifier];

    await controller.explainGuideline(first, classifier);

    expect(first.formatChecks).toEqual([classifier]);
  });

  it("approves only the unlocked strings of one translation", async () => {
    const saveVariant = vi.fn().mockResolvedValue(undefined);
    const { controller, group } = createGroup({ saveVariant });
    const first = group.variants[0]!;

    first.change("Membre actif");
    const approving = controller.approve(first);
    expect(first.pending).toBe(true);
    await approving;

    expect(saveVariant).toHaveBeenCalledWith({
      segment,
      locale: "fr",
      occurrences: [occurrence("k1")],
      text: "Membre actif",
      approve: true,
      seenTexts: [variants[0]!.text],
      formatChecks: [],
    });
    expect(first.pending).toBe(false);
    expect(first.savedText).toBe("Membre actif");
  });

  it("goes over someone else's text only once the person has been shown it", async () => {
    const saveVariant = vi
      .fn()
      .mockRejectedValueOnce(
        new ContentEditorOtherTextError("Ada saved “Adhérent” first.", "Adhérent"),
      )
      .mockResolvedValue(undefined);
    const { controller, group } = createGroup({ saveVariant });
    const first = group.variants[0]!;
    first.change("Membre actif");

    await controller.saveDraft(first);
    expect(first.displayError).toBe("Ada saved “Adhérent” first.");
    expect(first.text).toBe("Membre actif");
    await controller.saveDraft(first);
    expect(saveVariant.mock.calls.map(([input]) => input.seenTexts)).toEqual([
      [variants[0]!.text],
      [variants[0]!.text, "Adhérent"],
    ]);
  });

  it("does not take a text as seen because typed text moved to other strings", async () => {
    const saveVariant = vi.fn().mockResolvedValue(undefined);
    const { controller, group } = createGroup({ saveVariant });
    group.variants[0]!.change("Membre actif");
    // Someone else gave every string one text, so the row's translations became one.
    controller.sync([
      { ...variants[0]!, text: "Adhérent", occurrences: variants.flatMap((v) => v.occurrences) },
    ]);

    const [only] = group.variants;
    expect(only!.text).toBe("Membre actif");
    await controller.saveDraft(only!);
    expect(saveVariant.mock.lastCall![0].seenTexts).toEqual([variants[0]!.text]);
  });

  it("applies a suggestion to every unlocked string across translations", async () => {
    const saveVariant = vi.fn().mockResolvedValue(undefined);
    const { controller, group } = createGroup({ saveVariant });

    await controller.applyTextToAll("Membre");

    expect(saveVariant).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Membre",
        approve: false,
        occurrences: [occurrence("k1"), occurrence("k2")],
      }),
    );
    expect(group.isApplyingToAll).toBe(false);
  });

  it("reconciles dirty drafts after applying a suggestion to every unlocked string", async () => {
    const { controller, group, drafts } = createGroup();
    const [first, second] = group.variants;
    first!.change("Membre actif");
    second!.change("Adhérente");

    await controller.applyTextToAll("Membre");

    expect(first!.text).toBe("Membre");
    expect(second!.text).toBe("Membre");
    expect(first!.draft?.dirty).toBe(false);
    expect(second!.draft?.dirty).toBe(false);

    controller.sync([
      {
        text: "Membre",
        isApproved: false,
        occurrences: [occurrence("k1"), occurrence("k2"), occurrence("k3", true)],
      },
    ]);
    expect(drafts.dirty).toBe(false);
  });

  it("locks every translation editor while applying to all", async () => {
    let finish!: () => void;
    const saveVariant = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { controller, group } = createGroup({ saveVariant });
    const [first, second] = group.variants;

    const applying = controller.applyTextToAll("Membre");
    expect(first!.pending).toBe(true);
    expect(second!.pending).toBe(true);
    second!.change("Adhérente");
    expect(second!.text).toBe("Adhérent");

    finish();
    await applying;
    expect(second!.text).toBe("Membre");
    expect(second!.pending).toBe(false);
  });

  it("locks other translation editors while one translation is applied to all", async () => {
    let finish!: () => void;
    const saveVariant = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { controller, group } = createGroup({ saveVariant });
    const [first, second] = group.variants;

    const applying = controller.applyToAll(first!);
    expect(second!.pending).toBe(true);
    second!.change("Adhérente");
    expect(second!.text).toBe("Adhérent");

    finish();
    await applying;
    expect(second!.text).toBe("Membre");
    expect(second!.pending).toBe(false);
  });

  it("reconciles other dirty drafts when one translation is applied to all", async () => {
    const { controller, group, drafts } = createGroup();
    const [first, second] = group.variants;
    second!.change("Adhérente");

    await controller.applyToAll(first!);

    expect(second!.text).toBe("Membre");
    expect(second!.draft?.dirty).toBe(false);
    expect(drafts.dirty).toBe(false);
  });

  it("surfaces save failures on the translation that failed", async () => {
    const saveVariant = vi.fn().mockRejectedValue(new Error(""));
    const { controller, group } = createGroup({ saveVariant });
    const second = group.variants[1]!;

    await controller.approve(second);

    expect(second.displayError).toBe("Couldn't save the translation.");
    expect(group.variants[0]!.displayError).toBeNull();
  });

  it("surfaces a fallback when a dirty draft save fails without a message", async () => {
    const saveVariant = vi.fn().mockRejectedValue(new Error(""));
    const { controller, group } = createGroup({ saveVariant });
    const second = group.variants[1]!;

    second.change("Adhérente");
    await controller.approve(second);

    expect(second.displayError).toBe("Couldn't save the translation.");
    expect(second.draft?.dirty).toBe(true);
  });

  it("keeps unsaved drafts and drops stale translations when the server list changes", () => {
    const { controller, group } = createGroup();
    const [first, second] = group.variants;
    first!.change("Membre actif");
    controller.focus(second!);

    controller.sync([{ ...variants[0]!, text: "Membre!" }]);
    controller.attach();

    expect(group.variants).toEqual([first]);
    expect(first!.text).toBe("Membre actif");
    expect(group.focusedVariantId).toBeNull();
  });

  it("checks each translation's own text after edits settle", async () => {
    vi.useFakeTimers();
    const validateFormat = vi.fn(async (_segment: ContentEditorSegment, value: string) =>
      value.includes("{name}")
        ? []
        : [{ id: "placeholder", label: "Placeholders", status: "fail" as const, message: "" }],
    );
    const { group } = createGroup({ services: { validateFormat } });
    await vi.runAllTimersAsync();
    expect(validateFormat).toHaveBeenCalledTimes(2);

    const first = group.variants[0]!;
    first.change("Membre {name");
    first.change("Membre {name}");
    expect(first.isCheckingFormat).toBe(true);
    await vi.runAllTimersAsync();

    expect(validateFormat).toHaveBeenCalledTimes(3);
    expect(validateFormat).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: segment.id, sourcePath: "a.json" }),
      "Membre {name}",
      undefined,
      {
        signal: expect.any(AbortSignal),
      },
    );
    expect(first.qaIssues).toEqual([]);
    expect(group.variants[1]!.qaIssues).toHaveLength(1);
    expect(first.isCheckingFormat).toBe(false);
  });

  it("keeps a guideline warning when a format check fails", async () => {
    vi.useFakeTimers();
    const validateFormat = vi.fn(async (_segment: ContentEditorSegment, value: string) => {
      if (value === "Membre actif") {
        throw new Error("format failed");
      }
      return [];
    });
    const runGuidelineCheck = vi.fn(() => new Promise<ContentEditorFormatCheck[]>(() => {}));
    const { controller, group } = createGroup({ services: { validateFormat, runGuidelineCheck } });
    await vi.advanceTimersByTimeAsync(300);

    const first = group.variants[0]!;
    const guidelineWarning: ContentEditorFormatCheck = {
      id: "guideline-0",
      label: "Guideline",
      status: "warn",
      category: "qa",
      message: "Address the reader as bạn.",
    };
    first.formatChecks = [guidelineWarning];
    first.change("Membre actif");
    await vi.advanceTimersByTimeAsync(300);

    expect(first.qaIssues).toEqual([guidelineWarning]);
    expect(first.isCheckingFormat).toBe(false);
    controller.release();
  });

  it("does not apply an in-flight format check after a later edit is scheduled", async () => {
    vi.useFakeTimers();
    const deferred: Array<(checks: ContentEditorFormatCheck[]) => void> = [];
    const validateFormat = vi.fn(
      () =>
        new Promise<ContentEditorFormatCheck[]>((resolve) => {
          deferred.push(resolve);
        }),
    );
    const { group } = createGroup({ services: { validateFormat } });
    await vi.runAllTimersAsync();
    expect(deferred).toHaveLength(2);
    deferred.shift()!([]);
    deferred.shift()!([]);
    await Promise.resolve();

    const first = group.variants[0]!;
    first.change("Membre {name");
    await vi.advanceTimersByTimeAsync(300);
    expect(deferred).toHaveLength(1);
    const stale = deferred.shift()!;

    first.change("Membre {name}");
    stale([{ id: "placeholder", label: "Placeholders", status: "fail", message: "stale" }]);
    await Promise.resolve();
    expect(first.qaIssues).toEqual([]);

    await vi.advanceTimersByTimeAsync(300);
    expect(deferred).toHaveLength(1);
    deferred.shift()!([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(first.qaIssues).toEqual([]);
    expect(first.isCheckingFormat).toBe(false);
  });

  it("validates each distinct occurrence path and length limit", async () => {
    vi.useFakeTimers();
    const validateFormat = vi.fn(async (checked: ContentEditorSegment) => [
      {
        id: "length",
        label: checked.maxLength === 5 ? "Too long" : "Length",
        status: checked.maxLength === 5 ? ("fail" as const) : ("pass" as const),
        message: checked.sourcePath ?? "",
      },
    ]);
    const { group } = createGroup({
      services: { validateFormat },
      input: [
        {
          text: "Membre",
          isApproved: true,
          occurrences: [
            { ...occurrence("k1"), sourcePath: "a.json", maxLength: 20 },
            { ...occurrence("k2"), sourcePath: "b.po", maxLength: 5 },
          ],
        },
      ],
    });
    await vi.runAllTimersAsync();

    expect(validateFormat).toHaveBeenCalledTimes(2);
    expect(validateFormat).toHaveBeenCalledWith(
      expect.objectContaining({ sourcePath: "a.json", maxLength: 20 }),
      "Membre",
      undefined,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(validateFormat).toHaveBeenCalledWith(
      expect.objectContaining({ sourcePath: "b.po", maxLength: 5 }),
      "Membre",
      undefined,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(group.variants[0]!.qaIssues).toEqual([
      expect.objectContaining({ id: "length", status: "fail", label: "Too long" }),
    ]);
    expect(group.variants[0]!.editorMaxLength).toBe(5);
  });

  it("saves a draft without approving it", async () => {
    const saveVariant = vi.fn().mockResolvedValue(undefined);
    const { controller, group } = createGroup({ saveVariant });
    const first = group.variants[0]!;

    await controller.saveDraft(first);
    expect(saveVariant).not.toHaveBeenCalled();

    first.change("Membre actif");
    await controller.saveDraft(first);
    expect(saveVariant).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Membre actif", approve: false }),
    );
    expect(first.canSave).toBe(false);
  });

  it("shows why applying a suggestion to every string failed, until the next try", async () => {
    const saveVariant = vi.fn().mockRejectedValueOnce(new Error("Locked by review"));
    const { controller, group } = createGroup({ saveVariant });

    await controller.applyTextToAll("Membre");
    expect(group.applyError).toBe("Locked by review");
    expect(group.isApplyingToAll).toBe(false);
    expect(group.variants[1]!.text).toBe("Adhérent");

    await controller.applyTextToAll("Membre");
    expect(group.applyError).toBeNull();
  });

  it("follows the permissions it is configured with", () => {
    const { controller, group } = createGroup();
    const second = group.variants[1]!;
    expect(second.canApprove).toBe(true);

    controller.configure({ canEdit: true, canApprove: false, saveFailedMessage: "" });
    expect(second.canApprove).toBe(false);
    expect(second.canEdit).toBe(true);
  });

  it("stops every check when the row leaves the screen, and starts again when it returns", async () => {
    vi.useFakeTimers();
    const validateFormat = vi.fn(async () => []);
    const runGuidelineCheck = vi.fn(async () => []);
    const { controller, group } = createGroup({ services: { validateFormat, runGuidelineCheck } });

    controller.release();
    group.variants[0]!.change("Membre actif");
    await vi.runAllTimersAsync();
    expect(validateFormat).not.toHaveBeenCalled();
    expect(runGuidelineCheck).not.toHaveBeenCalled();
    expect(group.variants[0]!.isCheckingFormat).toBe(false);

    controller.attach();
    await vi.runAllTimersAsync();
    expect(validateFormat).toHaveBeenCalledTimes(2);
    expect(runGuidelineCheck).toHaveBeenCalledTimes(1);
  });

  it("stops the checks of a translation the server no longer has", async () => {
    const signals: AbortSignal[] = [];
    vi.useFakeTimers();
    const { controller } = createGroup({
      services: {
        validateFormat: (_segment, _value, _terms, options) => {
          signals.push(options!.signal!);
          return new Promise(() => {});
        },
      },
    });
    await vi.advanceTimersByTimeAsync(0);
    controller.sync([variants[0]!]);

    expect(signals.map((signal) => signal.aborted)).toEqual([false, true]);
    controller.release();
    expect(signals[0]!.aborted).toBe(true);
  });

  it("stops explaining a guideline when the text changes", async () => {
    const answer = Promise.withResolvers<ContentEditorFormatCheck[]>();
    const { controller, group } = createGroup({
      services: { runGuidelineExplain: () => answer.promise },
    });
    const first = group.variants[0]!;
    const explaining = controller.explainGuideline(first, {
      id: "guideline-0",
      label: "Guideline",
      status: "warn",
      message: "",
    });
    expect(first.explainingGuidelineCheckId).toBe("guideline-0");

    first.change("Membre actif");
    expect(first.explainingGuidelineCheckId).toBeNull();
    answer.resolve([{ id: "guideline-0", label: "Guideline", status: "fail", message: "Late" }]);
    await explaining;
    expect(first.formatChecks).toEqual([]);
  });

  it("lets the caller handle a failed explanation", async () => {
    const { controller, group } = createGroup({
      services: { runGuidelineExplain: () => Promise.reject(new Error("No credit")) },
    });
    const first = group.variants[0]!;

    await expect(
      controller.explainGuideline(first, {
        id: "guideline-0",
        label: "Guideline",
        status: "warn",
        message: "",
      }),
    ).rejects.toThrow("No credit");
    expect(first.explainingGuidelineCheckId).toBeNull();
  });
});
