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

import { formatModelName } from "@/lib/models/format-model-name";
import type {
  VisualAssignmentRule,
  VisualNodeConfig,
  VisualTaskStep,
} from "@/lib/visual-workflows/schema/types";

import { describeNotifySend } from "@/packages/workflows/setting-up-steps/notify-send-fields";
import { describeWorkWhatRows } from "@/packages/workflows/choosing-work/work-scope";
import { workScopeMessages } from "@/packages/workflows/choosing-work/work-scope.messages";
import { stepSummaryMessages as messages } from "./step-summary.messages";

/** One setting as the card lists it; `needsChoice` marks one still to set. */
export type StepSummaryRow = {
  label: string;
  value: string;
  needsChoice?: boolean;
};

export type StepSummary = {
  subtitle: string;
  rows: StepSummaryRow[];
};

/** Names the card shows in place of ids, and the earlier step a setting is wired from. */
export type StepSummaryLookups = {
  /** A step's name by id, or the trigger's for "$trigger"; undefined for a step not on the canvas. */
  stepName: (nodeId: string) => string | undefined;
  projectName: (projectId: string) => string | undefined;
  memberName: (workosUserId: string) => string | undefined;
  /** The step that fills this setting and the field it reads, or undefined when nothing does. */
  wiredFrom: (portId: string) => { step: string; field: string } | undefined;
  /** A language group's name by id, where the card knows the workspace's groups. */
  languageGroupName?: (groupId: string) => string | undefined;
};

/** Rules a Pick assignee card lists before it sums up the rest. */
const PICK_ASSIGNEE_LISTED_RULES = 3;
/** How much of a message a card shows. */
const MESSAGE_PREVIEW_LENGTH = 40;
const DURATION_UNITS: readonly (readonly [
  ms: number,
  unit: "day" | "hour" | "minute" | "second",
])[] = [
  [86_400_000, "day"],
  [3_600_000, "hour"],
  [60_000, "minute"],
  [1000, "second"],
];

function listLocales(intl: IntlShape, text: string): string[] {
  return text
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((code) => {
      try {
        return intl.formatDisplayName(code, { type: "language" }) ?? code;
      } catch {
        return code;
      }
    });
}

function preview(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > MESSAGE_PREVIEW_LENGTH
    ? `${flat.slice(0, MESSAGE_PREVIEW_LENGTH - 1)}…`
    : flat;
}

function formatDuration(intl: IntlShape, durationMs: number): string {
  for (const [unitMs, unit] of DURATION_UNITS) {
    if (durationMs >= unitMs && durationMs % unitMs === 0) {
      return intl.formatNumber(durationMs / unitMs, {
        style: "unit",
        unit,
        unitDisplay: "short",
      });
    }
  }
  return intl.formatNumber(durationMs, {
    style: "unit",
    unit: "millisecond",
    unitDisplay: "short",
  });
}

function taskStepSubtitle(step: VisualTaskStep) {
  return step === "translate"
    ? messages.taskTranslate
    : step === "edit"
      ? messages.taskEdit
      : messages.taskProofread;
}

/**
 * A setting that a wire or an earlier step can fill: its own value, the step that fills it, or
 * what is still missing.
 */
function settingValue(
  intl: IntlShape,
  lookups: StepSummaryLookups,
  portId: string,
  value: string | undefined,
  describe: (value: string) => string,
  empty: { text: string; needsChoice?: boolean },
): Pick<StepSummaryRow, "value" | "needsChoice"> {
  const source = lookups.wiredFrom(portId);
  if (source) return { value: intl.formatMessage(messages.fromStep, { step: source.step }) };
  const trimmed = value?.trim() ?? "";
  if (trimmed.startsWith("{{")) {
    const step = templateSourceStep(trimmed, lookups);
    return {
      value: step
        ? intl.formatMessage(messages.fromStep, { step })
        : intl.formatMessage(messages.fromEarlierStep),
    };
  }
  if (trimmed) return { value: describe(trimmed) };
  return { value: empty.text, needsChoice: empty.needsChoice };
}

/** The step a setting's \`{{ nodes.<id>.… }}\` or \`{{ trigger.… }}\` text reads from, by name. */
export function templateSourceStep(
  text: string,
  lookups: Pick<StepSummaryLookups, "stepName">,
): string | undefined {
  const match = /^\{\{\s*(?:nodes\.([\w-]+)|(trigger))\b/.exec(text.trim());
  if (!match) return undefined;
  return lookups.stepName(match[2] ? "$trigger" : match[1]!);
}

function ruleConditions(intl: IntlShape, rule: VisualAssignmentRule): string {
  const parts: string[] = [];
  const languages = listLocales(intl, rule.locales);
  if (languages.length > 0) parts.push(languages.join(", "));
  if (rule.jobTypes.length > 0) {
    parts.push(
      rule.jobTypes
        .map((type) =>
          intl.formatMessage(
            type === "translate"
              ? messages.translate
              : type === "edit"
                ? messages.postEdit
                : messages.proofread,
          ),
        )
        .join(", "),
    );
  }
  return parts.length > 0 ? parts.join(" · ") : intl.formatMessage(messages.anyWork);
}

function peopleCount(intl: IntlShape, ids: readonly string[]) {
  return ids.length > 0
    ? { value: intl.formatMessage(messages.people, { count: ids.length }) }
    : { value: intl.formatMessage(messages.noOneYet), needsChoice: true };
}

/** What a step's card says about it: a subtitle, and for the localisation steps, its settings. */
export function summarizeStep(
  intl: IntlShape,
  config: VisualNodeConfig,
  lookups: StepSummaryLookups,
): StepSummary {
  const t = (message: (typeof messages)[keyof typeof messages], values?: Record<string, unknown>) =>
    intl.formatMessage(message, values as Record<string, string | number>);
  const projectRow = (projectId: string | undefined, anyWhenEmpty: boolean) => ({
    label: t(messages.rowProject),
    ...settingValue(intl, lookups, "projectId", projectId, (id) => lookups.projectName(id) ?? id, {
      text: anyWhenEmpty ? t(messages.anyProject) : t(messages.chooseProject),
      needsChoice: !anyWhenEmpty,
    }),
  });

  // A work step with a What line lists its parts in place of its one file and languages.
  const whatRows = describeWorkWhatRows(intl, config, {
    stepName: lookups.stepName,
    groupName: lookups.languageGroupName,
  });

  switch (config.kind) {
    case "trigger.manual":
      return { subtitle: t(messages.onDemand), rows: [] };
    case "trigger.scheduled":
      return {
        subtitle: t(
          config.schedule.cadence === "hourly"
            ? messages.scheduleHourly
            : config.schedule.cadence === "weekly"
              ? messages.scheduleWeekly
              : messages.scheduleDaily,
        ),
        rows: [],
      };
    case "trigger.github":
      return { subtitle: config.branches[0] ?? "GitHub", rows: [] };
    case "trigger.source_upload": {
      const patterns = (config.pathPatterns ?? []).filter((pattern) => pattern.trim());
      return {
        subtitle: t(
          config.startRun === "batch" ? messages.startsOncePerSync : messages.startsWorkflow,
        ),
        rows: [
          projectRow(config.projectId, true),
          {
            label: t(messages.rowFiles),
            value: patterns.length > 0 ? patterns.join(", ") : t(messages.allFilesValue),
          },
          {
            label: t(messages.rowUploads),
            value: t(config.uploads === "new" ? messages.newFilesOnly : messages.newAndUpdated),
          },
        ],
      };
    }
    case "trigger.webhook":
      return { subtitle: t(messages.incomingPost), rows: [] };
    case "trigger.job_changed": {
      const filters =
        (config.eventTypes?.length ? 1 : 0) +
        (config.jobKinds?.length ? 1 : 0) +
        (config.toStatuses?.length ? 1 : 0);
      return {
        subtitle:
          filters > 0
            ? t(messages.jobChangeFiltered, { count: filters })
            : t(messages.anyJobChange),
        rows: [],
      };
    }
    case "action.http":
      return { subtitle: config.method, rows: [] };
    case "action.content_sync":
      return { subtitle: config.resourceKey.trim() || config.provider, rows: [] };
    case "action.create_pull_request":
      return { subtitle: config.repositoryFullName.trim() || config.provider, rows: [] };
    case "action.notify_slack":
      return {
        // A step that gathers its messages says so, since it does not send when it runs.
        subtitle: describeNotifySend(intl, config.send) ?? t(messages.slackMessage),
        rows: [
          {
            label: t(messages.rowChannel),
            ...settingValue(intl, lookups, "channelId", config.channelId, (id) => id, {
              text: t(messages.chooseChannel),
              needsChoice: true,
            }),
          },
          ...(config.message.trim()
            ? [{ label: t(messages.rowMessage), value: preview(config.message) }]
            : []),
        ],
      };
    case "action.notify_email":
      return {
        subtitle:
          describeNotifySend(intl, config.send) ??
          (config.from ? config.provider : t(messages.email)),
        rows: [],
      };
    case "action.create_issue":
      return {
        subtitle: t(
          config.tracker === "linear"
            ? messages.trackerLinear
            : config.tracker === "jira"
              ? messages.trackerJira
              : messages.noTracker,
        ),
        // The place is stored as an ID, which the card cannot name.
        rows: config.title.trim()
          ? [{ label: t(messages.rowTitle), value: preview(config.title) }]
          : [],
      };
    case "action.machine_translate":
      return {
        subtitle: config.model
          ? formatModelName(config.model.id)
          : t(messages.workspaceDefaultModel),
        rows: [
          ...(whatRows.length > 0
            ? whatRows
            : [
                {
                  label: t(messages.rowLanguages),
                  ...settingValue(
                    intl,
                    lookups,
                    "targetLocales",
                    config.targetLocales,
                    (text) => listLocales(intl, text).join(", "),
                    { text: t(messages.allProjectLanguages) },
                  ),
                },
              ]),
          {
            label: t(messages.rowTranslationMemory),
            value: t(config.useTranslationMemory === false ? messages.off : messages.on),
          },
        ],
      };
    case "action.create_translation_job":
      return {
        subtitle: t(config.sourceKind === "file" ? messages.storedFile : messages.textContent),
        rows: [],
      };
    case "action.create_task":
      return {
        subtitle: t(taskStepSubtitle(config.step)),
        rows: [
          ...whatRows,
          {
            label: t(messages.rowAssignee),
            // The assignee box is not used when people claim the task or something picks them.
            ...(config.assignmentMode === "rules"
              ? { value: intl.formatMessage(workScopeMessages.cardWhoRules) }
              : config.assignmentMode === "claim"
                ? { value: intl.formatMessage(workScopeMessages.cardWhoClaim) }
                : config.assignmentMode === "auto"
                  ? { value: intl.formatMessage(workScopeMessages.cardWhoAuto) }
                  : settingValue(
                      intl,
                      lookups,
                      "assigneeWorkosUserId",
                      config.assigneeWorkosUserId,
                      (id) => lookups.memberName(id) ?? id,
                      { text: t(messages.chooseSomeone), needsChoice: true },
                    )),
          },
          {
            label: t(messages.rowDue),
            value:
              config.dueAt?.trim() && !config.dueAt.trim().startsWith("{{")
                ? config.dueAt.trim()
                : config.dueInHours !== undefined
                  ? t(messages.dueInHours, { hours: config.dueInHours })
                  : config.dueAt?.trim()
                    ? t(messages.fromEarlierStep)
                    : t(messages.noDueDate),
          },
        ],
      };
    case "action.apply_job_template":
      return {
        subtitle: config.templateId
          ? t(messages.jobTemplateRevision, { revision: config.templateRevision ?? 1 })
          : t(messages.chooseJobTemplate),
        rows: [
          ...whatRows,
          {
            label: t(messages.rowDue),
            value: !config.dueAt?.trim()
              ? t(messages.noDueDate)
              : config.dueAt.trim().startsWith("{{")
                ? t(messages.fromEarlierStep)
                : config.dueAt.trim(),
          },
        ],
      };
    case "action.check_progress":
      return {
        subtitle: t(config.jobId.trim() ? messages.jobAndStrings : messages.strings),
        rows: whatRows,
      };
    case "action.run_qa":
      return {
        subtitle:
          config.mode === "inline"
            ? config.targetLocale || t(messages.translationPair)
            : config.projectId || lookups.wiredFrom("projectId")
              ? t(messages.projectQa)
              : t(messages.selectProject),
        rows: whatRows,
      };
    case "action.list_source_files":
      return { subtitle: config.pathPrefix.trim() || t(messages.allSourceFiles), rows: [] };
    case "action.list_review_work":
      return { subtitle: config.pathPrefix.trim() || t(messages.allFiles), rows: [] };
    case "action.promote_to_master_tm":
      return { subtitle: config.targetLocale.trim() || t(messages.allLanguages), rows: [] };
    case "action.translation_as_source":
      return {
        subtitle: t(config.destinationProjectId ? messages.sendToProject : messages.selectProject),
        rows: [],
      };
    case "action.find_string_context":
      return {
        subtitle: config.repositoryFullName.trim() || t(messages.onlyEnabledRepository),
        rows: [],
      };
    case "action.file_read":
      return {
        subtitle: t(config.encoding === "base64" ? messages.readBase64 : messages.readUtf8),
        rows: [],
      };
    case "action.file_write":
      return { subtitle: config.filename.trim() || t(messages.createStoredFile), rows: [] };
    case "action.file_convert":
      return {
        subtitle: t(messages.convertTo, { format: config.targetFormat.toUpperCase() }),
        rows: [],
      };
    case "action.update_job":
      return {
        subtitle: t(config.assigneeWorkosUserId.trim() ? messages.reassignJob : messages.updateJob),
        rows: [],
      };
    case "action.pick_assignee": {
      const listed = config.rules.slice(0, PICK_ASSIGNEE_LISTED_RULES);
      const hidden = config.rules.length - listed.length;
      return {
        subtitle: t(
          config.strategy === "first"
            ? messages.strategyFirst
            : config.strategy === "round_robin"
              ? messages.strategyRoundRobin
              : messages.strategyLeastBusy,
        ),
        rows: [
          ...listed.map((rule) => ({
            label: rule.name.trim() || ruleConditions(intl, rule),
            ...peopleCount(intl, rule.assigneeIds),
          })),
          ...(hidden > 0
            ? [{ label: t(messages.rowMoreRules, { count: hidden }), value: "" }]
            : []),
          {
            label: t(messages.rowEveryoneElse),
            value:
              config.fallbackAssigneeIds.length > 0
                ? t(messages.people, { count: config.fallbackAssigneeIds.length })
                : t(messages.stop),
          },
        ],
      };
    }
    case "action.crowdin_pre_translate":
      return {
        subtitle: t(
          config.method === "tm"
            ? messages.translationMemory
            : config.method === "mt"
              ? messages.machineTranslation
              : messages.ai,
        ),
        rows: [],
      };
    case "action.crowdin_create_task":
      return {
        subtitle: t(config.taskType === "translate" ? messages.translate : messages.proofread),
        rows: [],
      };
    case "action.crowdin_check_progress":
      return {
        subtitle: t(config.taskIds.trim() ? messages.tasksAndStrings : messages.strings),
        rows: [],
      };
    case "action.tms_create_job":
    case "action.tms_check_progress":
    case "action.tms_get_translations":
      return {
        subtitle: t(
          config.provider === "smartling"
            ? messages.tmsSmartling
            : config.provider === "phrase"
              ? messages.tmsPhrase
              : config.provider === "lokalise"
                ? messages.tmsLokalise
                : messages.noTms,
        ),
        rows: [],
      };
    case "logic.if":
      return {
        subtitle: t(config.condition.trim() ? messages.oneCondition : messages.noCondition),
        rows: [],
      };
    case "logic.switch":
      return { subtitle: t(messages.cases, { count: config.cases.length }), rows: [] };
    case "logic.set":
      return { subtitle: t(messages.fields, { count: config.assignments.length }), rows: [] };
    case "logic.create_object":
      return { subtitle: t(messages.fields, { count: config.fields.length }), rows: [] };
    case "logic.merge_objects":
      return { subtitle: t(messages.objects, { count: config.inputs.length }), rows: [] };
    case "logic.select_path":
      return {
        subtitle:
          config.path.length > 0
            ? config.path.map((segment) => String(segment)).join(" › ")
            : t(messages.noPath),
        rows: [],
      };
    case "logic.coalesce":
      return { subtitle: t(messages.orderedValues, { count: config.inputs.length }), rows: [] };
    case "logic.compare":
      return { subtitle: t(messages.compare), rows: [] };
    case "logic.json_parse":
      return { subtitle: t(messages.jsonParse), rows: [] };
    case "logic.json_stringify":
      return { subtitle: t(messages.jsonStringify), rows: [] };
    case "logic.schema_validate":
      return { subtitle: t(messages.schemaValidate), rows: [] };
    case "logic.text_template":
      return {
        subtitle: t(messages.placeholders, { count: config.placeholders.length }),
        rows: [],
      };
    case "logic.concatenate":
      return { subtitle: t(messages.segments, { count: config.segments.length }), rows: [] };
    case "ai.agent": {
      const toolCount = config.tools?.length ?? 0;
      return {
        subtitle:
          toolCount > 0 ? t(messages.agentToolCount, { count: toolCount }) : t(messages.toolsAgent),
        rows: [],
      };
    }
    case "ai.decide":
      return {
        subtitle: t(messages.decideQuestions, { count: config.questions.length }),
        rows: [],
      };
    case "logic.for_each": {
      // A loop fed the target locales of an earlier step goes through languages.
      const overLanguages = /locale/i.test(
        lookups.wiredFrom("collection")?.field ?? config.collection,
      );
      return {
        subtitle: t(overLanguages ? messages.forEachLanguage : messages.forEachItem),
        rows: [],
      };
    }
    case "logic.array_transform":
      return { subtitle: t(messages.arrayTransform), rows: [] };
    case "logic.retry":
      return {
        subtitle: config.maxAttempts
          ? t(messages.attempts, { count: config.maxAttempts })
          : t(messages.retryPolicy),
        rows: [],
      };
    case "flow.human_approval":
      return {
        subtitle: t(config.reviewerId ? messages.approval : messages.selectReviewer),
        rows: [],
      };
    case "flow.wait":
      return {
        subtitle:
          config.mode === "duration"
            ? t(messages.waitFor, { duration: formatDuration(intl, config.durationMs ?? 0) })
            : config.mode === "timestamp"
              ? (config.timestamp ?? t(messages.waitUntilTime))
              : t(messages.waitUntilCondition),
        rows: [],
      };
    case "flow.stop":
      return {
        subtitle: t(
          config.outcome === "completed" ? messages.completeWorkflow : messages.cancelWorkflow,
        ),
        rows: [],
      };
    case "flow.return":
      return { subtitle: t(messages.outputs, { count: config.outputs.length }), rows: [] };
    case "flow.fail":
      return { subtitle: config.errorCode, rows: [] };
    case "logic.merge":
      return { subtitle: t(messages.inputs, { count: config.inputs.length }), rows: [] };
    case "logic.sequence":
      return { subtitle: t(messages.outputs, { count: config.outputs.length }), rows: [] };
    case "logic.try_catch":
      return { subtitle: t(messages.tryCatch), rows: [] };
    case "flow.call_workflow":
      return {
        subtitle: config.workflowId
          ? t(messages.callVersion, { version: config.version })
          : t(messages.selectWorkflow),
        rows: [],
      };
  }
}
