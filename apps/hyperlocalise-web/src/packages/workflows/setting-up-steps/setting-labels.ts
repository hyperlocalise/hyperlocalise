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
import type { MessageDescriptor } from "react-intl";

import type { VisualCatalogType } from "@/lib/visual-workflows/schema/types";

import { decideFieldsMessages as decideMessages } from "./decide-fields.messages";
import { sourceUploadFieldsMessages as sourceUploadMessages } from "@/packages/workflows/choosing-source-files/source-upload-fields.messages";
import { settingUpStepsMessages as messages } from "./setting-up-steps.messages";
import { applyJobTemplateMessages as jobTemplateMessages } from "./apply-job-template.messages";
import { workScopeMessages } from "@/packages/workflows/choosing-work/work-scope.messages";

const ON_ERROR = { onError: messages.onErrorLabel };
/** The What line of a work step, which the workflow's check names by its stored key. */
const WHAT = { scope: workScopeMessages.whatLabel };

/** Each step type's settings, by key, under the labels the settings panel shows them with. */
const SETTING_LABELS: Partial<Record<VisualCatalogType, Record<string, MessageDescriptor>>> = {
  "trigger.scheduled": { schedule: messages.scheduleCadence },
  "trigger.github": {
    githubInstallationRepositoryId: messages.githubRepository,
    branches: messages.githubBranches,
    events: messages.githubEvents,
  },
  "trigger.source_upload": {
    projectId: messages.sourceUploadProject,
    uploads: sourceUploadMessages.uploadsLabel,
    pathSyntax: sourceUploadMessages.syntaxLabel,
    pathPatterns: sourceUploadMessages.filterLabel,
  },
  "action.translation_as_source": {
    ...ON_ERROR,
    jobId: messages.updateJobJobId,
    allowAnyProject: messages.translationAsSourceAnyProject,
    destinationProjectId: messages.translationAsSourceDestination,
  },
  "trigger.job_changed": {
    projectId: messages.jobChangedProject,
    eventTypes: messages.jobChangedEventTypes,
    jobKinds: messages.jobChangedJobKinds,
    toStatuses: messages.jobChangedToStatuses,
  },
  "action.http": {
    method: messages.httpMethod,
    url: messages.httpUrl,
    headers: messages.httpHeaders,
    queryParams: messages.httpQueryParams,
    body: messages.httpBody,
    bodyType: messages.httpBodyType,
    auth: messages.httpAuthType,
    parseJsonBody: messages.httpParseJson,
    failOnHttpError: messages.httpFailOnError,
    ...ON_ERROR,
  },
  "action.content_sync": {
    projectId: messages.contentSyncProject,
    provider: messages.contentSyncProvider,
    resourceKey: messages.contentSyncResource,
    providerFolder: messages.contentSyncProviderFolder,
    projectFolder: messages.contentSyncProjectFolder,
    branch: messages.contentSyncBranch,
    pathTemplate: messages.contentSyncPathTemplate,
    commitMessage: messages.contentSyncCommitMessage,
    ...ON_ERROR,
  },
  "action.machine_translate": {
    model: messages.translationModel,
    projectId: messages.localizationProjectId,
    sourceFileId: messages.localizationSourceFileId,
    targetLocales: messages.localizationTargetLocales,
    useTranslationMemory: messages.machineTranslateUseMemory,
    ...WHAT,
    ...ON_ERROR,
  },
  "action.create_translation_job": {
    sourceKind: messages.createTranslationJobSourceKind,
    projectId: messages.localizationProjectId,
    sourceText: messages.createTranslationJobSourceText,
    sourceFileId: messages.localizationSourceFileId,
    sourceLocale: messages.createTranslationJobSourceLocale,
    targetLocales: messages.localizationTargetLocales,
    instructions: messages.createTranslationJobInstructions,
    contextOverrides: messages.createTranslationJobContextOverrides,
    ...ON_ERROR,
  },
  "action.create_pull_request": {
    provider: messages.createPullRequestProvider,
    connectionId: messages.createPullRequestConnection,
    repositoryId: messages.createPullRequestRepositoryId,
    repositoryFullName: messages.createPullRequestRepository,
    headRef: messages.createPullRequestHeadRef,
    baseRef: messages.createPullRequestBaseRef,
    changeReference: messages.createPullRequestChangeReference,
    title: messages.createPullRequestTitle,
    description: messages.createPullRequestDescription,
    draft: messages.createPullRequestDraft,
    reviewers: messages.createPullRequestReviewers,
    labels: messages.createPullRequestLabels,
    ...ON_ERROR,
  },
  "action.create_task": {
    projectId: messages.localizationProjectId,
    sourceFileId: messages.localizationSourceFileId,
    targetLocales: messages.localizationTargetLocales,
    step: messages.createTaskStep,
    assigneeWorkosUserId: messages.createTaskAssignee,
    title: messages.createTaskTitle,
    dueAt: messages.taskDueAt,
    dueInHours: messages.taskDueInHours,
    afterJobId: messages.createTaskAfterJob,
    assignTo: messages.createTaskAssignTo,
    rules: workScopeMessages.rulesLabel,
    split: workScopeMessages.splitLabel,
    ...WHAT,
    ...ON_ERROR,
  },
  "action.apply_job_template": {
    templateId: jobTemplateMessages.templateLabel,
    projectId: messages.localizationProjectId,
    sourceFileId: messages.localizationSourceFileId,
    targetLocales: messages.localizationTargetLocales,
    afterJobId: messages.createTaskAfterJob,
    dueAt: messages.taskDueAt,
    stepAssignments: jobTemplateMessages.stepAssignmentsLabel,
    ...WHAT,
    ...ON_ERROR,
  },
  "action.check_progress": {
    projectId: messages.localizationProjectId,
    sourceFileId: messages.localizationSourceFileId,
    targetLocales: messages.localizationTargetLocales,
    jobId: messages.checkProgressJobId,
    ...WHAT,
    ...ON_ERROR,
  },
  "action.run_qa": {
    mode: messages.runQaMode,
    projectId: messages.localizationProjectId,
    sourceFileId: messages.localizationSourceFileId,
    targetLocales: messages.localizationTargetLocales,
    jobId: messages.runQaJobId,
    source: messages.runQaSource,
    translation: messages.runQaTranslation,
    sourceLocale: messages.runQaSourceLocale,
    targetLocale: messages.runQaTargetLocale,
    selectedChecks: messages.runQaSelectedChecks,
    projectPolicies: messages.runQaProjectPolicies,
    glossaryReferences: messages.runQaGlossaryReferences,
    translationMemoryReferences: messages.runQaMemoryReferences,
    ...WHAT,
    ...ON_ERROR,
  },
  "action.list_review_work": {
    projectId: messages.localizationProjectId,
    pathPrefix: messages.listFilesPathPrefix,
    ...ON_ERROR,
  },
  "action.find_string_context": {
    projectId: messages.localizationProjectId,
    sourcePath: messages.findStringContextSourcePath,
    branchName: messages.findStringContextBranch,
    repositoryFullName: messages.githubRepository,
    refresh: messages.findStringContextRefresh,
    maxKeys: messages.findStringContextMaxKeys,
    ...ON_ERROR,
  },
  "action.list_source_files": {
    projectId: messages.localizationProjectId,
    pathPrefix: messages.listFilesPathPrefix,
    ...ON_ERROR,
  },
  "action.promote_to_master_tm": {
    projectId: messages.localizationProjectId,
    targetLocale: messages.promoteTargetLocale,
    ...ON_ERROR,
  },
  "action.file_read": {
    fileId: messages.localizationSourceFileId,
    encoding: messages.fileEncoding,
  },
  "action.file_write": {
    content: messages.fileContent,
    filename: messages.fileName,
    contentType: messages.fileContentType,
    encoding: messages.fileEncoding,
    locale: messages.fileLocale,
    sourceFileId: messages.localizationSourceFileId,
  },
  "action.file_convert": {
    fileId: messages.localizationSourceFileId,
    targetFormat: messages.fileTargetFormat,
    filename: messages.fileName,
    locale: messages.fileLocale,
  },
  "action.update_job": {
    jobId: messages.updateJobJobId,
    expectedVersion: messages.updateJobExpectedVersion,
    expectedStatus: messages.updateJobExpectedStatus,
    transition: messages.updateJobTransition,
    assigneeWorkosUserId: messages.updateJobAssignee,
    title: messages.updateJobTitle,
    dueAt: messages.taskDueAt,
    dueInHours: messages.taskDueInHours,
    outputs: messages.updateJobOutputs,
    errors: messages.updateJobErrors,
    auditNote: messages.updateJobAuditNote,
    ...ON_ERROR,
  },
  "action.pick_assignee": {
    locale: messages.pickAssigneeLocale,
    jobType: messages.pickAssigneeJobType,
    size: messages.pickAssigneeSize,
    dueAt: messages.pickAssigneeDueAt,
    rules: messages.pickAssigneeWhoGetsWork,
    fallbackAssigneeIds: messages.pickAssigneeEveryoneElse,
    strategy: messages.pickAssigneeSeveralPeople,
    peopleSource: messages.pickAssigneePeopleSource,
    crowdinProjectId: messages.crowdinProjectId,
    ...ON_ERROR,
  },
  "action.crowdin_pre_translate": {
    crowdinProjectId: messages.crowdinProjectId,
    fileIds: messages.crowdinFileIds,
    languageIds: messages.crowdinLanguageIds,
    method: messages.crowdinPreTranslateMethod,
    engineId: messages.crowdinEngineId,
    aiPromptId: messages.crowdinAiPromptId,
    ...ON_ERROR,
  },
  "action.crowdin_create_task": {
    crowdinProjectId: messages.crowdinProjectId,
    fileIds: messages.crowdinFileIds,
    languageIds: messages.crowdinLanguageIds,
    taskType: messages.crowdinTaskType,
    assigneeIds: messages.crowdinAssigneeIds,
    title: messages.crowdinTaskTitle,
    description: messages.crowdinTaskDescription,
    dueAt: messages.taskDueAt,
    ...ON_ERROR,
  },
  "action.crowdin_check_progress": {
    crowdinProjectId: messages.crowdinProjectId,
    fileIds: messages.crowdinFileIds,
    languageIds: messages.crowdinLanguageIds,
    taskIds: messages.crowdinTaskIds,
    preTranslationId: messages.crowdinPreTranslationId,
    ...ON_ERROR,
  },
  "action.tms_create_job": {
    provider: messages.tmsProvider,
    tmsProjectId: messages.tmsProjectId,
    sourceFileId: messages.localizationSourceFileId,
    languageIds: messages.tmsLanguageIds,
    title: messages.tmsJobTitle,
    description: messages.tmsJobDescription,
    dueAt: messages.taskDueAt,
    assigneeIds: messages.tmsAssigneeIds,
    ...ON_ERROR,
  },
  "action.tms_check_progress": {
    provider: messages.tmsProvider,
    tmsProjectId: messages.tmsProjectId,
    jobIds: messages.tmsJobIds,
    ...ON_ERROR,
  },
  "action.tms_get_translations": {
    provider: messages.tmsProvider,
    tmsProjectId: messages.tmsProjectId,
    jobIds: messages.tmsJobIds,
    sourceFileId: messages.localizationSourceFileId,
    languageIds: messages.tmsLanguageIds,
    importMode: messages.tmsImportMode,
    ...ON_ERROR,
  },
  "action.notify_slack": {
    channelId: messages.slackChannelId,
    message: messages.slackMessage,
    ...ON_ERROR,
  },
  "action.notify_email": {
    provider: messages.emailProvider,
    from: messages.emailFrom,
    recipients: messages.emailRecipients,
    subject: messages.emailSubject,
    message: messages.emailMessage,
    ...ON_ERROR,
  },
  "action.create_issue": {
    tracker: messages.issueTracker,
    destination: messages.issueDestination,
    title: messages.issueTitle,
    description: messages.issueDescription,
    priority: messages.issuePriority,
    ...ON_ERROR,
  },
  "logic.if": { condition: messages.ifCondition },
  "logic.switch": { expression: messages.switchExpression, cases: messages.switchCases },
  "logic.set": { assignments: messages.setAssignments },
  "logic.create_object": { fields: messages.createObjectFields },
  "logic.merge_objects": {
    conflictPolicy: messages.mergeObjectsConflictPolicy,
    inputs: messages.mergeObjectsInputs,
  },
  "logic.select_path": {
    path: messages.selectPathPath,
    outputType: messages.selectPathOutputType,
    missingBehavior: messages.selectPathMissingBehavior,
    defaultValue: messages.selectPathDefaultValue,
  },
  "logic.json_parse": { text: messages.jsonParseText },
  "logic.text_template": {
    template: messages.textTemplateValue,
    placeholders: messages.textPlaceholders,
  },
  "logic.concatenate": {
    separator: messages.concatenateSeparator,
    segments: messages.concatenateSegments,
  },
  "logic.json_stringify": { value: messages.jsonStringifyValue },
  "logic.schema_validate": {
    value: messages.schemaValidateValue,
    schema: messages.schemaValidateSchema,
  },
  "ai.agent": {
    prompt: messages.aiPrompt,
    instructions: messages.aiInstructions,
    skillIds: messages.aiSkills,
    tools: messages.aiTools,
    githubInstallationRepositoryId: messages.githubRepository,
    githubRef: messages.aiGithubRef,
    ...ON_ERROR,
  },
  "ai.decide": {
    inputs: decideMessages.inputsLabel,
    questions: decideMessages.questionsLabel,
    branchOn: decideMessages.branchOnLabel,
    ...ON_ERROR,
  },
  "logic.for_each": { collection: messages.forEachCollection },
  "logic.array_transform": {
    operation: messages.arrayTransformOperation,
    collection: messages.forEachCollection,
    itemType: messages.arrayTransformItemType,
    resultType: messages.arrayTransformResultType,
    initialValue: messages.arrayTransformInitialValue,
  },
  "logic.retry": {
    maxAttempts: messages.retryMaxAttempts,
    initialDelayMs: messages.retryInitialDelay,
    backoffMultiplier: messages.retryBackoffMultiplier,
    acknowledgeDuplicateRisk: messages.retryAcknowledgeDuplicateRisk,
  },
  "flow.wait": {
    mode: messages.waitMode,
    durationMs: messages.waitDurationMs,
    timestamp: messages.waitTimestamp,
    condition: messages.waitCondition,
    pollingIntervalMs: messages.waitPollingIntervalMs,
    timeoutMs: messages.waitTimeoutMs,
  },
  "flow.stop": { outcome: messages.stopOutcome, reason: messages.stopReason },
  "flow.return": { outputs: messages.returnOutputs },
  "flow.fail": { errorCode: messages.failErrorCode, message: messages.failMessage },
  "logic.merge": {
    mode: messages.mergeMode,
    inputs: messages.mergeInputs,
    timeoutMs: messages.mergeTimeoutMs,
  },
  "logic.sequence": { outputs: messages.sequenceOutputs },
  "flow.call_workflow": ON_ERROR,
};

/** The label a step type's setting is shown under in its settings panel, or null if it has none. */
export function stepSettingLabelMessage(
  type: VisualCatalogType,
  key: string,
): MessageDescriptor | null {
  return SETTING_LABELS[type]?.[key] ?? null;
}
