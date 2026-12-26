"use client";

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
import { defineMessages } from "react-intl";

export const settingUpStepsMessages = defineMessages({
  createPullRequestProvider: {
    defaultMessage: "Provider",
    id: "okDPmI3qNo",
    description: "Repository provider field on the create pull request workflow step",
  },
  createPullRequestConnection: {
    defaultMessage: "Connection ID",
    id: "qGuT2WUUfE",
    description: "Connected provider account identifier on the create pull request workflow step",
  },
  createPullRequestRepositoryId: {
    defaultMessage: "Repository ID",
    id: "BaHe/ZpJD4",
    description: "Provider repository identifier on the create pull request workflow step",
  },
  createPullRequestRepository: {
    defaultMessage: "Repository",
    id: "r3Td5FMK6q",
    description: "Repository owner and name on the create pull request workflow step",
  },
  createPullRequestHeadRef: {
    defaultMessage: "Head branch",
    id: "83a60iPT2B",
    description: "Source branch on the create pull request workflow step",
  },
  createPullRequestBaseRef: {
    defaultMessage: "Base branch",
    id: "zsAyTBrFQu",
    description: "Target branch on the create pull request workflow step",
  },
  createPullRequestChangeReference: {
    defaultMessage: "Change reference",
    id: "lA+6Xwq9JE",
    description: "Prepared commit or change reference on the create pull request workflow step",
  },
  createPullRequestTitle: {
    defaultMessage: "Title",
    id: "TQZbsN8hGh",
    description: "Pull request title field",
  },
  createPullRequestDescription: {
    defaultMessage: "Description",
    id: "19kZtntRDX",
    description: "Pull request description field",
  },
  createPullRequestDraft: {
    defaultMessage: "Create as draft",
    id: "FrGAa5G1mG",
    description: "Draft state checkbox on the create pull request workflow step",
  },
  createPullRequestReviewers: {
    defaultMessage: "Reviewers",
    id: "GSG28mm4gs",
    description: "Comma separated reviewers on the create pull request workflow step",
  },
  createPullRequestLabels: {
    defaultMessage: "Labels",
    id: "E673O+C2tY",
    description: "Comma separated labels on the create pull request workflow step",
  },
  findStringContextSourcePath: {
    defaultMessage: "Source file path",
    id: "ndIY35R+tI",
    description:
      "Setting on the find string context step: the source file whose strings are looked up",
  },
  findStringContextBranch: {
    defaultMessage: "Branch",
    id: "uSt5V3Uke0",
    description: "Setting on the find string context step: the project branch of the source file",
  },
  findStringContextRefresh: {
    defaultMessage: "Look up strings that already have context",
    id: "DjOiF+FSvx",
    description:
      "Checkbox on the find string context step that looks every string up again instead of only new or changed ones",
  },
  findStringContextMaxKeys: {
    defaultMessage: "Most strings per run",
    id: "UrTO3u5T62",
    description:
      "Setting on the find string context step: the limit of strings looked up in one run",
  },
  promoteTargetLocale: {
    defaultMessage: "Language (optional)",
    id: "tX8ZErGJAy",
    description: "Setting on the Promote to Master TM step that promotes only one language",
  },
  jsonParseText: {
    defaultMessage: "JSON text",
    id: "f5XgyzsBIQ",
    description: "Parse JSON node text input label",
  },
  jsonStringifyValue: {
    defaultMessage: "Value",
    id: "bIBIV/XSnS",
    description: "Stringify JSON node value input label",
  },
  schemaValidateValue: {
    defaultMessage: "Value",
    id: "ZJ57VYQVaQ",
    description: "Schema validation node value input label",
  },
  schemaValidateSchema: {
    defaultMessage: "Schema",
    id: "ACmO8h4/+b",
    description: "Schema validation node schema input label",
  },
  selectPathPath: {
    defaultMessage: "Path",
    id: "DIXy7xfZhs",
    description: "Select Path path setting",
  },
  selectPathOutputType: {
    defaultMessage: "Output type",
    id: "S6w+8rFpja",
    description: "Select Path declared output type setting",
  },
  selectPathMissingBehavior: {
    defaultMessage: "When the path is missing",
    id: "qG8OM8M72u",
    description: "Select Path missing value behavior setting",
  },
  selectPathDefaultValue: {
    defaultMessage: "Default value",
    id: "tt72kIaGyn",
    description: "Select Path default value input",
  },
  createObjectFields: {
    defaultMessage: "Create object fields",
    id: "XmEYDXugqn",
    description: "Create Object field list heading",
  },
  mergeObjectsConflictPolicy: {
    defaultMessage: "Conflict policy",
    id: "Z3cwlcqzDt",
    description: "Merge Objects conflict policy field",
  },
  mergeObjectsInputs: {
    defaultMessage: "Objects to merge",
    id: "Dx5wD+SCfe",
    description: "Merge Objects input list",
  },
  translationAsSourceDestination: {
    defaultMessage: "Send to project",
    id: "gCwJ0sQiJR",
    description:
      "Project picker label for the use translation as source step: the project that takes the file as its source",
  },
  jobChangedProject: {
    defaultMessage: "Project",
    id: "AYk2MYcXaX",
    description: "Project picker label for the job changed trigger",
  },
  jobChangedEventTypes: {
    defaultMessage: "Changes",
    id: "v1D5AwYN+5",
    description: "Label above the job change type checkboxes on the job changed trigger",
  },
  jobChangedJobKinds: {
    defaultMessage: "Job kinds",
    id: "DIOqVd1e6E",
    description: "Label above the job kind checkboxes on the job changed trigger",
  },
  jobChangedToStatuses: {
    defaultMessage: "New status",
    id: "HomH2bbon7",
    description: "Label above the status checkboxes on the job changed trigger",
  },
  httpMethod: {
    defaultMessage: "Method",
    id: "42t+jTqT0q",
    description: "HTTP node method field label",
  },
  httpUrl: {
    defaultMessage: "URL",
    id: "k66v97xuuE",
    description: "HTTP node URL field label",
  },
  httpQueryParams: {
    defaultMessage: "Query parameters",
    id: "ZlYq8eSzg2",
    description: "HTTP node query parameters label",
  },
  httpHeaders: {
    defaultMessage: "Headers",
    id: "UPSrigC8qi",
    description: "HTTP node headers label",
  },
  httpBodyType: {
    defaultMessage: "Body type",
    id: "gXUXFoSBuO",
    description: "HTTP node body type label",
  },
  httpBody: {
    defaultMessage: "Body",
    id: "Ajr/yjqPyf",
    description: "HTTP node body field label",
  },
  httpAuthType: {
    defaultMessage: "Authentication",
    id: "YHVrBzelKI",
    description: "HTTP node auth type label",
  },
  httpParseJson: {
    defaultMessage: "Parse JSON response",
    id: "2tQhE9LloD",
    description: "HTTP node parse json checkbox label",
  },
  httpFailOnError: {
    defaultMessage: "Fail on HTTP error status",
    id: "HCpKchokfS",
    description: "HTTP node fail on error checkbox label",
  },
  onErrorLabel: {
    defaultMessage: "On error",
    id: "NFSiCA4x/F",
    description: "Label for node error behavior select",
  },
  stopOutcome: {
    defaultMessage: "Outcome",
    id: "pesQwlzvp0",
    description: "Stop workflow outcome field",
  },
  stopReason: {
    defaultMessage: "Reason (optional)",
    id: "1X3/JFUGHK",
    description: "Stop workflow reason field",
  },
  returnOutputs: {
    defaultMessage: "Returned outputs",
    id: "nAUAvUF3jq",
    description: "Return workflow output list",
  },
  failErrorCode: {
    defaultMessage: "Error code",
    id: "eXkQXUV5Ys",
    description: "Controlled failure error code field",
  },
  failMessage: {
    defaultMessage: "Safe error message",
    id: "EgYdnRGDaG",
    description: "Controlled failure safe message field",
  },
  sequenceOutputs: {
    defaultMessage: "Execution outputs",
    id: "y+ijUpauzH",
    description: "Sequence execution output list",
  },
  mergeMode: {
    defaultMessage: "Merge mode",
    id: "GafA21RnmS",
    description: "Merge node mode field",
  },
  mergeInputs: {
    defaultMessage: "Execution inputs",
    id: "KZhZYT6je6",
    description: "Merge execution input list",
  },
  mergeTimeoutMs: {
    defaultMessage: "Timeout (ms, optional)",
    id: "M1ITBSXE+Q",
    description: "Optional Merge timeout",
  },
  waitMode: {
    defaultMessage: "Wait mode",
    id: "bUh5gPU+mn",
    description: "Wait node mode field",
  },
  waitDurationMs: {
    defaultMessage: "Duration (ms)",
    id: "m4Ahgxr1sR",
    description: "Wait duration in milliseconds",
  },
  waitTimestamp: {
    defaultMessage: "Timestamp",
    id: "bxWXLOi+RW",
    description: "Absolute timestamp to resume a workflow",
  },
  waitCondition: {
    defaultMessage: "Condition",
    id: "v1chSgy0BK",
    description: "Condition polled by a Wait node",
  },
  waitPollingIntervalMs: {
    defaultMessage: "Polling interval (ms)",
    id: "r3XB1uKkxA",
    description: "Wait condition polling interval",
  },
  waitTimeoutMs: {
    defaultMessage: "Timeout (ms)",
    id: "ivmGcv+k23",
    description: "Maximum condition wait duration",
  },
  retryMaxAttempts: {
    defaultMessage: "Max attempts",
    id: "+fsq3dqMqp",
    description: "Retry policy max attempts field",
  },
  retryInitialDelay: {
    defaultMessage: "Initial delay (ms)",
    id: "oE/d+yPnQC",
    description: "Retry initial delay field",
  },
  retryBackoffMultiplier: {
    defaultMessage: "Backoff multiplier",
    id: "HoA+8TKVfD",
    description: "Retry exponential backoff multiplier",
  },
  retryAcknowledgeDuplicateRisk: {
    defaultMessage: "Allow duplicate side effects on retry",
    id: "buLiPCDEq1",
    description: "Retry non-idempotent acknowledgement checkbox",
  },
  translationAsSourceAnyProject: {
    defaultMessage: "Send tasks from any project",
    id: "6dIZQRvuRQ",
    description:
      "Checkbox on the Use translation as source step: accept a Job changed trigger with no project, so tasks of every project are sent",
  },
  switchExpression: {
    defaultMessage: "Expression",
    id: "vKVR+7LwqC",
    description: "Switch node expression field label",
  },
  switchCases: {
    defaultMessage: "Cases",
    id: "0vaHgLAQkS",
    description: "Switch node cases section label",
  },
  setAssignments: {
    defaultMessage: "Field assignments",
    id: "VMyrNr9Y/C",
    description: "Set node assignments section label",
  },
  ifCondition: {
    defaultMessage: "Condition",
    id: "SiAf9HT3yg",
    description: "If node condition field label",
  },
  aiPrompt: {
    defaultMessage: "Prompt",
    id: "DZ8tm3n3xg",
    description: "AI node prompt field label",
  },
  aiInstructions: {
    defaultMessage: "Instructions",
    id: "AIoF9sLbud",
    description: "AI agent step field label for standing guidance",
  },
  aiSkills: {
    defaultMessage: "Skills",
    id: "BTiUc80mTu",
    description: "Heading for the skills an AI agent step can follow",
  },
  aiTools: {
    defaultMessage: "Tools",
    id: "ZpwnU/dZlk",
    description: "Heading for the tools an AI agent step can use",
  },
  aiGithubRef: {
    defaultMessage: "Branch, tag or commit",
    id: "L96rOHwlKK",
    description: "AI agent step field label for which Git ref to read",
  },
  forEachCollection: {
    defaultMessage: "Collection expression",
    id: "TSLfOgCp9k",
    description: "Label for for-each collection expression field",
  },
  arrayTransformOperation: {
    defaultMessage: "Operation",
    id: "4zBhSf3vTo",
    description: "Array transform operation field",
  },
  arrayTransformItemType: {
    defaultMessage: "Item type",
    id: "HmWwCwYFtV",
    description: "Array transform item type field",
  },
  arrayTransformResultType: {
    defaultMessage: "Result type",
    id: "cFRjw0ewOm",
    description: "Array transform result type field",
  },
  arrayTransformInitialValue: {
    defaultMessage: "Initial value",
    id: "LgF4rByVBa",
    description: "Array reduce initial value field",
  },
  textTemplateValue: {
    defaultMessage: "Template",
    id: "3bcQMgduJp",
    description: "Text template source label",
  },
  textTemplateHint: {
    defaultMessage:
      "Insert configured placeholders by name with double braces. Prefix the opening braces with a backslash to keep them literal.",
    id: "qXJTvRFZiH",
    description: "Text template source help",
  },
  textPlaceholders: {
    defaultMessage: "Placeholders",
    id: "4Zj9YBFUdj",
    description: "Text template placeholders section label",
  },
  textPlaceholderName: {
    defaultMessage: "Placeholder {index} name",
    id: "6wDuyq0cpl",
    description: "Accessible label for a text placeholder name",
  },
  textPlaceholderType: {
    defaultMessage: "Placeholder {index} type",
    id: "N/NbzFAz+G",
    description: "Accessible label for a text placeholder type",
  },
  textMissingBehavior: {
    defaultMessage: "Missing value behavior {index}",
    id: "8bgQoug2Ej",
    description: "Text input missing behavior label",
  },
  textMissingRequired: {
    defaultMessage: "Required",
    id: "x4f/rPerPG",
    description: "Required text input behavior",
  },
  textMissingOptional: {
    defaultMessage: "Optional (empty text)",
    id: "JpowxCgXLz",
    description: "Optional text input behavior",
  },
  textMissingFallback: {
    defaultMessage: "Use fallback",
    id: "Fz6zuA10PF",
    description: "Fallback text input behavior",
  },
  textFallbackValue: {
    defaultMessage: "Fallback value {index}",
    id: "rb6qeVq4O7",
    description: "Fallback value field label",
  },
  moveTextEntryUp: {
    defaultMessage: "Move {label} up",
    id: "6lpT4pRjNb",
    description: "Accessible label for moving a text entry up",
  },
  moveTextEntryDown: {
    defaultMessage: "Move {label} down",
    id: "7WssYa0TO4",
    description: "Accessible label for moving a text entry down",
  },
  removeTextEntry: {
    defaultMessage: "Remove {label}",
    id: "Zitgadw6n2",
    description: "Accessible label for removing a text entry",
  },
  addTextPlaceholder: {
    defaultMessage: "Add placeholder",
    id: "NesSqnxifw",
    description: "Add text template placeholder button",
  },
  concatenateSeparator: {
    defaultMessage: "Separator",
    id: "mGotLHc8fH",
    description: "Concatenate separator label",
  },
  concatenateSegments: {
    defaultMessage: "Segments",
    id: "jVOTi2/W2r",
    description: "Concatenate segments section label",
  },
  concatenateSegmentKind: {
    defaultMessage: "Segment {index} kind",
    id: "RMjxFA8Uzh",
    description: "Accessible label for concatenate segment kind",
  },
  concatenateLiteral: {
    defaultMessage: "Literal text",
    id: "LeIm9531Cr",
    description: "Concatenate literal segment kind",
  },
  concatenateInput: {
    defaultMessage: "Data input",
    id: "A4hE7lV4P0",
    description: "Concatenate input segment kind",
  },
  concatenateLiteralValue: {
    defaultMessage: "Segment {index} literal text",
    id: "TT61gWUTV6",
    description: "Accessible label for concatenate literal text",
  },
  concatenateInputName: {
    defaultMessage: "Segment {index} input name",
    id: "1/Kn2lUIgK",
    description: "Accessible label for concatenate input name",
  },
  concatenateInputType: {
    defaultMessage: "Segment {index} input type",
    id: "s2HeGRhd3V",
    description: "Accessible label for concatenate input type",
  },
  addConcatenateLiteral: {
    defaultMessage: "Add literal",
    id: "q5N5mrNO/W",
    description: "Add concatenate literal segment button",
  },
  addConcatenateInput: {
    defaultMessage: "Add input",
    id: "6eixEzMWy3",
    description: "Add concatenate input segment button",
  },
  slackChannelId: {
    defaultMessage: "Slack channel ID",
    id: "ALH+xiJiG8",
    description: "Label for Slack channel id on notify slack node",
  },
  slackMessage: {
    defaultMessage: "Message",
    id: "NGsHVcOyFb",
    description: "Label for Slack message on notify slack node",
  },
  emailProvider: {
    defaultMessage: "Provider",
    id: "wOs50wH/pI",
    description: "Label for email provider on notify email node",
  },
  emailFrom: {
    defaultMessage: "From address",
    id: "I+GDyUI23h",
    description: "Label for sender address on notify email node",
  },
  emailRecipients: {
    defaultMessage: "Recipients",
    id: "IVA7S1Pi6e",
    description: "Label for recipients on notify email node",
  },
  emailSubject: {
    defaultMessage: "Subject",
    id: "oLwNToY1hg",
    description: "Label for subject on notify email node",
  },
  emailMessage: {
    defaultMessage: "Message",
    id: "jApfF7IUNd",
    description: "Label for message body on notify email node",
  },
  githubRepository: {
    defaultMessage: "GitHub repository",
    id: "fi4BYzKe5I",
    description: "Label for the GitHub repository picker on the trigger node",
  },
  githubBranches: {
    defaultMessage: "Branch patterns",
    id: "IsFQvqwJAO",
    description: "Label for GitHub branch patterns on trigger node",
  },
  githubEvents: {
    defaultMessage: "Events",
    id: "BFGbjLDQqh",
    description: "Label for GitHub events on trigger node",
  },
  scheduleCadence: {
    defaultMessage: "Cadence",
    id: "+KX/fjdtO4",
    description: "Label for schedule cadence on scheduled trigger node",
  },
  sourceUploadProject: {
    defaultMessage: "Project",
    id: "K+mXcYVMPy",
    description: "Project picker label for the source upload trigger",
  },
  contentSyncProject: {
    defaultMessage: "Project",
    id: "nefEZhjUv2",
    description: "Project picker label on the content sync action",
  },
  issueTracker: {
    defaultMessage: "Create in",
    id: "QNcO0IVV+f",
    description:
      "Label of the choice between Linear and Jira on a workflow step that creates a Linear or Jira issue",
  },
  issueDestination: {
    defaultMessage: "Team or project",
    id: "wyE4OodHO8",
    description:
      "Name of the setting for the Linear team or Jira project on a workflow step that creates a Linear or Jira issue, used in problems",
  },
  issueTitle: {
    defaultMessage: "Title",
    id: "5Y2+iVRdcO",
    description:
      "Label of the issue's title on a workflow step that creates a Linear or Jira issue",
  },
  issueDescription: {
    defaultMessage: "Description (optional)",
    id: "G7RyzZBcAI",
    description:
      "Label of the issue's description on a workflow step that creates a Linear or Jira issue",
  },
  issuePriority: {
    defaultMessage: "Priority",
    id: "ueV+DVZwVr",
    description:
      "Label of the issue's priority on a workflow step that creates a Linear or Jira issue",
  },
  contentSyncProvider: {
    defaultMessage: "Source",
    id: "Lti2GaN1c6",
    description: "Provider picker label on the content sync action",
  },
  contentSyncResource: {
    defaultMessage: "Resource",
    id: "ZmIJvp0JMb",
    description: "Repository or CMS space picker on the content sync action",
  },
  contentSyncProviderFolder: {
    defaultMessage: "Provider folder",
    id: "SxwdCDaQLJ",
    description: "Folder on the connected source for content sync",
  },
  contentSyncProjectFolder: {
    defaultMessage: "Project folder",
    id: "8R777UILAL",
    description: "Folder inside the Hyperlocalise project for content sync",
  },
  contentSyncBranch: {
    defaultMessage: "Branch",
    id: "48BU/b+yFc",
    description: "Repository branch to read on the content sync action",
  },
  contentSyncPathTemplate: {
    defaultMessage: "Language file paths",
    id: "UwEjMjlBD5",
    description: "Path template setting on the content sync action",
  },
  localizationProjectId: {
    defaultMessage: "Project",
    id: "frAXBd97L5",
    description: "Project setting on the translation, task, progress, and QA steps",
  },
  localizationSourceFileId: {
    defaultMessage: "Source file ID",
    id: "bEFIj9nf+a",
    description: "Source file setting on the translation, task, and progress steps",
  },
  localizationSourceFileIdOptional: {
    defaultMessage: "Source file ID (optional)",
    id: "IT9fuYzCqC",
    description:
      "Optional source file setting on the progress step; empty checks the whole project",
  },
  fileContent: {
    defaultMessage: "Content",
    id: "Pl+u+xnyRi",
    description: "File write node content field label",
  },
  fileName: {
    defaultMessage: "Filename",
    id: "jHz7qBLEBI",
    description: "File operation filename field label",
  },
  fileContentType: {
    defaultMessage: "Content type",
    id: "+3SmR81C/v",
    description: "File write node MIME content type field label",
  },
  fileEncoding: {
    defaultMessage: "Encoding",
    id: "GByeCLJS+6",
    description: "File operation encoding field label",
  },
  fileLocale: {
    defaultMessage: "Locale",
    id: "ym88cOvbnb",
    description: "File operation locale field label",
  },
  fileTargetFormat: {
    defaultMessage: "Target format",
    id: "mLZuHpUnUy",
    description: "File conversion target format field label",
  },
  localizationTargetLocales: {
    defaultMessage: "Target locales",
    id: "fPRMssSpBS",
    description: "Comma-separated target locales on the translation, task, and progress steps",
  },
  machineTranslateUseMemory: {
    defaultMessage: "Reuse translation memory matches",
    id: "tfNftmyIRC",
    description: "Checkbox on the machine translate step",
  },
  createTranslationJobSourceKind: {
    defaultMessage: "Source type",
    id: "kcg9+yrlzC",
    description: "Source type setting on the create translation job step",
  },
  createTranslationJobSourceText: {
    defaultMessage: "Source text",
    id: "yVIbEyWOOq",
    description: "Source text setting on the create translation job step",
  },
  createTranslationJobSourceLocale: {
    defaultMessage: "Source locale",
    id: "GzlzhrsNZ6",
    description: "Source locale setting on the create translation job step",
  },
  createTranslationJobInstructions: {
    defaultMessage: "Instructions",
    id: "4NrFt6runw",
    description: "Instructions setting on the create translation job step",
  },
  createTranslationJobContextOverrides: {
    defaultMessage: "Context overrides",
    id: "qx3hu9ObBd",
    description: "Context overrides setting on the create translation job step",
  },
  createTaskStep: {
    defaultMessage: "Task",
    id: "iVBQQpasX9",
    description: "Picker for the kind of work on the assign task step",
  },
  createTaskAssignTo: {
    defaultMessage: "Assign to",
    id: "XXnBYhp3yZ",
    description: "Label of the list of people and teams on the assign task step",
  },
  createTaskAssignee: {
    defaultMessage: "Assignee",
    id: "qlnfAQRHov",
    description: "Member picker on the assign task step",
  },
  createTaskTitle: {
    defaultMessage: "Task title (optional)",
    id: "wFfOIZj5wX",
    description: "Title of the job the assign task step creates",
  },
  createTaskAfterJob: {
    defaultMessage: "Comes after",
    id: "0d5DFVkzn6",
    description:
      "Label for the Assign task workflow step's setting naming an earlier task that must be finished before this one opens",
  },
  taskDueAt: {
    defaultMessage: "Due date",
    id: "upV29iL/j6",
    description:
      "Label for the due date setting of the Assign task, Update job and Crowdin task workflow steps",
  },
  listFilesPathPrefix: {
    defaultMessage: "Path starts with (optional)",
    id: "g2jirHyvIY",
    description: "Setting on the list source files step that keeps only files under a folder",
  },
  updateJobJobId: {
    defaultMessage: "Job ID",
    id: "DIN/SkRphQ",
    description: "Job setting on the update job step",
  },
  updateJobExpectedVersion: {
    defaultMessage: "Expected version (optional)",
    id: "VFyNA+7XMz",
    description: "Optimistic concurrency version on the update job step",
  },
  updateJobExpectedStatus: {
    defaultMessage: "Expected current status",
    id: "oYqlVIdLp9",
    description: "Expected status guard on the update job step",
  },
  updateJobTransition: {
    defaultMessage: "Transition to",
    id: "S1Tp4Otkan",
    description: "Target job status on the update job step",
  },
  updateJobOutputs: {
    defaultMessage: "Outputs (optional)",
    id: "XF2FG0rZ3G",
    description: "Structured job output on the update job step",
  },
  updateJobErrors: {
    defaultMessage: "Errors (optional)",
    id: "KmBqZhUrFF",
    description: "Structured errors on the update job step",
  },
  updateJobAuditNote: {
    defaultMessage: "Audit note (optional)",
    id: "TTE3N1ITq2",
    description: "Audit note on the update job step",
  },
  updateJobAssignee: {
    defaultMessage: "New assignee",
    id: "TWlwUYYnne",
    description: "Member picker on the update job step",
  },
  updateJobTitle: {
    defaultMessage: "New title (optional)",
    id: "FUNWRUio8t",
    description: "Title setting on the update job step",
  },
  pickAssigneeLocale: {
    defaultMessage: "Locale",
    id: "KZChIBQMpx",
    description: "Pick assignee input: the locale of the work being routed",
  },
  pickAssigneeJobType: {
    defaultMessage: "Job type",
    id: "i6KGawBB4l",
    description: "Pick assignee input: the kind of work being routed",
  },
  pickAssigneeSize: {
    defaultMessage: "Size",
    id: "oppq51uTAm",
    description: "Pick assignee input: how big the work is",
  },
  pickAssigneeDueAt: {
    defaultMessage: "Due date",
    id: "qM5M7uefMN",
    description: "Pick assignee input: when the work is due",
  },
  pickAssigneePeopleSource: {
    defaultMessage: "People from",
    id: "Y9DpFK1RSa",
    description:
      "Label for choosing whether the Pick assignee step routes work to workspace members or Crowdin project members",
  },
  checkProgressJobId: {
    defaultMessage: "Job ID (optional)",
    id: "KnQWJg+k9n",
    description: "Job setting on the check progress step",
  },
  crowdinProjectId: {
    defaultMessage: "Crowdin project ID",
    id: "t8uH650RAY",
    description: "Numeric Crowdin project setting on the Crowdin steps",
  },
  crowdinFileIds: {
    defaultMessage: "Crowdin file IDs",
    id: "eM7fvx+kZE",
    description: "Comma-separated Crowdin file IDs on the Crowdin steps",
  },
  crowdinFileIdsOptional: {
    defaultMessage: "Crowdin file IDs (optional)",
    id: "yI2t/LpKKW",
    description: "Optional Crowdin file IDs on the Crowdin progress step; empty checks the project",
  },
  crowdinLanguageIds: {
    defaultMessage: "Crowdin language IDs",
    id: "rCZ7pu/N/u",
    description: "Comma-separated Crowdin language IDs on the Crowdin steps",
  },
  crowdinPreTranslateMethod: {
    defaultMessage: "Method",
    id: "4lAOeUm1kD",
    description: "Picker for how the Crowdin pre-translate step translates",
  },
  crowdinEngineId: {
    defaultMessage: "MT engine ID",
    id: "apAI8tlflI",
    description: "Crowdin machine translation engine ID on the pre-translate step",
  },
  crowdinAiPromptId: {
    defaultMessage: "AI prompt ID",
    id: "o9f1rqFEpE",
    description: "Crowdin AI prompt ID on the pre-translate step",
  },
  crowdinTaskType: {
    defaultMessage: "Task type",
    id: "9Dyjsfw5UG",
    description: "Picker for the kind of Crowdin task",
  },
  crowdinAssigneeIds: {
    defaultMessage: "Assignee user IDs (optional)",
    id: "lOZKIlYzYj",
    description: "Comma-separated Crowdin user IDs to assign the task to",
  },
  crowdinTaskTitle: {
    defaultMessage: "Task title",
    id: "/uTD7y2d2Z",
    description: "Title of the Crowdin task",
  },
  crowdinTaskDescription: {
    defaultMessage: "Description (optional)",
    id: "JCMhEdFEIr",
    description: "Description of the Crowdin task",
  },
  crowdinTaskIds: {
    defaultMessage: "Crowdin task IDs (optional)",
    id: "tG8dpOeDYA",
    description: "Crowdin task IDs whose status the progress step reports",
  },
  crowdinPreTranslationId: {
    defaultMessage: "Pre-translation ID (optional)",
    id: "tsR11hdac9",
    description: "Crowdin pre-translation whose status the progress step reports",
  },
  tmsProvider: {
    defaultMessage: "TMS",
    id: "61v5cMGSG4",
    description: "Picker for the translation management system a TMS step works with",
  },
  tmsProjectId: {
    defaultMessage: "TMS project ID",
    id: "oA/I9MpKdy",
    description: "Setting for the ID of the project in Smartling, Phrase or Lokalise",
  },
  tmsLanguageIds: {
    defaultMessage: "Languages",
    id: "ExrLgi/raB",
    description: "Comma-separated languages of a TMS job",
  },
  tmsJobTitle: {
    defaultMessage: "Job title",
    id: "V8W9SIyW+S",
    description: "Title of the job that the TMS job step opens",
  },
  tmsJobDescription: {
    defaultMessage: "Description (optional)",
    id: "TF2nAb0LDI",
    description: "Description of the job that the TMS job step opens",
  },
  tmsAssigneeIds: {
    defaultMessage: "Lokalise user IDs (optional)",
    id: "9419HSQ5Mh",
    description: "Comma-separated IDs of the Lokalise users a task goes to",
  },
  tmsJobIds: {
    defaultMessage: "Job IDs",
    id: "h6UjTiBsEB",
    description: "Comma-separated IDs of TMS jobs to bring translations back from",
  },
  tmsJobIdsOptional: {
    defaultMessage: "Job IDs (optional)",
    id: "0G+Pbv9iJ4",
    description: "Comma-separated IDs of TMS jobs whose progress the step reads",
  },
  tmsImportMode: {
    defaultMessage: "Imported translations",
    id: "grcTv3Al3p",
    description: "Picker for what happens to translations that were brought back from a TMS",
  },
  runQaMode: {
    defaultMessage: "QA input",
    id: "RQx5k3KVUL",
    description: "Label for choosing stored project content or an inline translation pair",
  },
  runQaSource: {
    defaultMessage: "Source text",
    id: "7x3zO5jVnm",
    description: "Source text input for inline Translation QA",
  },
  runQaTranslation: {
    defaultMessage: "Translation",
    id: "+a66U3ztvM",
    description: "Translated text input for inline Translation QA",
  },
  runQaSourceLocale: {
    defaultMessage: "Source locale",
    id: "V98dNISM8Q",
    description: "Source locale input for inline Translation QA",
  },
  runQaTargetLocale: {
    defaultMessage: "Target locale",
    id: "WDIsaTgs7G",
    description: "Target locale input for inline Translation QA",
  },
  runQaSelectedChecks: {
    defaultMessage: "Checks",
    id: "MI/Sy9d1Z6",
    description: "Selected Translation QA checks",
  },
  runQaProjectPolicies: {
    defaultMessage: "Project policies",
    id: "wlnwgHWUao",
    description: "Project policy overrides for inline Translation QA",
  },
  runQaGlossaryReferences: {
    defaultMessage: "Glossary references",
    id: "dwoJNHdLmv",
    description: "Glossary references for inline Translation QA",
  },
  runQaMemoryReferences: {
    defaultMessage: "Translation memory references",
    id: "ZrKu7ngmMP",
    description: "Translation memory references for inline Translation QA",
  },
  runQaJobId: {
    defaultMessage: "Job (optional)",
    id: "ef9NaZ7SyI",
    description: "Label of the Run QA setting that checks only one job's file and languages",
  },
  taskDueInHours: {
    defaultMessage: "Due in (hours)",
    id: "XaxUxOrSQ7",
    description:
      "Label of the setting that sets a task's due date a number of hours after the step runs",
  },
  translationModel: {
    defaultMessage: "Model",
    id: "PvztHJ7g/a",
    description: "Label of the model picker on the AI translate step",
  },
  pickAssigneeWhoGetsWork: {
    defaultMessage: "Who gets the work",
    id: "aecsqY+pkY",
    description: "Heading of the Pick assignee step's rule list",
  },
  pickAssigneeEveryoneElse: {
    defaultMessage: "Everyone else",
    id: "ylYyK6Ghj/",
    description: "The last row of the Pick assignee rule list: the people for work no rule matches",
  },
  pickAssigneeSeveralPeople: {
    defaultMessage: "When a rule has several people",
    id: "fg7iDe+nGK",
    description:
      "Label of the Pick assignee setting for how one person is chosen from a rule's people",
  },
  literalSegment: {
    defaultMessage: "Literal {number}",
    id: "8Yvg0g5L6b",
    description: "Name of a piece of fixed text in the step that joins text",
  },
  templatePlaceholder: {
    defaultMessage: "Hello, {token}!",
    id: "LUr39bmJIO",
    description:
      "Example in the text template field. {token} is a placeholder such as name in double braces.",
  },
});
