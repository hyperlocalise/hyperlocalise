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
import type { IntlShape } from "@formatjs/intl";

import { canonicalizeLocale, normalizeProjectLocales } from "@/lib/i18n/locales";
import { projectIssueIdentifierSchema } from "@/lib/projects/issue-identifier/project-issue-identifier";

import type { CustomFieldValues } from "@/packages/custom-fields/defining-fields/custom-field";

import { projectFormMessages } from "./project-form.messages";

/** What the forms need to know about a project that exists. */
export type EditableProject = {
  id: string;
  name: string;
  identifier: string;
  /** Can be a sentence that says there is none; `descriptionValue` is what was saved. */
  description: string;
  descriptionValue: string;
  /** Like `description`. */
  translationContext: string;
  translationContextValue: string;
  sourceLocale: string | null;
  targetLocales: string[];
  dueAt?: string | null;
  customFieldValues?: CustomFieldValues;
};

/** A project that lives here, or in a connected TMS. */
export type ProjectSource = "native" | "external_tms";

/** A template that a new project can start from. */
export type ProjectTemplateChoice = {
  id: string;
  name: string;
  sourceLocale: string;
  targetLocales: string[];
  projectDescription: string;
  translationContext: string;
};

export type ProjectFormValues = {
  name: string;
  identifier: string;
  description: string;
  translationContext: string;
  sourceLocale: string;
  targetLocales: string[];
  /** The project template a new project starts from. Create only. */
  templateId?: string;
  /** The project a new project copies its settings from. Create only. */
  copyFromProjectId?: string;
  /** Also share the copy with the teams and people that project is shared with. */
  copyAccess?: boolean;
  /** When the whole project is due, as ISO; null for no date. The projects page only. */
  dueAt?: string | null;
  /** Values of the workspace's own fields. Create only. */
  customFields?: CustomFieldValues;
};

export type ProjectFormErrors = Partial<Record<keyof ProjectFormValues, string>> & {
  targetLocales?: string;
};

export type ProjectFormIntl = Pick<IntlShape, "formatMessage">;

export const defaultNativeProjectSourceLocale = "en-US";

export const defaultNativeProjectTargetLocales = ["fr-FR", "de-DE"];

function resolveMessage(
  intl: ProjectFormIntl | undefined,
  descriptor: (typeof projectFormMessages)[keyof typeof projectFormMessages],
  values?: Record<string, string>,
) {
  if (intl) {
    return intl.formatMessage(descriptor, values);
  }

  return typeof descriptor.defaultMessage === "string" ? descriptor.defaultMessage : "";
}

export function createEmptyProjectForm(): ProjectFormValues {
  return {
    name: "",
    identifier: "",
    description: "",
    translationContext: "",
    sourceLocale: defaultNativeProjectSourceLocale,
    targetLocales: [...defaultNativeProjectTargetLocales],
  };
}

export function createProjectFormFromRow(project: EditableProject): ProjectFormValues {
  return {
    name: project.name,
    identifier: project.identifier ?? "",
    description: project.descriptionValue ?? project.description ?? "",
    translationContext: project.translationContextValue ?? project.translationContext ?? "",
    sourceLocale: project.sourceLocale ?? defaultNativeProjectSourceLocale,
    targetLocales:
      project.targetLocales?.length > 0
        ? project.targetLocales
        : [...defaultNativeProjectTargetLocales],
    dueAt: project.dueAt ?? null,
  };
}

/**
 * The settings of a project as they are saved. The dialog suggests languages to a project without
 * any, but settings must not show those as if the project had them.
 */
export function createProjectSettingsForm(project: EditableProject): ProjectFormValues {
  return {
    ...createProjectFormFromRow(project),
    sourceLocale: project.sourceLocale ?? "",
    targetLocales: project.targetLocales ?? [],
  };
}

/** The form for a copy of a project: its languages and texts, under a name of its own. */
export function createProjectCopyForm(
  project: EditableProject,
  options: { name: string; copyAccess: boolean },
): ProjectFormValues {
  return {
    ...createProjectFormFromRow(project),
    name: options.name.slice(0, 200),
    identifier: "",
    // The copy is other work, with a date of its own.
    dueAt: null,
    copyFromProjectId: project.id,
    copyAccess: options.copyAccess,
    ...(project.customFieldValues ? { customFields: project.customFieldValues } : {}),
  };
}

export function validateProjectForm(
  values: ProjectFormValues,
  options?: { requireLocales?: boolean; requireIdentifier?: boolean; intl?: ProjectFormIntl },
): ProjectFormErrors {
  const errors: ProjectFormErrors = {};
  const name = values.name.trim();
  const requireLocales = options?.requireLocales ?? true;
  const requireIdentifier = options?.requireIdentifier ?? false;
  const intl = options?.intl;

  if (!name) {
    errors.name = resolveMessage(intl, projectFormMessages.nameRequired);
  } else if (name.length > 200) {
    errors.name = resolveMessage(intl, projectFormMessages.nameTooLong);
  }

  if (values.description.trim().length > 10_000) {
    errors.description = resolveMessage(intl, projectFormMessages.descriptionTooLong);
  }

  if (values.translationContext.trim().length > 20_000) {
    errors.translationContext = resolveMessage(intl, projectFormMessages.translationContextTooLong);
  }

  const identifier = values.identifier.trim();
  if (requireIdentifier || identifier) {
    const parsed = projectIssueIdentifierSchema.safeParse(identifier);
    if (!parsed.success) {
      errors.identifier = resolveMessage(intl, projectFormMessages.invalidIdentifier);
    }
  }

  if (requireLocales) {
    const normalized = normalizeProjectLocales({
      sourceLocale: values.sourceLocale,
      targetLocales: values.targetLocales,
    });

    if ("error" in normalized) {
      if (normalized.error === "invalid_source_locale") {
        errors.sourceLocale = resolveMessage(intl, projectFormMessages.invalidSourceLocale);
      } else if (normalized.error === "source_in_targets") {
        errors.targetLocales = resolveMessage(intl, projectFormMessages.sourceInTargets);
      } else {
        errors.targetLocales = resolveMessage(intl, projectFormMessages.targetLocalesRequired);
      }
    }
  }

  return errors;
}

export function projectFormHasErrors(errors: ProjectFormErrors) {
  return Object.keys(errors).length > 0;
}

export type ProjectMetadataPayload = {
  name: string;
  description: string;
  translationContext: string;
};

export type ProjectCreatePayload = ProjectMetadataPayload & {
  sourceLocale: string;
  targetLocales: string[];
  templateId?: string;
  copyFromProjectId?: string;
  copyAccess?: boolean;
  dueAt?: string;
  customFields?: CustomFieldValues;
};

/**
 * Fills the form from a template, keeping the name the user typed. The server also copies the
 * template's translation memories, glossaries, team and editor settings; the form's locales and
 * text override the template's, so what the user sees is what the project gets.
 */
export function applyProjectTemplate(
  values: ProjectFormValues,
  template: Omit<ProjectTemplateChoice, "name"> | null,
): ProjectFormValues {
  if (!template) {
    const { templateId: _templateId, ...rest } = values;
    return rest;
  }
  return {
    ...values,
    templateId: template.id,
    sourceLocale: template.sourceLocale,
    targetLocales: [...template.targetLocales],
    description: template.projectDescription,
    translationContext: template.translationContext,
  };
}

export type ProjectUpdatePayload = Partial<ProjectMetadataPayload> & {
  identifier?: string;
  sourceLocale?: string;
  targetLocales?: string[];
  dueAt?: string | null;
};

function buildMetadataPayload(values: ProjectFormValues): ProjectMetadataPayload {
  return {
    name: values.name.trim(),
    description: values.description.trim(),
    translationContext: values.translationContext.trim(),
  };
}

function buildLocalePayload(values: ProjectFormValues) {
  const normalized = normalizeProjectLocales({
    sourceLocale: values.sourceLocale,
    targetLocales: values.targetLocales,
  });

  if ("error" in normalized) {
    throw new Error(normalized.error);
  }

  return {
    sourceLocale: normalized.sourceLocale,
    targetLocales: normalized.targetLocales,
  };
}

export function toProjectPayload(
  values: ProjectFormValues,
  options: { mode: "create" },
): ProjectCreatePayload;
export function toProjectPayload(
  values: ProjectFormValues,
  options: {
    mode: "edit";
    includeLocales?: boolean;
    includeMetadata?: boolean;
    includeDueAt?: boolean;
  },
): ProjectUpdatePayload;
export function toProjectPayload(
  values: ProjectFormValues,
  options: {
    mode: "create" | "edit";
    includeLocales?: boolean;
    includeMetadata?: boolean;
    includeDueAt?: boolean;
  },
): ProjectCreatePayload | ProjectUpdatePayload {
  const payload = buildMetadataPayload(values);
  const includeLocales = options.includeLocales ?? options.mode === "create";
  const includeMetadata = options.includeMetadata ?? true;
  const identifier = values.identifier.trim().toUpperCase();

  if (options.mode === "edit") {
    const editPayload: ProjectUpdatePayload = {
      ...(includeMetadata ? payload : {}),
      ...(identifier ? { identifier } : {}),
      ...(options.includeDueAt ? { dueAt: values.dueAt ?? null } : {}),
    };
    if (!includeLocales) {
      return editPayload;
    }
    return {
      ...editPayload,
      ...buildLocalePayload(values),
    };
  }

  if (!includeLocales) {
    return payload;
  }

  return {
    ...payload,
    ...buildLocalePayload(values),
    ...(values.templateId ? { templateId: values.templateId } : {}),
    ...(values.dueAt ? { dueAt: values.dueAt } : {}),
    ...(values.customFields && Object.keys(values.customFields).length > 0
      ? { customFields: values.customFields }
      : {}),
    ...(values.copyFromProjectId
      ? { copyFromProjectId: values.copyFromProjectId, copyAccess: values.copyAccess ?? false }
      : {}),
  };
}

/**
 * What a person changed in the form they opened for a project. The row can be older than the
 * project, so what they left alone is not sent: it would undo somebody else's change. Null when
 * nothing changed.
 */
export function toProjectChanges(
  project: EditableProject,
  values: ProjectFormValues,
  options: { includeLocales?: boolean; includeMetadata?: boolean; includeDueAt?: boolean },
): ProjectUpdatePayload | null {
  const before: ProjectUpdatePayload = toProjectPayload(createProjectFormFromRow(project), {
    ...options,
    mode: "edit",
  });
  // The form suggests languages to a project without any. Those are not saved yet.
  if (!project.sourceLocale) delete before.sourceLocale;
  if (!project.targetLocales?.length) delete before.targetLocales;
  const after = toProjectPayload(values, { ...options, mode: "edit" });
  const changes = Object.entries(after).filter(
    ([field, value]) =>
      JSON.stringify(value) !== JSON.stringify(before[field as keyof ProjectUpdatePayload]),
  );
  return changes.length > 0 ? (Object.fromEntries(changes) as ProjectUpdatePayload) : null;
}

export type ProjectSettingsSection = "general" | "styleGuide" | "locales";

function normalizedText(value: string | undefined) {
  return (value ?? "").trim();
}

function normalizedIdentifier(value: string) {
  return value.trim().toUpperCase();
}

function normalizedLocaleList(locales: string[]) {
  return locales
    .map((locale) => canonicalizeLocale(locale) ?? locale.trim())
    .filter((locale) => locale.length > 0)
    .toSorted((a, b) => a.localeCompare(b));
}

export function projectFormLocalesEqual(left: string[], right: string[]) {
  const canonicalLeft = normalizedLocaleList(left);
  const canonicalRight = normalizedLocaleList(right);
  if (canonicalLeft.length !== canonicalRight.length) {
    return false;
  }
  return canonicalLeft.every((locale, index) => locale === canonicalRight[index]);
}

const PROJECT_FORM_FIELDS = [
  "name",
  "identifier",
  "description",
  "translationContext",
  "sourceLocale",
  "targetLocales",
  "templateId",
  "copyAccess",
  "dueAt",
] as const satisfies readonly Exclude<keyof ProjectFormValues, "customFields">[];

function projectFormFieldIsDirty(
  // The dialog keeps what people type into the custom fields apart, and asks about it itself.
  field: Exclude<keyof ProjectFormValues, "customFields">,
  values: ProjectFormValues,
  baseline: ProjectFormValues,
) {
  if (field === "targetLocales") {
    return !projectFormLocalesEqual(values.targetLocales, baseline.targetLocales);
  }

  if (field === "copyAccess") {
    return (values.copyAccess ?? false) !== (baseline.copyAccess ?? false);
  }

  if (field === "sourceLocale") {
    const left = canonicalizeLocale(values.sourceLocale) ?? values.sourceLocale.trim();
    const right = canonicalizeLocale(baseline.sourceLocale) ?? baseline.sourceLocale.trim();
    return left !== right;
  }

  if (field === "identifier") {
    return normalizedIdentifier(values.identifier) !== normalizedIdentifier(baseline.identifier);
  }

  if (field === "dueAt") {
    return (values.dueAt ?? null) !== (baseline.dueAt ?? null);
  }

  return normalizedText(values[field]) !== normalizedText(baseline[field]);
}

/** Whether closing the form would lose something the user entered. */
export function projectFormIsDirty(values: ProjectFormValues, baseline: ProjectFormValues) {
  return PROJECT_FORM_FIELDS.some((field) => projectFormFieldIsDirty(field, values, baseline));
}

export function projectSettingsSectionIsDirty(
  section: ProjectSettingsSection,
  values: ProjectFormValues,
  baseline: ProjectFormValues,
  options?: { identifierOnly?: boolean },
) {
  switch (section) {
    case "general":
      if (options?.identifierOnly) {
        return projectFormFieldIsDirty("identifier", values, baseline);
      }
      return (
        projectFormFieldIsDirty("name", values, baseline) ||
        projectFormFieldIsDirty("identifier", values, baseline) ||
        projectFormFieldIsDirty("description", values, baseline)
      );
    case "styleGuide":
      return projectFormFieldIsDirty("translationContext", values, baseline);
    case "locales":
      return (
        projectFormFieldIsDirty("sourceLocale", values, baseline) ||
        projectFormFieldIsDirty("targetLocales", values, baseline)
      );
  }
}

const PROJECT_SETTINGS_SECTION_FIELDS: Record<ProjectSettingsSection, (keyof ProjectFormValues)[]> =
  {
    general: ["name", "identifier", "description"],
    styleGuide: ["translationContext"],
    locales: ["sourceLocale", "targetLocales"],
  };

export function validateProjectSettingsSection(
  section: ProjectSettingsSection,
  values: ProjectFormValues,
  options?: { requireIdentifier?: boolean; intl?: ProjectFormIntl },
): ProjectFormErrors {
  const allErrors = validateProjectForm(values, {
    requireLocales: section === "locales",
    requireIdentifier: section === "general" && (options?.requireIdentifier ?? true),
    intl: options?.intl,
  });
  const errors: ProjectFormErrors = {};

  for (const field of PROJECT_SETTINGS_SECTION_FIELDS[section]) {
    const message = allErrors[field];
    if (message) {
      errors[field] = message;
    }
  }

  return errors;
}

export function mergeProjectSettingsSectionErrors(
  current: ProjectFormErrors,
  section: ProjectSettingsSection,
  nextErrors: ProjectFormErrors,
): ProjectFormErrors {
  const next = { ...current };

  for (const field of PROJECT_SETTINGS_SECTION_FIELDS[section]) {
    if (nextErrors[field]) {
      next[field] = nextErrors[field];
    } else {
      delete next[field];
    }
  }

  return next;
}

export function toProjectSectionPayload(
  values: ProjectFormValues,
  section: ProjectSettingsSection,
  options?: { identifierOnly?: boolean },
): ProjectUpdatePayload {
  switch (section) {
    case "general": {
      const identifier = values.identifier.trim().toUpperCase();
      if (options?.identifierOnly) {
        return identifier ? { identifier } : {};
      }
      return {
        name: values.name.trim(),
        description: values.description.trim(),
        ...(identifier ? { identifier } : {}),
      };
    }
    case "styleGuide":
      return {
        translationContext: values.translationContext.trim(),
      };
    case "locales":
      return buildLocalePayload(values);
  }
}

export function applyProjectSettingsSection(
  current: ProjectFormValues,
  saved: ProjectFormValues,
  section: ProjectSettingsSection,
): ProjectFormValues {
  switch (section) {
    case "general":
      return {
        ...current,
        name: saved.name.trim(),
        identifier: saved.identifier.trim().toUpperCase(),
        description: saved.description.trim(),
      };
    case "styleGuide":
      return {
        ...current,
        translationContext: saved.translationContext.trim(),
      };
    case "locales":
      return {
        ...current,
        sourceLocale: saved.sourceLocale,
        targetLocales: [...saved.targetLocales],
      };
  }
}

export function reconcileProjectForm(
  current: ProjectFormValues,
  baseline: ProjectFormValues,
  project: EditableProject,
): { values: ProjectFormValues; baseline: ProjectFormValues } {
  const nextBaseline = createProjectSettingsForm(project);

  return {
    baseline: nextBaseline,
    values: {
      name: projectFormFieldIsDirty("name", current, baseline) ? current.name : nextBaseline.name,
      identifier: projectFormFieldIsDirty("identifier", current, baseline)
        ? current.identifier
        : nextBaseline.identifier,
      description: projectFormFieldIsDirty("description", current, baseline)
        ? current.description
        : nextBaseline.description,
      translationContext: projectFormFieldIsDirty("translationContext", current, baseline)
        ? current.translationContext
        : nextBaseline.translationContext,
      sourceLocale: projectFormFieldIsDirty("sourceLocale", current, baseline)
        ? current.sourceLocale
        : nextBaseline.sourceLocale,
      targetLocales: projectFormFieldIsDirty("targetLocales", current, baseline)
        ? current.targetLocales
        : nextBaseline.targetLocales,
    },
  };
}

export function projectFormRequiresLocales(mode: "create" | "edit", source: ProjectSource) {
  return mode === "create" || source === "native";
}
