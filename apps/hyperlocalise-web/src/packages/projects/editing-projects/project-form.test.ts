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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import {
  applyProjectTemplate,
  createProjectCopyForm,
  createProjectFormFromRow,
  createProjectSettingsForm,
  projectFormHasErrors,
  toProjectChanges,
  projectLocalesEqual,
  projectLocalesProblems,
  projectTextProblem,
  toProjectPayload,
  validateProjectForm,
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
      name: "Enter a project name.",
      description: "Shorten the description to 10,000 characters or fewer.",
      translationContext: "Shorten the style guide to 20,000 characters or fewer.",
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

  it("says what to enter in one text field of the settings", () => {
    const intl = createIntl({ locale: "en" });

    expect(projectTextProblem("name", "  ", intl)).toBe("Enter a project name.");
    expect(projectTextProblem("identifier", "123", intl)).toBe(
      "Use 1 to 10 letters or numbers, starting with a letter, such as HL.",
    );
    expect(projectTextProblem("identifier", "", intl)).not.toBeNull();
    expect(projectTextProblem("translationContext", "x".repeat(20_001), intl)).toBe(
      "Shorten the style guide to 20,000 characters or fewer.",
    );
    expect(projectTextProblem("description", "", intl)).toBeNull();
  });

  it("says which languages to choose, and compares them by their code", () => {
    const intl = createIntl({ locale: "en" });

    expect(projectLocalesProblems({ sourceLocale: "", targetLocales: ["fr-FR"] }, intl)).toEqual({
      sourceLocale: "Choose a source language.",
    });
    expect(projectLocalesProblems({ sourceLocale: "en-US", targetLocales: [] }, intl)).toEqual({
      targetLocales: "Choose at least one target language.",
    });
    expect(
      projectLocalesEqual(
        { sourceLocale: "en-us", targetLocales: ["de-DE", "fr-fr"] },
        { sourceLocale: "en-US", targetLocales: ["fr-FR", "de-DE"] },
      ),
    ).toBe(true);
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
