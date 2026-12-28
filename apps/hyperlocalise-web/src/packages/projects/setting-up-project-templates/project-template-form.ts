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
import type { ProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import type { IntlShape } from "@formatjs/intl";

import { normalizeProjectLocales } from "@/lib/i18n/locales";
import {
  MAX_PLACEHOLDER_PATTERNS,
  validatePlaceholderPattern,
} from "@/lib/i18n/placeholder-patterns";
import {
  DEFAULT_PRETRANSLATION_POLICY,
  type PretranslationPolicy,
} from "@/lib/projects/pretranslation-policy";
import type {
  ApprovedTranslationsOnSourceChange,
  ProjectDeliveryRequirement,
} from "@/packages/projects/setting-editor-behavior/editor-behavior";
import type { MemoryAttachmentRole } from "@/packages/projects/using-translation-memories/project-memory";
import type { QaCheckPolicy } from "@/packages/qa/setting-checks/qa-policy";
import type { QaScoringPolicy } from "@/packages/qa/setting-checks/qa-scoring";

import { projectTemplateFormMessages as messages } from "./project-template-form.messages";

/** How projects made from a template use one of its memories. */
export type ProjectTemplateMemoryRole = { role: MemoryAttachmentRole; autoPromote: boolean };

/** The settings that a new project starts with. */
export type ProjectTemplate = {
  id: string;
  name: string;
  description: string;
  sourceLocale: string;
  targetLocales: string[];
  projectDescription: string;
  translationContext: string;
  teamId: string | null;
  automaticallyGroupIdenticalStrings: boolean;
  sourceTextEditable: boolean;
  /** Off when it is left out. */
  sourceReviewRequired?: boolean;
  approvedTranslationsOnSourceChange: ApprovedTranslationsOnSourceChange;
  /** `any` when it is left out. */
  deliveryRequirement?: ProjectDeliveryRequirement;
  pretranslation: PretranslationPolicy;
  /** Highest priority first. */
  memoryIds: string[];
  /** By memory ID. Empty on templates saved before memories had roles. */
  memoryRoles: Record<string, ProjectTemplateMemoryRole>;
  /** Highest priority first. */
  glossaryIds: string[];
  defaultJobTemplateId: string | null;
  /** Null keeps the project default, also for the scoring. */
  qaCheckPolicy: QaCheckPolicy | null;
  qaScoringPolicy: QaScoringPolicy | null;
  placeholderPatterns?: string[];
};

export type ProjectTemplateBody = Omit<ProjectTemplate, "id">;

export const PROJECT_TEMPLATE_NAME_MAX = 200;
export const PROJECT_TEMPLATE_DESCRIPTION_MAX = 2_000;
export const PROJECT_TEMPLATE_PROJECT_DESCRIPTION_MAX = 10_000;
export const PROJECT_TEMPLATE_TRANSLATION_CONTEXT_MAX = 20_000;
export const PROJECT_TEMPLATE_RESOURCES_MAX = 50;

export type ProjectTemplateFormValues = {
  name: string;
  description: string;
  sourceLocale: string;
  targetLocales: string[];
  projectDescription: string;
  translationContext: string;
  teamId: string | null;
  automaticallyGroupIdenticalStrings: boolean;
  sourceTextEditable: boolean;
  sourceReviewRequired: boolean;
  approvedTranslationsOnSourceChange: ApprovedTranslationsOnSourceChange;
  /** What new projects ask of a translation before delivering it. */
  deliveryRequirement: ProjectDeliveryRequirement;
  /** How new projects' translation jobs fill strings before the model runs. */
  pretranslation: PretranslationPolicy;
  /** Highest priority first. */
  memoryIds: string[];
  /** Each selected memory's role in new projects, by memory ID. */
  memoryRoles: Record<string, ProjectTemplateMemoryRole>;
  /** Highest priority first. */
  glossaryIds: string[];
  /** The job template new projects preselect when creating jobs. */
  defaultJobTemplateId: string | null;
  /** QA checks copied to new projects; null keeps the project default. */
  qaCheckPolicy: QaCheckPolicy | null;
  /** QA scoring copied to new projects; null keeps the project default. */
  qaScoringPolicy: QaScoringPolicy | null;
  /** Custom placeholder regular expressions, one per line. */
  placeholderPatterns: string;
};

export type ProjectTemplateFormErrors = Partial<Record<keyof ProjectTemplateFormValues, string>>;

/** A glossary the template can attach; only glossaries in the source locale fit. */
export type ProjectTemplateGlossaryOption = {
  id: string;
  name: string;
  sourceLocale: string;
  icon?: ProjectIcon | null;
};

export function createEmptyProjectTemplateForm(): ProjectTemplateFormValues {
  return {
    name: "",
    description: "",
    sourceLocale: "en-US",
    targetLocales: [],
    projectDescription: "",
    translationContext: "",
    teamId: null,
    automaticallyGroupIdenticalStrings: false,
    sourceTextEditable: false,
    sourceReviewRequired: false,
    approvedTranslationsOnSourceChange: "needs_review",
    deliveryRequirement: "any",
    pretranslation: { ...DEFAULT_PRETRANSLATION_POLICY },
    memoryIds: [],
    memoryRoles: {},
    glossaryIds: [],
    defaultJobTemplateId: null,
    qaCheckPolicy: null,
    qaScoringPolicy: null,
    placeholderPatterns: "",
  };
}

export function projectTemplateFormFromRecord(
  template: ProjectTemplate,
  canWrite: (memoryId: string) => boolean = () => true,
): ProjectTemplateFormValues {
  return {
    name: template.name,
    description: template.description,
    sourceLocale: template.sourceLocale,
    targetLocales: [...template.targetLocales],
    projectDescription: template.projectDescription,
    translationContext: template.translationContext,
    teamId: template.teamId,
    automaticallyGroupIdenticalStrings: template.automaticallyGroupIdenticalStrings,
    sourceTextEditable: template.sourceTextEditable,
    sourceReviewRequired: template.sourceReviewRequired ?? false,
    approvedTranslationsOnSourceChange: template.approvedTranslationsOnSourceChange,
    deliveryRequirement: template.deliveryRequirement ?? "any",
    pretranslation: { ...(template.pretranslation ?? DEFAULT_PRETRANSLATION_POLICY) },
    memoryIds: [...template.memoryIds],
    memoryRoles: templateMemoryRoles(template, canWrite),
    glossaryIds: [...template.glossaryIds],
    defaultJobTemplateId: template.defaultJobTemplateId ?? null,
    qaCheckPolicy: template.qaCheckPolicy ?? null,
    qaScoringPolicy: template.qaScoringPolicy ?? null,
    placeholderPatterns: (template.placeholderPatterns ?? []).join("\n"),
  };
}

/** The placeholder patterns typed one per line, without blank lines or repeats. */
export function parsePlaceholderPatternLines(text: string): string[] {
  const patterns: string[] = [];
  for (const line of text.split(/\r?\n/u)) {
    if (line.trim() !== "" && !patterns.includes(line)) {
      patterns.push(line);
    }
  }
  return patterns;
}

const DEFAULT_MEMORY_ROLE: ProjectTemplateMemoryRole = { role: "reference", autoPromote: true };

/**
 * The template's memory roles. A template saved before roles has none: the first memory that can
 * take writes (an active native one) is then the working memory and the others are reference,
 * which is what new projects got.
 */
function templateMemoryRoles(
  template: ProjectTemplate,
  canWrite: (memoryId: string) => boolean,
): Record<string, ProjectTemplateMemoryRole> {
  const saved = template.memoryRoles ?? {};
  if (Object.keys(saved).length > 0) {
    return { ...saved };
  }
  const working = template.memoryIds.find(canWrite);
  return Object.fromEntries(
    template.memoryIds.map((id) => [
      id,
      { role: id === working ? "working" : "reference", autoPromote: true },
    ]),
  );
}

/** A selected memory's role; reference when none is set. */
export function memoryRoleOf(
  values: Pick<ProjectTemplateFormValues, "memoryRoles">,
  memoryId: string,
): ProjectTemplateMemoryRole {
  return values.memoryRoles[memoryId] ?? DEFAULT_MEMORY_ROLE;
}

/**
 * Adds or removes a memory. A memory that can take writes, added while no selected memory is
 * working, becomes the working memory, so new projects keep somewhere to store approved
 * translations. An external, draft or archived memory is added as reference.
 */
export function toggleTemplateMemory(
  values: Pick<ProjectTemplateFormValues, "memoryIds" | "memoryRoles">,
  memoryId: string,
  canWrite: (memoryId: string) => boolean = () => true,
): Pick<ProjectTemplateFormValues, "memoryIds" | "memoryRoles"> {
  const memoryIds = toggleOrderedId(values.memoryIds, memoryId);
  const memoryRoles = { ...values.memoryRoles };
  if (memoryIds.includes(memoryId)) {
    const hasWorking = values.memoryIds.some((id) => memoryRoles[id]?.role === "working");
    const role = hasWorking || !canWrite(memoryId) ? "reference" : "working";
    memoryRoles[memoryId] = { role, autoPromote: true };
  } else {
    delete memoryRoles[memoryId];
  }
  return { memoryIds, memoryRoles };
}

/** Sets a selected memory's role or its auto-promote switch. */
export function setTemplateMemoryRole(
  memoryRoles: Record<string, ProjectTemplateMemoryRole>,
  memoryId: string,
  change: { role?: MemoryAttachmentRole; autoPromote?: boolean },
): Record<string, ProjectTemplateMemoryRole> {
  const current = memoryRoles[memoryId] ?? DEFAULT_MEMORY_ROLE;
  return { ...memoryRoles, [memoryId]: { ...current, ...change } };
}

/** Adds the ID at the end (lowest priority) or removes it, keeping the others in order. */
export function toggleOrderedId(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
}

/** Drops glossaries whose source locale no longer matches, as the server would reject them. */
export function keepGlossariesForSourceLocale(
  glossaryIds: readonly string[],
  glossaries: readonly ProjectTemplateGlossaryOption[],
  sourceLocale: string,
): string[] {
  const localeById = new Map(glossaries.map((glossary) => [glossary.id, glossary.sourceLocale]));
  return glossaryIds.filter((id) => {
    const locale = localeById.get(id);
    return locale === undefined || locale === sourceLocale;
  });
}

export function validateProjectTemplateForm(
  values: ProjectTemplateFormValues,
  intl: Pick<IntlShape, "formatMessage">,
): ProjectTemplateFormErrors {
  const errors: ProjectTemplateFormErrors = {};
  const name = values.name.trim();
  if (!name) {
    errors.name = intl.formatMessage(messages.nameRequired);
  } else if (name.length > PROJECT_TEMPLATE_NAME_MAX) {
    errors.name = intl.formatMessage(messages.tooLong, { max: PROJECT_TEMPLATE_NAME_MAX });
  }
  if (values.description.length > PROJECT_TEMPLATE_DESCRIPTION_MAX) {
    errors.description = intl.formatMessage(messages.tooLong, {
      max: PROJECT_TEMPLATE_DESCRIPTION_MAX,
    });
  }
  if (values.projectDescription.length > PROJECT_TEMPLATE_PROJECT_DESCRIPTION_MAX) {
    errors.projectDescription = intl.formatMessage(messages.tooLong, {
      max: PROJECT_TEMPLATE_PROJECT_DESCRIPTION_MAX,
    });
  }
  if (values.translationContext.length > PROJECT_TEMPLATE_TRANSLATION_CONTEXT_MAX) {
    errors.translationContext = intl.formatMessage(messages.tooLong, {
      max: PROJECT_TEMPLATE_TRANSLATION_CONTEXT_MAX,
    });
  }
  const locales = normalizeProjectLocales({
    sourceLocale: values.sourceLocale,
    targetLocales: values.targetLocales,
  });
  if ("error" in locales) {
    if (locales.error === "invalid_source_locale") {
      errors.sourceLocale = intl.formatMessage(messages.invalidSourceLocale);
    } else if (locales.error === "source_in_targets") {
      errors.targetLocales = intl.formatMessage(messages.sourceInTargets);
    } else {
      errors.targetLocales = intl.formatMessage(messages.targetLocalesRequired);
    }
  }
  if (values.memoryIds.length > PROJECT_TEMPLATE_RESOURCES_MAX) {
    errors.memoryIds = intl.formatMessage(messages.tooManyResources, {
      max: PROJECT_TEMPLATE_RESOURCES_MAX,
    });
  }
  if (values.glossaryIds.length > PROJECT_TEMPLATE_RESOURCES_MAX) {
    errors.glossaryIds = intl.formatMessage(messages.tooManyResources, {
      max: PROJECT_TEMPLATE_RESOURCES_MAX,
    });
  }
  const placeholderPatterns = parsePlaceholderPatternLines(values.placeholderPatterns);
  if (placeholderPatterns.length > MAX_PLACEHOLDER_PATTERNS) {
    errors.placeholderPatterns = intl.formatMessage(messages.tooManyPlaceholderPatterns, {
      max: MAX_PLACEHOLDER_PATTERNS,
    });
  } else {
    const invalidPattern = placeholderPatterns.find(
      (pattern) => validatePlaceholderPattern(pattern) !== null,
    );
    if (invalidPattern !== undefined) {
      errors.placeholderPatterns = intl.formatMessage(messages.invalidPlaceholderPattern, {
        pattern: invalidPattern,
      });
    }
  }
  return errors;
}

/** The full body for create or update. Call after validateProjectTemplateForm passes. */
export function toProjectTemplateBody(values: ProjectTemplateFormValues): ProjectTemplateBody {
  const locales = normalizeProjectLocales({
    sourceLocale: values.sourceLocale,
    targetLocales: values.targetLocales,
  });
  if ("error" in locales) {
    throw new Error(locales.error);
  }
  return {
    name: values.name.trim(),
    description: values.description.trim(),
    sourceLocale: locales.sourceLocale,
    targetLocales: locales.targetLocales,
    projectDescription: values.projectDescription.trim(),
    translationContext: values.translationContext.trim(),
    teamId: values.teamId,
    automaticallyGroupIdenticalStrings: values.automaticallyGroupIdenticalStrings,
    sourceTextEditable: values.sourceTextEditable,
    sourceReviewRequired: values.sourceReviewRequired,
    approvedTranslationsOnSourceChange: values.approvedTranslationsOnSourceChange,
    deliveryRequirement: values.deliveryRequirement,
    pretranslation: values.pretranslation,
    memoryIds: values.memoryIds,
    memoryRoles: Object.fromEntries(values.memoryIds.map((id) => [id, memoryRoleOf(values, id)])),
    glossaryIds: values.glossaryIds,
    defaultJobTemplateId: values.defaultJobTemplateId,
    qaCheckPolicy: values.qaCheckPolicy,
    qaScoringPolicy: values.qaScoringPolicy,
    placeholderPatterns: parsePlaceholderPatternLines(values.placeholderPatterns),
  };
}
