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
import type { IntlShape } from "react-intl";

import { getVisualWorkflowDataEdgeBinding } from "@/lib/visual-workflows/editor/visual-workflow-data-ports";
import { upstreamNodeIds } from "@/lib/visual-workflows/editor/visual-workflow-upstream-fields";
import type {
  VisualNodeConfig,
  VisualWorkflowRfEdge,
  VisualWorkflowRfNode,
  VisualWorkScope,
  VisualWorkScopeFiles,
  VisualWorkScopeLanguages,
  VisualWorkScopeStrings,
  VisualWorkSplit,
} from "@/lib/visual-workflows/schema/types";

import { workScopeMessages as messages } from "./work-scope.messages";

/**
 * The "What" of a work step: the files, languages and strings it works on (`config.scope`). The
 * settings panel shows it as a sentence and the step's card in short form; both read from here.
 */
export type WorkStepConfig = Extract<
  VisualNodeConfig,
  {
    kind:
      | "action.machine_translate"
      | "action.create_task"
      | "action.apply_job_template"
      | "action.check_progress"
      | "action.run_qa";
  }
>;

type WorkStepNode = Pick<VisualWorkflowRfNode, "id" | "data">;

/** What a step added from the picker starts with: what the run is about, in every language. */
export const DEFAULT_WORK_SCOPE: VisualWorkScope = {
  files: { mode: "trigger" },
  languages: { mode: "project" },
  strings: { state: "all" },
};

/** Languages a sentence names before it sums up the rest. */
const NAMED_LANGUAGES = 3;
const SHORT_NAMED_LANGUAGES = 2;
/** How many steps "the same files as an earlier step" is followed through. */
const MAX_STEP_HOPS = 20;

export function isWorkStepConfig(config: VisualNodeConfig): config is WorkStepConfig {
  return (
    config.kind === "action.machine_translate" ||
    config.kind === "action.create_task" ||
    config.kind === "action.apply_job_template" ||
    config.kind === "action.check_progress" ||
    config.kind === "action.run_qa"
  );
}

/** The step's scope, unless it is a Run QA step that checks one typed text pair. */
export function workStepScope(config: VisualNodeConfig): VisualWorkScope | undefined {
  if (!isWorkStepConfig(config) || !config.scope) return undefined;
  if (config.kind === "action.run_qa" && config.mode === "inline") return undefined;
  return config.scope;
}

/** The config a new step starts with: the catalog's defaults, and a What line on a work step. */
export function withDefaultWorkScope(config: VisualNodeConfig): VisualNodeConfig {
  return isWorkStepConfig(config) && !config.scope
    ? { ...config, scope: DEFAULT_WORK_SCOPE }
    : config;
}

function listText(text: string): string[] {
  return text
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/** The template text a wire into one of the step's settings stands for. */
function wiredTemplate(
  node: WorkStepNode,
  edges: readonly VisualWorkflowRfEdge[],
  portId: string,
): string | undefined {
  const stored = node.data.inputs?.[portId];
  if (stored?.kind === "template") return stored.template;
  if (stored?.kind === "literal" && typeof stored.value === "string") return stored.value;
  const reference =
    getVisualWorkflowDataEdgeBinding({ nodeId: node.id, portId, edges }) ??
    (stored?.kind === "reference" ? stored : undefined);
  if (!reference) return undefined;
  const path = reference.path.join(".");
  return reference.nodeId === "$trigger"
    ? `{{ trigger.${path} }}`
    : `{{ nodes.${reference.nodeId}.${path} }}`;
}

/**
 * The scope that says what a step without one does today: its one file (or the trigger's, or the
 * whole project where an empty file meant that), its listed languages or all of them, and every
 * string.
 */
export function scopeFromStepFields(
  node: WorkStepNode,
  edges: readonly VisualWorkflowRfEdge[] = [],
): VisualWorkScope {
  const config = node.data.config;
  if (!isWorkStepConfig(config)) return DEFAULT_WORK_SCOPE;
  const file = (wiredTemplate(node, edges, "sourceFileId") ?? config.sourceFileId ?? "").trim();
  const locales = (
    wiredTemplate(node, edges, "targetLocales") ??
    config.targetLocales ??
    ""
  ).trim();
  // Counting and checking read an empty file as the whole project; the other steps need a file.
  const emptyFileIsProject =
    config.kind === "action.check_progress" || config.kind === "action.run_qa";
  const files: VisualWorkScopeFiles = !file
    ? emptyFileIsProject
      ? { mode: "project" }
      : { mode: "trigger" }
    : /^\{\{\s*trigger\.sourceFileId\s*\}\}$/.test(file)
      ? { mode: "trigger" }
      : file.includes("{{")
        ? { mode: "value", template: file }
        : { mode: "picked", sourceFileIds: [file] };
  const languages: VisualWorkScopeLanguages = !locales
    ? { mode: "project" }
    : locales.includes("{{")
      ? { mode: "value", template: locales }
      : { mode: "only", locales: listText(locales) };
  return { files, languages, strings: { state: "all" } };
}

/** The steps before this one that have a What line, in the order the canvas holds them. */
export function earlierWorkSteps(
  nodeId: string,
  nodes: readonly VisualWorkflowRfNode[],
  edges: readonly VisualWorkflowRfEdge[],
): VisualWorkflowRfNode[] {
  const upstream = upstreamNodeIds(nodeId, edges);
  return nodes.filter(
    (node) => upstream.has(node.id) && workStepScope(node.data.config) !== undefined,
  );
}

/**
 * The scope to count: the step's own, with "the same files as an earlier step" replaced by that
 * step's files, which is what the count route asks for. Null when the chain leads nowhere.
 */
export function countableScope(
  scope: VisualWorkScope,
  nodes: readonly WorkStepNode[],
): VisualWorkScope | null {
  let files = scope.files;
  const seen = new Set<string>();
  for (let hop = 0; files.mode === "step" && hop < MAX_STEP_HOPS; hop++) {
    const nodeId = files.nodeId;
    if (seen.has(nodeId)) return null;
    seen.add(nodeId);
    const source = nodes.find((node) => node.id === nodeId);
    const sourceScope = source ? workStepScope(source.data.config) : undefined;
    if (!sourceScope) return null;
    files = sourceScope.files;
  }
  if (files.mode === "step") return null;
  return { ...scope, files };
}

/**
 * Why a scope cannot be counted before a run: a part is read from a value only a run has, or a
 * part still has nothing chosen. Null when it can be counted.
 */
export function uncountableReason(scope: VisualWorkScope): "value" | "empty" | null {
  const { files, languages } = scope;
  if (files.mode === "value" || languages.mode === "value") return "value";
  if (files.mode === "patterns" && !files.patterns.some((entry) => entry.trim())) return "empty";
  if (files.mode === "picked" && files.sourceFileIds.length === 0) return "empty";
  if (languages.mode === "only" && languages.locales.length === 0) return "empty";
  if ((languages.mode === "group" || languages.mode === "except_group") && !languages.groupId) {
    return "empty";
  }
  return null;
}

/**
 * The project a step's count reads: its own, or the trigger's when the step takes the project
 * from the trigger. Undefined when it is only known in a run.
 */
export function workStepProjectId(
  config: VisualNodeConfig,
  nodes: readonly Pick<VisualWorkflowRfNode, "data">[],
): string | undefined {
  const projectId = "projectId" in config ? (config.projectId ?? "").trim() : "";
  if (!projectId) return undefined;
  if (!projectId.includes("{{")) return projectId;
  if (!/^\{\{\s*trigger\.projectId\s*\}\}$/.test(projectId)) return undefined;
  for (const node of nodes) {
    const trigger = node.data.config;
    if (
      (trigger.kind === "trigger.source_upload" || trigger.kind === "trigger.job_changed") &&
      trigger.projectId
    ) {
      return trigger.projectId;
    }
  }
  return undefined;
}

/** How many tasks a split makes of what the scope covers now. */
export function taskCountForSplit(
  split: VisualWorkSplit,
  counts: { files: number; languages: number },
): number {
  if (counts.files === 0 || counts.languages === 0) return 0;
  switch (split) {
    case "language":
      return counts.languages;
    case "file":
      return counts.files;
    case "file_and_language":
      return counts.files * counts.languages;
    case "all":
      return 1;
  }
}

/** Whether the strings part chooses some strings instead of whole files. */
export function narrowsStrings(strings: VisualWorkScopeStrings): boolean {
  return (
    strings.state !== "all" ||
    strings.changedInBatch === true ||
    (strings.tags ?? []).length > 0 ||
    (strings.keys ?? []).length > 0
  );
}

/** The text Opens after stores to wait for an earlier step's work. */
export function afterStepTemplate(nodeId: string): string {
  return `{{ nodes.${nodeId}.jobIds }}`;
}

/** The earlier step an Opens after value waits for, when the value is one the picker writes. */
export function afterStepNodeId(value: string): string | undefined {
  return /^\{\{\s*nodes\.([\w-]+)\.jobIds\s*\}\}$/.exec(value.trim())?.[1];
}

export type WorkWhatLookups = {
  /** A step's name by id; undefined for a step no longer on the canvas. */
  stepName: (nodeId: string) => string | undefined;
  /** A language group's name by id; undefined while unknown or once deleted. */
  groupName?: (groupId: string) => string | undefined;
  /** A picked file's path by id, when the project's files are loaded. */
  fileName?: (sourceFileId: string) => string | undefined;
};

function localeName(intl: IntlShape, code: string): string {
  try {
    return intl.formatDisplayName(code, { type: "language" }) ?? code;
  } catch {
    return code;
  }
}

function nameLanguages(intl: IntlShape, locales: readonly string[], limit: number): string {
  const named = locales.slice(0, limit).map((code) => localeName(intl, code));
  const more = locales.length - named.length;
  if (more > 0) {
    return intl.formatMessage(messages.listAndMore, { list: named.join(", "), count: more });
  }
  return intl.formatList(named, { type: "conjunction" });
}

/** The files part as the sentence says it, such as "the files that started this run". */
export function describeFiles(
  intl: IntlShape,
  files: VisualWorkScopeFiles,
  lookups: WorkWhatLookups,
): string {
  switch (files.mode) {
    case "trigger":
      return intl.formatMessage(messages.filesTriggerPhrase);
    case "step": {
      const step = lookups.stepName(files.nodeId);
      return step
        ? intl.formatMessage(messages.filesStepPhrase, { step })
        : intl.formatMessage(messages.filesStepMissingPhrase);
    }
    case "patterns": {
      const patterns = files.patterns.filter((entry) => entry.trim());
      if (patterns.length === 0) return intl.formatMessage(messages.filesPatternsEmptyPhrase);
      return intl.formatMessage(messages.filesPatternsPhrase, {
        pattern: patterns[0]!,
        more: patterns.length - 1,
      });
    }
    case "picked": {
      const ids = files.sourceFileIds;
      if (ids.length === 0) return intl.formatMessage(messages.filesPickedEmptyPhrase);
      const only = ids.length === 1 ? lookups.fileName?.(ids[0]!) : undefined;
      return only ?? intl.formatMessage(messages.filesPickedPhrase, { count: ids.length });
    }
    case "project":
      return intl.formatMessage(messages.filesProjectPhrase);
    case "value":
      return intl.formatMessage(messages.filesValuePhrase);
  }
}

/** The languages part as the sentence says it, such as "all project languages". */
export function describeLanguages(
  intl: IntlShape,
  languages: VisualWorkScopeLanguages,
  lookups: WorkWhatLookups,
  limit = NAMED_LANGUAGES,
): string {
  switch (languages.mode) {
    case "project":
      return intl.formatMessage(messages.languagesProjectPhrase);
    case "only":
      return languages.locales.length === 0
        ? intl.formatMessage(messages.languagesOnlyEmptyPhrase)
        : nameLanguages(intl, languages.locales, limit);
    case "except":
      return languages.locales.length === 0
        ? intl.formatMessage(messages.languagesProjectPhrase)
        : intl.formatMessage(messages.languagesExceptPhrase, {
            languages: nameLanguages(intl, languages.locales, limit),
          });
    case "group":
    case "except_group": {
      const group = languages.groupId ? lookups.groupName?.(languages.groupId) : undefined;
      if (!group) {
        return intl.formatMessage(
          languages.mode === "group"
            ? messages.languagesGroupUnnamedPhrase
            : messages.languagesExceptGroupUnnamedPhrase,
        );
      }
      return intl.formatMessage(
        languages.mode === "group"
          ? messages.languagesGroupPhrase
          : messages.languagesExceptGroupPhrase,
        { group },
      );
    }
    case "value":
      return intl.formatMessage(messages.languagesValuePhrase);
  }
}

/** What a strings part adds to its state, each in a few words. */
function stringExtras(intl: IntlShape, strings: VisualWorkScopeStrings): string[] {
  const extras: string[] = [];
  if (strings.changedInBatch) extras.push(intl.formatMessage(messages.stringsChangedPhrase));
  const tags = strings.tags ?? [];
  if (tags.length > 0) {
    extras.push(intl.formatMessage(messages.stringsTaggedPhrase, { tags: tags.join(", ") }));
  }
  const keys = strings.keys ?? [];
  if (keys.length > 0) {
    extras.push(intl.formatMessage(messages.stringsKeysPhrase, { count: keys.length }));
  }
  return extras;
}

/** The strings part as the sentence says it, such as "strings not translated yet". */
export function describeStrings(intl: IntlShape, strings: VisualWorkScopeStrings): string {
  const state = intl.formatMessage(
    strings.state === "untranslated"
      ? messages.stringsUntranslatedPhrase
      : strings.state === "unapproved"
        ? messages.stringsUnapprovedPhrase
        : messages.stringsAllPhrase,
  );
  return [state, ...stringExtras(intl, strings)].join(" · ");
}

/** The word a step's sentence starts with: what it does with its files. */
export function workStepVerb(intl: IntlShape, config: WorkStepConfig): string {
  switch (config.kind) {
    case "action.machine_translate":
      return intl.formatMessage(messages.verbTranslate);
    case "action.create_task":
      return intl.formatMessage(
        config.step === "translate"
          ? messages.verbTranslate
          : config.step === "edit"
            ? messages.verbPostEdit
            : messages.verbProofread,
      );
    case "action.apply_job_template":
      return intl.formatMessage(messages.verbApplyTemplate);
    case "action.check_progress":
      return intl.formatMessage(messages.verbCount);
    case "action.run_qa":
      return intl.formatMessage(messages.verbCheck);
  }
}

export function splitLabelMessage(split: VisualWorkSplit) {
  switch (split) {
    case "language":
      return messages.splitLanguage;
    case "file":
      return messages.splitFile;
    case "file_and_language":
      return messages.splitFileAndLanguage;
    case "all":
      return messages.splitAll;
  }
}

/** One part of a step's What as its card lists it. */
export type WorkWhatCardRow = { label: string; value: string; needsChoice?: boolean };

/**
 * A step's What in short form for its card: files, languages, the strings when some are chosen,
 * and for a task how the work is divided. Empty for a step without a What line.
 */
export function describeWorkWhatRows(
  intl: IntlShape,
  config: VisualNodeConfig,
  lookups: WorkWhatLookups,
): WorkWhatCardRow[] {
  const scope = workStepScope(config);
  if (!scope || !isWorkStepConfig(config)) return [];
  const { files, languages, strings } = scope;
  const filesValue =
    files.mode === "trigger"
      ? intl.formatMessage(messages.filesTriggerShort)
      : files.mode === "project"
        ? intl.formatMessage(messages.filesProjectShort)
        : files.mode === "value"
          ? intl.formatMessage(messages.fromEarlierValueShort)
          : describeFiles(intl, files, lookups);
  const languagesValue =
    languages.mode === "project"
      ? intl.formatMessage(messages.languagesProjectShort)
      : languages.mode === "value"
        ? intl.formatMessage(messages.fromEarlierValueShort)
        : describeLanguages(intl, languages, lookups, SHORT_NAMED_LANGUAGES);
  const sentenceCase = (text: string) =>
    text.charAt(0).toLocaleUpperCase(intl.locale) + text.slice(1);
  const rows: WorkWhatCardRow[] = [
    {
      label: intl.formatMessage(messages.filesTitle),
      value: sentenceCase(filesValue),
      needsChoice:
        (files.mode === "picked" && files.sourceFileIds.length === 0) ||
        (files.mode === "patterns" && !files.patterns.some((entry) => entry.trim())) ||
        (files.mode === "step" && !lookups.stepName(files.nodeId)),
    },
    {
      label: intl.formatMessage(messages.languagesTitle),
      value: sentenceCase(languagesValue),
      needsChoice:
        (languages.mode === "only" && languages.locales.length === 0) ||
        ((languages.mode === "group" || languages.mode === "except_group") && !languages.groupId),
    },
  ];
  // Run QA and job templates work on whole files, so their strings part says nothing.
  if (
    config.kind !== "action.run_qa" &&
    config.kind !== "action.apply_job_template" &&
    narrowsStrings(strings)
  ) {
    rows.push({
      label: intl.formatMessage(messages.stringsTitle),
      value: sentenceCase(
        strings.state === "all"
          ? stringExtras(intl, strings).join(" · ")
          : describeStrings(intl, strings),
      ),
    });
  }
  if (config.kind === "action.create_task") {
    rows.push({
      label: intl.formatMessage(messages.splitLabel),
      value: intl.formatMessage(splitLabelMessage(config.split ?? "language")),
    });
  }
  return rows;
}
