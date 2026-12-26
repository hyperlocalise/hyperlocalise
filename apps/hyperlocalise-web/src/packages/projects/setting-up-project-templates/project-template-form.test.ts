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
import { createIntl } from "@formatjs/intl";
import { DEFAULT_QA_SCORING_POLICY } from "@/packages/qa/setting-checks/qa-scoring";
import { describe, expect, it } from "vite-plus/test";

import {
  memoryRoleOf,
  setTemplateMemoryRole,
  toggleTemplateMemory,
  createEmptyProjectTemplateForm,
  keepGlossariesForSourceLocale,
  projectTemplateFormFromRecord,
  toggleOrderedId,
  toProjectTemplateBody,
  validateProjectTemplateForm,
  type ProjectTemplateFormValues,
} from "./project-template-form";

const intl = createIntl({ locale: "en-US" });

describe("project template form", () => {
  it("keeps picks in the order they were chosen", () => {
    expect(toggleOrderedId([], "a")).toEqual(["a"]);
    expect(toggleOrderedId(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleOrderedId(["a", "b", "c"], "b")).toEqual(["a", "c"]);
  });

  it("drops glossaries that no longer match the source locale", () => {
    const glossaries = [
      { id: "g-en", name: "EN", sourceLocale: "en-US" },
      { id: "g-zh", name: "ZH", sourceLocale: "zh-CN" },
    ];
    expect(keepGlossariesForSourceLocale(["g-en", "g-zh"], glossaries, "zh-CN")).toEqual(["g-zh"]);
    // Unknown glossaries (not loaded) are left for the server to check.
    expect(keepGlossariesForSourceLocale(["g-other"], glossaries, "zh-CN")).toEqual(["g-other"]);
  });

  it("requires a name and valid locales", () => {
    const errors = validateProjectTemplateForm(createEmptyProjectTemplateForm(), intl);
    expect(errors.name).toBeDefined();
    expect(errors.targetLocales).toBeDefined();

    const clash = validateProjectTemplateForm(
      { ...createEmptyProjectTemplateForm(), name: "UI", targetLocales: ["en-US"] },
      intl,
    );
    expect(clash.targetLocales).toBeDefined();
  });

  it("builds a canonical body that round-trips a record", () => {
    const record = {
      id: "t1",
      name: " UI strings ",
      description: "",
      sourceLocale: "zh-cn",
      targetLocales: ["en-us", "es-419"],
      projectDescription: "",
      translationContext: " Formal tone ",
      teamId: null,
      automaticallyGroupIdenticalStrings: false,
      sourceTextEditable: true,
      sourceReviewRequired: true,
      approvedTranslationsOnSourceChange: "needs_review" as const,
      deliveryRequirement: "two_reviews" as const,
      pretranslation: {
        memoryThreshold: 85,
        confirmExactMatches: true,
        lockExactMatches: true,
        aiFill: false,
        strictTerminology: true,
        memoryExamples: true,
      },
      memoryIds: ["m2", "m1"],
      memoryRoles: {},
      glossaryIds: [],
      defaultJobTemplateId: "jt-tep",
      qaCheckPolicy: null,
      qaScoringPolicy: { ...DEFAULT_QA_SCORING_POLICY, enabled: true, passThreshold: 90 },
      placeholderPatterns: ["%\\w+%", "\\[\\[\\w+\\]\\]"],
      createdAt: "2026-11-12T00:00:00.000Z",
      updatedAt: "2026-11-12T00:00:00.000Z",
    };
    const values = projectTemplateFormFromRecord(record);
    expect(validateProjectTemplateForm(values, intl)).toEqual({});
    expect(toProjectTemplateBody(values)).toMatchObject({
      name: "UI strings",
      sourceLocale: "zh-CN",
      targetLocales: ["en-US", "es-419"],
      translationContext: "Formal tone",
      teamId: null,
      sourceTextEditable: true,
      sourceReviewRequired: true,
      deliveryRequirement: "two_reviews",
      pretranslation: {
        memoryThreshold: 85,
        confirmExactMatches: true,
        lockExactMatches: true,
        aiFill: false,
        strictTerminology: true,
        memoryExamples: true,
      },
      memoryIds: ["m2", "m1"],
      // A template saved before roles: the first memory was the working one.
      memoryRoles: {
        m2: { role: "working", autoPromote: true },
        m1: { role: "reference", autoPromote: true },
      },
      defaultJobTemplateId: "jt-tep",
      qaCheckPolicy: null,
      qaScoringPolicy: { ...DEFAULT_QA_SCORING_POLICY, enabled: true, passThreshold: 90 },
      placeholderPatterns: ["%\\w+%", "\\[\\[\\w+\\]\\]"],
    });
    expect(
      toProjectTemplateBody({ ...values, defaultJobTemplateId: null }).defaultJobTemplateId,
    ).toBeNull();
  });

  it("validates placeholder patterns typed one per line", () => {
    const base = {
      ...createEmptyProjectTemplateForm(),
      name: "UI",
      targetLocales: ["fr-FR"],
    };
    const valid = { ...base, placeholderPatterns: "%\\w+%\n\n%\\w+%\n" };
    expect(validateProjectTemplateForm(valid, intl)).toEqual({});
    expect(toProjectTemplateBody(valid).placeholderPatterns).toEqual(["%\\w+%"]);

    for (const placeholderPatterns of ["(", "a(?=b)", "a*"]) {
      expect(
        validateProjectTemplateForm({ ...base, placeholderPatterns }, intl).placeholderPatterns,
      ).toBeDefined();
    }
  });

  it("makes the first memory that can take writes working when a template has no roles", () => {
    const record = {
      ...createEmptyProjectTemplateForm(),
      id: "t1",
      memoryIds: ["archived", "external", "active"],
      memoryRoles: {},
      placeholderPatterns: [],
    } as unknown as Parameters<typeof projectTemplateFormFromRecord>[0];
    const values = projectTemplateFormFromRecord(record, (id) => id === "active");
    expect(memoryRoleOf(values, "archived").role).toBe("reference");
    expect(memoryRoleOf(values, "external").role).toBe("reference");
    expect(memoryRoleOf(values, "active").role).toBe("working");
  });

  it("adds a memory that cannot take writes as reference", () => {
    let values: Pick<ProjectTemplateFormValues, "memoryIds" | "memoryRoles"> = {
      memoryIds: [],
      memoryRoles: {},
    };
    const canWrite = (id: string) => id !== "external";
    values = toggleTemplateMemory(values, "external", canWrite);
    values = toggleTemplateMemory(values, "native", canWrite);
    expect(memoryRoleOf(values, "external").role).toBe("reference");
    expect(memoryRoleOf(values, "native").role).toBe("working");
  });

  it("gives a new memory the working role until one is working, and drops a removed memory's role", () => {
    let values: Pick<ProjectTemplateFormValues, "memoryIds" | "memoryRoles"> = {
      memoryIds: [],
      memoryRoles: {},
    };
    values = toggleTemplateMemory(values, "m1");
    values = toggleTemplateMemory(values, "m2");
    expect(memoryRoleOf(values, "m1").role).toBe("working");
    expect(memoryRoleOf(values, "m2").role).toBe("reference");

    values = {
      ...values,
      memoryRoles: setTemplateMemoryRole(values.memoryRoles, "m2", { role: "master" }),
    };
    values = {
      ...values,
      memoryRoles: setTemplateMemoryRole(values.memoryRoles, "m2", { autoPromote: false }),
    };
    expect(memoryRoleOf(values, "m2")).toEqual({ role: "master", autoPromote: false });

    values = toggleTemplateMemory(values, "m1");
    expect(values.memoryIds).toEqual(["m2"]);
    expect(values.memoryRoles).not.toHaveProperty("m1");

    const body = toProjectTemplateBody({
      ...createEmptyProjectTemplateForm(),
      name: "Roles",
      targetLocales: ["fr-FR"],
      ...values,
    });
    expect(body.memoryRoles).toEqual({ m2: { role: "master", autoPromote: false } });
  });
});
