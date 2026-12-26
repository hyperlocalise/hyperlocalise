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

/** Card subtitles and setting rows of workflow steps on the canvas. */
export const stepSummaryMessages = defineMessages({
  onDemand: {
    defaultMessage: "On demand",
    id: "W/D2aGNJGj",
    description: "Card subtitle of a manually started workflow trigger",
  },
  scheduleDaily: {
    defaultMessage: "Every day",
    id: "K9LOLGiFLR",
    description: "Card subtitle of a scheduled trigger that runs daily",
  },
  scheduleWeekly: {
    defaultMessage: "Every week",
    id: "VT3MKU10Yk",
    description: "Card subtitle of a scheduled trigger that runs weekly",
  },
  scheduleHourly: {
    defaultMessage: "Every hour",
    id: "Q9KVI8DjeA",
    description: "Card subtitle of a scheduled trigger that runs hourly",
  },
  startsOncePerSync: {
    defaultMessage: "Once for each sync or upload",
    id: "Hh7TqgTQPo",
    description:
      "Subtitle of a source upload trigger card that starts one run for all the files of a sync or upload",
  },
  startsWorkflow: {
    defaultMessage: "Starts the workflow",
    id: "jsPz/46GLH",
    description: "Card subtitle of a trigger whose settings are listed on the card",
  },
  incomingPost: {
    defaultMessage: "Incoming HTTP POST",
    id: "jbKawUT6uA",
    description: "Card subtitle of a webhook trigger",
  },
  anyJobChange: {
    defaultMessage: "Any job change",
    id: "tB7epZli1P",
    description: "Card subtitle of a Job changed trigger with no filters",
  },
  jobChangeFiltered: {
    defaultMessage: "{count, plural, one {# filter} other {# filters}}",
    id: "OcVC/A142W",
    description: "Card subtitle of a Job changed trigger with filters",
  },
  slackMessage: {
    defaultMessage: "Slack message",
    id: "gEixA2rrkI",
    description: "Card subtitle of a Notify Slack step",
  },
  email: {
    defaultMessage: "Email",
    id: "0VV5IX5wgQ",
    description: "Card subtitle of a Send email step",
  },
  workspaceDefaultModel: {
    defaultMessage: "Workspace default model",
    id: "BZrGSz+oOV",
    description: "Card subtitle of an AI translate step that uses the workspace's default model",
  },
  storedFile: {
    defaultMessage: "Stored file",
    id: "AiJ+L13k14",
    description: "Card subtitle of a Create translation job step that translates a file",
  },
  textContent: {
    defaultMessage: "Text content",
    id: "pCRbYvYYWm",
    description: "Card subtitle of a Create translation job step that translates text",
  },
  taskTranslate: {
    defaultMessage: "Translate task",
    id: "mracIo4ibT",
    description: "Card subtitle of an Assign task step that creates a translate task",
  },
  taskEdit: {
    defaultMessage: "Post-edit task",
    id: "OJMTZfksmg",
    description: "Card subtitle of an Assign task step that creates a post-edit task",
  },
  taskProofread: {
    defaultMessage: "Proofread task",
    id: "OtoKLxGaJj",
    description: "Card subtitle of an Assign task step that creates a proofread task",
  },
  jobAndStrings: {
    defaultMessage: "Job and strings",
    id: "Nyd9DcQwf+",
    description: "Card subtitle of a Check progress step that checks a job and its strings",
  },
  strings: {
    defaultMessage: "Strings",
    id: "kATU01EIze",
    description: "Card subtitle of a progress step that checks strings",
  },
  translationPair: {
    defaultMessage: "Translation pair",
    id: "Ja0mWXDYmC",
    description: "Card subtitle of a Run QA step that checks one source and translation",
  },
  projectQa: {
    defaultMessage: "Project QA",
    id: "It3NjwQMlR",
    description: "Card subtitle of a Run QA step that checks a project",
  },
  selectProject: {
    defaultMessage: "Select project",
    id: "ypmogGOdWG",
    description: "Card subtitle of a step that still needs a project",
  },
  onlyEnabledRepository: {
    defaultMessage: "All project repositories",
    id: "CngVEdK0Nz",
    description:
      "Card subtitle of a Find string context step that searches every linked code repository of the project",
  },
  allSourceFiles: {
    defaultMessage: "All source files",
    id: "ix289x9OKd",
    description: "Card subtitle of a List source files step with no path filter",
  },
  allLanguages: {
    defaultMessage: "All languages",
    id: "25Zwc/KwXT",
    description: "Card subtitle of a Promote to Master TM step that promotes every language",
  },
  allFiles: {
    defaultMessage: "All files",
    id: "08F5U/ZCAK",
    description: "Card subtitle of a List review work step with no path filter",
  },
  sendToProject: {
    defaultMessage: "Send to project",
    id: "ZZWuVZhAI3",
    description: "Card subtitle of a Use translation as source step",
  },
  readBase64: {
    defaultMessage: "Read as base64",
    id: "dpQH4pYW+t",
    description: "Card subtitle of a Read file step",
  },
  readUtf8: {
    defaultMessage: "Read as UTF-8",
    id: "32SfuDXncf",
    description: "Card subtitle of a Read file step",
  },
  createStoredFile: {
    defaultMessage: "Create stored file",
    id: "oy2oRlNL7j",
    description: "Card subtitle of a Write file step with no file name yet",
  },
  convertTo: {
    defaultMessage: "Convert to {format}",
    id: "nqNDxngDZS",
    description: "Card subtitle of a Convert file step. {format} is such as JSON",
  },
  reassignJob: {
    defaultMessage: "Reassign job",
    id: "+D4UDtSnS5",
    description: "Card subtitle of an Update job step that changes the assignee",
  },
  updateJob: {
    defaultMessage: "Update job",
    id: "QSL6KCICZi",
    description: "Card subtitle of an Update job step",
  },
  strategyLeastBusy: {
    defaultMessage: "Least busy in each group",
    id: "rzArzThsk5",
    description: "Card subtitle of a Pick assignee step that picks the least busy person",
  },
  strategyRoundRobin: {
    defaultMessage: "Takes turns in each group",
    id: "LR98tSkr2f",
    description: "Card subtitle of a Pick assignee step that rotates through people",
  },
  strategyFirst: {
    defaultMessage: "First person in each group",
    id: "eCSL55NgWn",
    description: "Card subtitle of a Pick assignee step that picks the first person",
  },
  translationMemory: {
    defaultMessage: "Translation memory",
    id: "JftzqqpHoO",
    description: "Card subtitle of a Crowdin pre-translate step that uses translation memory",
  },
  machineTranslation: {
    defaultMessage: "Machine translation",
    id: "lpK/3eai8F",
    description: "Card subtitle of a Crowdin pre-translate step that uses an MT engine",
  },
  ai: {
    defaultMessage: "AI",
    id: "MWTlWa6lzy",
    description: "Card subtitle of a Crowdin pre-translate step that uses an AI prompt",
  },
  translate: {
    defaultMessage: "Translate",
    id: "hRfDHk2g8z",
    description: "Card subtitle of a Crowdin task step that creates translate tasks",
  },
  postEdit: {
    defaultMessage: "Post-edit",
    id: "nml3Bc8N+r",
    description: "Job type in a Pick assignee card row: post-editing",
  },
  proofread: {
    defaultMessage: "Proofread",
    id: "XE5FX+tb9u",
    description: "Card subtitle of a Crowdin task step that creates proofread tasks",
  },
  tasksAndStrings: {
    defaultMessage: "Tasks and strings",
    id: "Ti4dqB/SwM",
    description: "Card subtitle of a Crowdin progress step that checks tasks too",
  },
  noTms: {
    defaultMessage: "No TMS picked",
    id: "tcuFw4nOw8",
    description: "Card subtitle of a TMS step before a translation management system is picked",
  },
  tmsSmartling: {
    defaultMessage: "Smartling",
    id: "F87EXAxtX0",
    description: "Card subtitle of a TMS step that works with Smartling",
  },
  tmsPhrase: {
    defaultMessage: "Phrase",
    id: "qVJ+v1y7u8",
    description: "Card subtitle of a TMS step that works with Phrase",
  },
  tmsLokalise: {
    defaultMessage: "Lokalise",
    id: "bUxWXgPiwr",
    description: "Card subtitle of a TMS step that works with Lokalise",
  },
  noTracker: {
    defaultMessage: "No tracker picked",
    id: "U/8DE1mFif",
    description: "Card subtitle of a step that creates an issue, before Linear or Jira is picked",
  },
  trackerLinear: {
    defaultMessage: "Linear",
    id: "uD3KpLdObx",
    description: "Card subtitle of a step that creates an issue in Linear",
  },
  trackerJira: {
    defaultMessage: "Jira",
    id: "jQTR5RkcVj",
    description: "Card subtitle of a step that creates an issue in Jira",
  },
  rowTitle: {
    defaultMessage: "Title",
    id: "tz3zdswchW",
    description:
      "Label of the row with the issue's title on the card of a step that creates an issue",
  },
  oneCondition: {
    defaultMessage: "1 condition",
    id: "j9rLhrTP4T",
    description: "Card subtitle of an If step with a condition",
  },
  noCondition: {
    defaultMessage: "No condition",
    id: "9J8tXRUIBB",
    description: "Card subtitle of an If step without a condition",
  },
  cases: {
    defaultMessage: "{count, plural, =0 {No cases} one {# case} other {# cases}}",
    id: "LPBcBO5Lgj",
    description: "Card subtitle of a Switch step",
  },
  fields: {
    defaultMessage: "{count, plural, =0 {No fields} one {# field} other {# fields}}",
    id: "CnguAxNRwm",
    description: "Card subtitle of a step that sets or creates fields",
  },
  objects: {
    defaultMessage: "{count, plural, one {# object} other {# objects}}",
    id: "sSY+d6FNII",
    description: "Card subtitle of a Merge objects step",
  },
  noPath: {
    defaultMessage: "No path selected",
    id: "kUZYqtx7iF",
    description: "Card subtitle of a Select path step with no path",
  },
  orderedValues: {
    defaultMessage: "{count, plural, one {# ordered value} other {# ordered values}}",
    id: "yhGDrXVOWc",
    description: "Card subtitle of a Coalesce step",
  },
  compare: {
    defaultMessage: "Compare values",
    id: "+HRKh/Pnv3",
    description: "Card subtitle of a Compare step",
  },
  jsonParse: {
    defaultMessage: "JSON text to value",
    id: "WzKX1ZHKxZ",
    description: "Card subtitle of a Parse JSON step",
  },
  jsonStringify: {
    defaultMessage: "Value to JSON text",
    id: "XVZ0Gq4S5N",
    description: "Card subtitle of a JSON stringify step",
  },
  schemaValidate: {
    defaultMessage: "Validate JSON value",
    id: "Q7+cVal61c",
    description: "Card subtitle of a Validate schema step",
  },
  placeholders: {
    defaultMessage: "{count, plural, one {# placeholder} other {# placeholders}}",
    id: "w3dsb1r7OW",
    description: "Card subtitle of a Text template step",
  },
  segments: {
    defaultMessage: "{count, plural, one {# segment} other {# segments}}",
    id: "/zrvP5uqoh",
    description: "Card subtitle of a Concatenate step",
  },
  toolsAgent: {
    defaultMessage: "Tools agent",
    id: "7/BQhRWmH+",
    description: "Card subtitle of an AI agent step",
  },
  agentToolCount: {
    defaultMessage: "{count, plural, one {Agent with # tool} other {Agent with # tools}}",
    id: "YRcnJLQ8Fx",
    description: "Card subtitle of an AI agent step that has tools turned on",
  },
  decideQuestions: {
    defaultMessage: "{count, plural, one {# question} other {# questions}}",
    id: "Rpas+IDBow",
    description: "Card subtitle of a Decide step: how many questions it answers",
  },
  forEachItem: {
    defaultMessage: "For each item",
    id: "CUJWqmSRrU",
    description: "Card subtitle of a Loop step",
  },
  forEachLanguage: {
    defaultMessage: "For each language",
    id: "uAxcten7kZ",
    description: "Card subtitle of a Loop step that goes through target languages",
  },
  arrayTransform: {
    defaultMessage: "Transform a list",
    id: "82SuNoC7TA",
    description: "Card subtitle of an Array transform step",
  },
  attempts: {
    defaultMessage: "{count, plural, one {# attempt} other {# attempts}}",
    id: "SliePAgiGy",
    description: "Card subtitle of a Retry step",
  },
  retryPolicy: {
    defaultMessage: "Retry policy",
    id: "hCf3G4v9RZ",
    description: "Card subtitle of a Retry step without a maximum",
  },
  approval: {
    defaultMessage: "Waits for approval",
    id: "V0wC1kY5PO",
    description: "Card subtitle of a Human approval step with a reviewer",
  },
  selectReviewer: {
    defaultMessage: "Select reviewer or team",
    id: "HHnxdhmD33",
    description: "Card subtitle of a Human approval step with no reviewer",
  },
  waitFor: {
    defaultMessage: "Wait {duration}",
    id: "LEavlAPkLU",
    description: "Card subtitle of a Wait step. {duration} is such as 2 h",
  },
  waitUntilTime: {
    defaultMessage: "Wait until a time",
    id: "akZiu0bh1B",
    description: "Card subtitle of a Wait step that waits until a timestamp",
  },
  waitUntilCondition: {
    defaultMessage: "Wait until condition",
    id: "HZOY/UEFI+",
    description: "Card subtitle of a Wait step that waits for a condition",
  },
  completeWorkflow: {
    defaultMessage: "Complete workflow",
    id: "qvvgtbjCRJ",
    description: "Card subtitle of a Stop step that completes the workflow",
  },
  cancelWorkflow: {
    defaultMessage: "Cancel workflow",
    id: "q/VAfOogFz",
    description: "Card subtitle of a Stop step that cancels the workflow",
  },
  outputs: {
    defaultMessage: "{count, plural, one {# output} other {# outputs}}",
    id: "iNm8pHKBhN",
    description: "Card subtitle of a Return or Sequence step",
  },
  inputs: {
    defaultMessage: "{count, plural, one {# input} other {# inputs}}",
    id: "yrX0Xtyl2E",
    description: "Card subtitle of a Merge step",
  },
  tryCatch: {
    defaultMessage: "Try and catch",
    id: "PEnUX6Gpk5",
    description: "Card subtitle of a Try/Catch step",
  },
  callVersion: {
    defaultMessage: "Version {version}",
    id: "dOESvT0tuI",
    description: "Card subtitle of a Call workflow step",
  },
  selectWorkflow: {
    defaultMessage: "Select workflow",
    id: "sp4Q/jlxjy",
    description: "Card subtitle of a Call workflow step with no workflow",
  },
  slackSubtitle: {
    defaultMessage: "Slack",
    id: "GPVQvHzJlc",
    description: "Card subtitle of a Notify Slack step",
  },
  rowProject: {
    defaultMessage: "Project",
    id: "te8jMx41OG",
    description: "Row label on a workflow step card: the project",
  },
  rowFiles: {
    defaultMessage: "Files",
    id: "zcsqcoanXU",
    description: "Row label on a workflow step card: which files",
  },
  rowUploads: {
    defaultMessage: "Uploads",
    id: "UCS5PL6Qnw",
    description: "Row label on a Source upload card: new files only, or updates too",
  },
  rowLanguages: {
    defaultMessage: "Languages",
    id: "2WOkdq+8jr",
    description: "Row label on a workflow step card: target languages",
  },
  rowTranslationMemory: {
    defaultMessage: "Translation memory",
    id: "h8ZgEP2K/u",
    description: "Row label on an AI translate card",
  },
  rowChannel: {
    defaultMessage: "Channel",
    id: "y9ZhSJrJv3",
    description: "Row label on a Notify Slack card",
  },
  rowMessage: {
    defaultMessage: "Message",
    id: "6C/2vwBME9",
    description: "Row label on a Notify Slack card",
  },
  rowTask: {
    defaultMessage: "Task",
    id: "AE36K6I/Uf",
    description: "Row label on an Assign task card",
  },
  rowAssignee: {
    defaultMessage: "Assignee",
    id: "Icq+y8sClD",
    description: "Row label on an Assign task card",
  },
  jobTemplateRevision: {
    defaultMessage: "Job template, revision {revision}",
    id: "bmSVt0ZiDr",
    description:
      "Subtitle on an Apply job template card; revision is the pinned template revision number",
  },
  chooseJobTemplate: {
    defaultMessage: "Choose a job template",
    id: "weyYsVp5rL",
    description: "Subtitle on an Apply job template card before a template is chosen",
  },
  rowDue: {
    defaultMessage: "Due",
    id: "sWmM7qHT6y",
    description: "Row label on an Assign task card",
  },
  rowEveryoneElse: {
    defaultMessage: "Everyone else",
    id: "X3EThnRwfY",
    description: "Row label on a Pick assignee card: work no rule matches",
  },
  rowMoreRules: {
    defaultMessage: "{count, plural, one {# more rule} other {# more rules}}",
    id: "yhE1xxvRBh",
    description: "Row on a Pick assignee card when some rules are not listed",
  },
  anyProject: {
    defaultMessage: "Any project",
    id: "FC6GNpFmEF",
    description: "Row value: every project",
  },
  allFilesValue: {
    defaultMessage: "All files",
    id: "qikSpwJmjg",
    description: "Row value on a Source upload card: every file",
  },
  newFilesOnly: {
    defaultMessage: "New files only",
    id: "bQ6BOaOLMa",
    description: "Row value on a Source upload card",
  },
  newAndUpdated: {
    defaultMessage: "New and updated",
    id: "onaaZtbKsU",
    description: "Row value on a Source upload card",
  },
  allProjectLanguages: {
    defaultMessage: "All project languages",
    id: "mwAVGPDcs9",
    description: "Row value: every target language of the project",
  },
  on: {
    defaultMessage: "On",
    id: "2cmcv7eFjA",
    description: "Row value: a setting is on",
  },
  off: {
    defaultMessage: "Off",
    id: "Q61Gkts7hR",
    description: "Row value: a setting is off",
  },
  fromStep: {
    defaultMessage: "From {step}",
    id: "VuK2NoRcIh",
    description: "Row value when an earlier step fills the setting. {step} is that step's name",
  },
  fromEarlierStep: {
    defaultMessage: "From an earlier step",
    id: "rsxu3wCmQL",
    description: "Row value when an earlier step fills the setting",
  },
  chooseChannel: {
    defaultMessage: "Choose a channel",
    id: "y0xw+iYb54",
    description: "Row value on a Notify Slack card that has no channel yet",
  },
  chooseProject: {
    defaultMessage: "Choose a project",
    id: "fQobGxJr7J",
    description: "Row value on a card that has no project yet",
  },
  chooseSomeone: {
    defaultMessage: "Choose someone",
    id: "4t2XG62NGc",
    description: "Row value on an Assign task card with no assignee",
  },
  noDueDate: {
    defaultMessage: "No due date",
    id: "4ZUa0OCwTO",
    description: "Row value on an Assign task card",
  },
  dueInHours: {
    defaultMessage: "{hours, plural, one {In # hour} other {In # hours}}",
    id: "Sx16JBIdCa",
    description: "Row value on an Assign task card due some hours after it runs",
  },
  people: {
    defaultMessage: "{count, plural, one {# person} other {# people}}",
    id: "9fApqvlucM",
    description: "Row value on a Pick assignee card: how many people a rule lists",
  },
  noOneYet: {
    defaultMessage: "No one yet",
    id: "7BQqc7hBbW",
    description: "Row value on a Pick assignee card for a rule that lists nobody",
  },
  stop: {
    defaultMessage: "Stop",
    id: "G1kxv6sUgj",
    description: "Row value on a Pick assignee card when work no rule matches stops the workflow",
  },
  anyWork: {
    defaultMessage: "Any work",
    id: "hgmYdtfixK",
    description: "Row label on a Pick assignee card for a rule with no conditions",
  },
  editSettings: {
    defaultMessage: "Edit settings",
    id: "pbqqzwuRO1",
    description: "Hint at the foot of a workflow step card that opens its settings",
  },
  thingsToSet: {
    defaultMessage: "{count, plural, one {# thing to set} other {# things to set}}",
    id: "nSGDax4qpc",
    description: "Note at the foot of a workflow step card with settings still needed",
  },
  showWiring: {
    defaultMessage: "Show wiring",
    id: "QfHtxhsVt+",
    description: "Canvas toggle that shows every data port and data wire",
  },
  hideWiring: {
    defaultMessage: "Hide wiring",
    id: "Ukidg4ccgS",
    description: "Canvas toggle that hides data ports and wires again",
  },
  wiringHint: {
    defaultMessage: "Data ports and wires show on the selected step. Show wiring to see them all.",
    id: "6t7/wzXOzY",
    description: "Tooltip of the Show wiring canvas toggle",
  },
});
