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

import {
  applyProjectSettingsSection,
  applyProjectTemplate,
  createProjectCopyForm,
  createProjectFormFromRow,
  createProjectSettingsForm,
  projectFormHasErrors,
  projectSettingsSectionIsDirty,
  reconcileProjectForm,
  toProjectChanges,
  toProjectPayload,
  toProjectSectionPayload,
  validateProjectForm,
  validateProjectSettingsSection,
  type EditableProject,
} from "./project-form";

function createProject(overrides: Partial<EditableProject> = {}): EditableProject {
  return {
    id: "project_1234abcd",
    name: "Website Launch",
    identifier: "WL",
    description: "Marketing site refresh",
    descriptionValue: "Marketing site refresh",
    translationContext: "Use a concise launch voice.",
    translationContextValue: "Use a concise launch voice.",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR", "de-DE"],
    dueAt: null,
    ...overrides,
  };
}

describe("project form helpers", () => {
  it("builds editable values from a project list row", () => {
    const values = createProjectFormFromRow(createProject());

    expect(values).toEqual({
      dueAt: null,
      name: "Website Launch",
      identifier: "WL",
      description: "Marketing site refresh",
      translationContext: "Use a concise launch voice.",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
    });
  });

  it("suggests languages in the dialog, but shows only saved ones in settings", () => {
    const project = { ...createProject(), sourceLocale: null, targetLocales: [] };

    expect(createProjectFormFromRow(project)).toMatchObject({
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
    });
    expect(createProjectSettingsForm(project)).toMatchObject({
      sourceLocale: "",
      targetLocales: [],
    });
  });

  it("does not crash dirty checks when the shared project cache is a raw API row", () => {
    const values = createProjectFormFromRow({
      id: "project_1234abcd",
      name: "Website Launch",
      identifier: "WL",
      description: "Marketing site refresh",
      translationContext: "Use a concise launch voice.",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
    } as EditableProject);

    expect(values.description).toBe("Marketing site refresh");
    expect(values.translationContext).toBe("Use a concise launch voice.");
    expect(projectSettingsSectionIsDirty("general", values, values)).toBe(false);
    expect(projectSettingsSectionIsDirty("styleGuide", values, values)).toBe(false);
  });

  it("validates required name and supported field lengths", () => {
    const errors = validateProjectForm({
      name: "   ",
      identifier: "",
      description: "x".repeat(10_001),
      translationContext: "x".repeat(20_001),
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });

    expect(projectFormHasErrors(errors)).toBe(true);
    expect(errors).toEqual({
      name: "Project name is required.",
      description: "Description must be 10,000 characters or fewer.",
      translationContext: "Translation context must be 20,000 characters or fewer.",
    });
  });

  it("rejects source locale in target locales", () => {
    const errors = validateProjectForm({
      name: "Docs",
      identifier: "DOCS",
      description: "",
      translationContext: "",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "en-us"],
    });

    expect(errors.targetLocales).toBe("Remove the source language from target languages.");
  });

  it("trims payload fields and canonicalizes locales before sending them to the API", () => {
    expect(
      toProjectPayload(
        {
          name: "  Docs  ",
          identifier: "",
          description: "  Product docs  ",
          translationContext: "  Keep it crisp.  ",
          sourceLocale: "en",
          targetLocales: ["fr-fr", "de-DE"],
        },
        { mode: "create" },
      ),
    ).toEqual({
      name: "Docs",
      description: "Product docs",
      translationContext: "Keep it crisp.",
      sourceLocale: "en",
      targetLocales: ["fr-FR", "de-DE"],
    });
  });

  it("sends only what a person changed, so an old row undoes nothing", () => {
    const row = {
      id: "project_1",
      name: "Docs",
      identifier: "DOCS",
      descriptionValue: "Product docs",
      translationContextValue: "Crisp.",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      dueAt: "2027-01-10T00:00:00.000Z",
    } as unknown as Parameters<typeof toProjectChanges>[0];
    const options = { includeLocales: true, includeMetadata: true, includeDueAt: true };
    const values = createProjectFormFromRow(row);
    expect(toProjectChanges(row, values, options)).toBeNull();
    expect(toProjectChanges(row, { ...values, name: "Guides" }, options)).toEqual({
      name: "Guides",
    });
    expect(
      toProjectChanges(row, { ...values, dueAt: null, targetLocales: ["fr-FR", "vi-VN"] }, options),
    ).toEqual({ dueAt: null, targetLocales: ["fr-FR", "vi-VN"] });

    const withoutLocales = { ...row, sourceLocale: null, targetLocales: [] };
    const suggested = createProjectFormFromRow(withoutLocales);
    expect(toProjectChanges(withoutLocales, suggested, options)).toEqual({
      sourceLocale: suggested.sourceLocale,
      targetLocales: suggested.targetLocales,
    });
  });

  it("omits locales for external TMS edits", () => {
    expect(
      toProjectPayload(
        {
          name: "Docs",
          identifier: "",
          description: "",
          translationContext: "",
          sourceLocale: "en-US",
          targetLocales: ["fr-FR"],
        },
        { mode: "edit", includeLocales: false },
      ),
    ).toEqual({
      name: "Docs",
      description: "",
      translationContext: "",
    });
  });

  it("sends only the identifier when metadata is provider-managed", () => {
    expect(
      toProjectPayload(
        {
          name: "Stale provider name",
          identifier: "ext",
          description: "Stale description",
          translationContext: "Stale context",
          sourceLocale: "en-US",
          targetLocales: ["fr-FR"],
        },
        { mode: "edit", includeLocales: false, includeMetadata: false },
      ),
    ).toEqual({
      identifier: "EXT",
    });
  });

  it("builds a payload for only the dirty settings section", () => {
    const values = {
      name: "  Docs  ",
      identifier: "docs",
      description: "  Product docs  ",
      translationContext: "  Keep it crisp.  ",
      sourceLocale: "en",
      targetLocales: ["fr-fr", "de-DE"],
    };

    expect(toProjectSectionPayload(values, "general")).toEqual({
      name: "Docs",
      description: "Product docs",
      identifier: "DOCS",
    });
    expect(toProjectSectionPayload(values, "styleGuide")).toEqual({
      translationContext: "Keep it crisp.",
    });
    expect(toProjectSectionPayload(values, "locales")).toEqual({
      sourceLocale: "en",
      targetLocales: ["fr-FR", "de-DE"],
    });
    expect(toProjectSectionPayload(values, "general", { identifierOnly: true })).toEqual({
      identifier: "DOCS",
    });
  });

  it("tracks dirty state per settings section", () => {
    const baseline = createProjectFormFromRow(createProject());
    const values = {
      ...baseline,
      name: "Renamed",
      translationContext: "New voice",
      targetLocales: ["ja-JP"],
    };

    expect(projectSettingsSectionIsDirty("general", values, baseline)).toBe(true);
    expect(projectSettingsSectionIsDirty("styleGuide", values, baseline)).toBe(true);
    expect(projectSettingsSectionIsDirty("locales", values, baseline)).toBe(true);
    expect(projectSettingsSectionIsDirty("general", baseline, baseline)).toBe(false);
    expect(
      projectSettingsSectionIsDirty("general", { ...baseline, name: "Renamed" }, baseline, {
        identifierOnly: true,
      }),
    ).toBe(false);
  });

  it("validates only the fields in the settings section being saved", () => {
    const values = {
      name: "   ",
      identifier: "123",
      description: "",
      translationContext: "x".repeat(20_001),
      sourceLocale: "en-US",
      targetLocales: ["en-us"],
    };

    expect(validateProjectSettingsSection("general", values)).toEqual({
      name: "Project name is required.",
      identifier: "Use 1–10 letters or numbers, starting with a letter (e.g. HL).",
    });
    expect(validateProjectSettingsSection("styleGuide", values)).toEqual({
      translationContext: "Translation context must be 20,000 characters or fewer.",
    });
    expect(validateProjectSettingsSection("locales", values)).toEqual({
      targetLocales: "Remove the source language from target languages.",
    });
  });

  it("keeps dirty fields when reconciling a newer project snapshot", () => {
    const project = createProject();
    const baseline = createProjectFormFromRow(project);
    const current = {
      ...baseline,
      name: "Local rename",
      identifier: "EDIT",
    };
    const nextProject = createProject({
      name: "Website Launch",
      identifier: "WL",
      sourceLocale: "ja-JP",
      targetLocales: ["ko-KR"],
      translationContext: "Server style guide",
      translationContextValue: "Server style guide",
    });

    const reconciled = reconcileProjectForm(current, baseline, nextProject);

    expect(reconciled.values.name).toBe("Local rename");
    expect(reconciled.values.identifier).toBe("EDIT");
    expect(reconciled.values.sourceLocale).toBe("ja-JP");
    expect(reconciled.values.targetLocales).toEqual(["ko-KR"]);
    expect(reconciled.values.translationContext).toBe("Server style guide");
    expect(reconciled.baseline.sourceLocale).toBe("ja-JP");
  });

  it("applies a saved section without clearing other drafts", () => {
    const baseline = createProjectFormFromRow(createProject());
    const current = {
      ...baseline,
      name: "Local rename",
      targetLocales: ["ja-JP"],
    };

    expect(applyProjectSettingsSection(current, current, "locales")).toEqual({
      ...current,
      targetLocales: ["ja-JP"],
    });
  });
});

describe("applyProjectTemplate", () => {
  const template = {
    id: "8a3c2f0e-1111-4c4c-9d9d-000000000001",
    sourceLocale: "zh-CN",
    targetLocales: ["en-US", "es-419"],
    projectDescription: "Intake request",
    translationContext: "Product UI, formal tone",
  };

  it("fills locales and text from the template and keeps the typed name", () => {
    const values = applyProjectTemplate(
      {
        name: "REQ-1042",
        identifier: "",
        description: "",
        translationContext: "",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      },
      template,
    );

    expect(values).toMatchObject({
      name: "REQ-1042",
      templateId: template.id,
      sourceLocale: "zh-CN",
      targetLocales: ["en-US", "es-419"],
      description: "Intake request",
      translationContext: "Product UI, formal tone",
    });
    expect(toProjectPayload(values, { mode: "create" })).toMatchObject({
      templateId: template.id,
      sourceLocale: "zh-CN",
    });
  });

  it("clears the template when the user goes back to a blank project", () => {
    const withTemplate = applyProjectTemplate(
      {
        name: "x",
        identifier: "",
        description: "",
        translationContext: "",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      },
      template,
    );
    const blank = applyProjectTemplate(withTemplate, null);

    expect(blank.templateId).toBeUndefined();
    expect(toProjectPayload(blank, { mode: "create" })).not.toHaveProperty("templateId");
  });

  it("sends a due date only where the form has the field", () => {
    const row = createProject({ dueAt: "2031-03-15T12:59:59.000Z" });
    const values = createProjectFormFromRow(row);
    expect(toProjectPayload(values, { mode: "edit" })).not.toHaveProperty("dueAt");
    expect(toProjectPayload(values, { mode: "edit", includeDueAt: true })).toMatchObject({
      dueAt: "2031-03-15T12:59:59.000Z",
    });
    const copy = createProjectCopyForm(row, { name: "Copy", copyAccess: false });
    expect(toProjectPayload(copy, { mode: "create" })).not.toHaveProperty("dueAt");
  });
});
