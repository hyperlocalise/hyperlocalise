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

export const visualWorkflowEditorMessages = defineMessages({
  executionChildRuns: {
    defaultMessage: "Child workflow executions",
    id: "TIDKg7QM0N",
    description: "Heading for child workflow runs launched by the selected parent run",
  },
  untitledName: {
    defaultMessage: "Untitled workflow",
    id: "dfVzkj5hWL",
    description: "Default name for a new visual workflow mock",
  },
  executionsLoading: {
    defaultMessage: "Loading runs…",
    id: "2UzN/e58h6",
    description: "Loading state for the visual workflow executions tab",
  },
  executionsLoadFailed: {
    defaultMessage: "Couldn't load runs.",
    id: "ayNIs48XHf",
    description: "Shown in the visual workflow executions tab when its list of runs failed to load",
  },
  executionLoadFailed: {
    defaultMessage: "Couldn't load this run.",
    id: "Thm309V2wG",
    description: "Shown in the visual workflow executions tab when the selected run failed to load",
  },
  executionsEmpty: {
    defaultMessage: "No runs yet. Test the workflow or activate a production trigger.",
    id: "xCzhnb7LDc",
    description: "Empty state for the visual workflow executions list",
  },
  executionsSelectRun: {
    defaultMessage: "Select a run to inspect node-level status.",
    id: "3CTikplBoF",
    description: "Prompt when no run is selected in the executions tab",
  },
  executionsNoNodeRuns: {
    defaultMessage: "No node runs recorded for this execution yet.",
    id: "XDw6P/hnSY",
    description: "Empty node run table in executions detail",
  },
  executionNodeColumn: {
    defaultMessage: "Node",
    id: "U2UH4sKilD",
    description: "Column header for node id in execution detail",
  },
  executionStatusColumn: {
    defaultMessage: "Status",
    id: "86k8CEUaJ5",
    description: "Column header for node status in execution detail",
  },
  findStringContextHint: {
    defaultMessage:
      "Looks up each string of the file in your code and saves what it is, where it shows and how to translate it. Strings that already have context for their current text are skipped. Put this step before Create translation job so the job uses the context.",
    id: "fbQxDPYe82",
    description: "Help text at the top of the find string context step settings",
  },
  codeRepository: {
    defaultMessage: "Code repository",
    id: "FuYV4j4Nxx",
    description: "Label for the code repository picker on the find string context step",
  },
  findStringContextRepositoryHint: {
    defaultMessage:
      "All project repositories searches the project's linked code repositories (up to three), whatever provider they are on. When the project links none, it searches the workspace's enabled GitHub repositories instead, so link a GitLab or Bitbucket repository to the project or pick one here.",
    id: "3mYcpQiqOI",
    description: "Help text under the repository setting of the find string context step",
  },
  findStringContextOnlyEnabledRepository: {
    defaultMessage: "All project repositories",
    id: "yri6TDrIhH",
    description:
      "Repository option on the find string context step that searches every code repository of the project",
  },
  findStringContextMaxKeysHint: {
    defaultMessage: "Up to {max}. Strings over the limit are looked up on the next run.",
    id: "L2W/rBeeMM",
    description: "Help text under the strings-per-run setting of the find string context step",
  },
  promoteTargetLocaleHint: {
    defaultMessage: "For example fr-FR. Leave it empty to promote every language.",
    id: "vdnSMw32no",
    description: "Help text under the language setting of the Promote to Master TM step",
  },
  jsonParseTextHint: {
    defaultMessage: "Enter JSON text or connect a string output from an earlier step.",
    id: "RhYn29mibB",
    description: "Parse JSON node text input help",
  },
  schemaValidateSchemaHint: {
    defaultMessage: "Use a bounded JSON Schema object. Remote references are not supported.",
    id: "YjRk5tT6GE",
    description: "Schema validation node schema input help",
  },
  compareOperator: {
    defaultMessage: "Operator",
    id: "dCCEY6kz9i",
    description: "Compare node operator label",
  },
  compareOperands: {
    defaultMessage: "Values",
    id: "njxiURMl+2",
    description: "Compare node operand list heading",
  },
  compareOperandName: {
    defaultMessage: "Value {index} name",
    id: "XJR0C7/H1v",
    description: "Compare operand name",
  },
  compareOperandType: {
    defaultMessage: "Value {index} type",
    id: "eXV1+dyKel",
    description: "Compare operand type",
  },
  addCompareOperand: {
    defaultMessage: "Add condition",
    id: "AkRNBWljz9",
    description: "Add a boolean condition to Compare",
  },
  removeCompareOperand: {
    defaultMessage: "Remove condition {index}",
    id: "AS1Jb1Fn/X",
    description: "Remove a boolean condition from Compare",
  },
  compareLocaleEnabled: {
    defaultMessage: "Use locale-aware string comparison",
    id: "dAqONPnRrf",
    description: "Enable locale-aware comparison",
  },
  compareLocale: {
    defaultMessage: "Locale",
    id: "O+MFwwsPPs",
    description: "Compare locale input label",
  },
  compareSensitivity: {
    defaultMessage: "Sensitivity",
    id: "dhCHuarVuj",
    description: "Compare collation sensitivity label",
  },
  compareEqual: { defaultMessage: "Equals", id: "xlj1vkYPSY", description: "Equals operator" },
  compareNotEqual: {
    defaultMessage: "Does not equal",
    id: "EuDRqs/vI3",
    description: "Not equal operator",
  },
  compareGreaterThan: {
    defaultMessage: "Greater than",
    id: "fntWWIAzLn",
    description: "Greater than operator",
  },
  compareGreaterThanOrEqual: {
    defaultMessage: "Greater than or equal",
    id: "0C/YKQiT4r",
    description: "Greater than or equal operator",
  },
  compareLessThan: {
    defaultMessage: "Less than",
    id: "va2mte2j4z",
    description: "Less than operator",
  },
  compareLessThanOrEqual: {
    defaultMessage: "Less than or equal",
    id: "pvRSTX9opI",
    description: "Less than or equal operator",
  },
  compareContains: {
    defaultMessage: "Contains",
    id: "f8G+byGKq6",
    description: "Contains operator",
  },
  compareStartsWith: {
    defaultMessage: "Starts with",
    id: "CkGJqwlYH7",
    description: "Starts with operator",
  },
  compareEndsWith: {
    defaultMessage: "Ends with",
    id: "qb04+Om/Pt",
    description: "Ends with operator",
  },
  compareAnd: { defaultMessage: "AND", id: "IjB6PL5Pbn", description: "Boolean AND operator" },
  compareOr: { defaultMessage: "OR", id: "fymXCpx8Nq", description: "Boolean OR operator" },
  compareNot: { defaultMessage: "NOT", id: "WNvJxgRGRU", description: "Boolean NOT operator" },
  coalesceInputs: {
    defaultMessage: "Ordered values",
    id: "MkbQjfMTez",
    description: "Coalesce input list heading",
  },
  coalesceInputName: {
    defaultMessage: "Value {index} name",
    id: "D/faoWI8RU",
    description: "Coalesce input name",
  },
  coalesceInputType: {
    defaultMessage: "Value {index} type",
    id: "MIg3Z6IKsj",
    description: "Coalesce input type",
  },
  coalesceUseDefault: {
    defaultMessage: "Use an inline default when this value is missing",
    id: "DoLTEHWiIY",
    description: "Coalesce inline default toggle",
  },
  coalesceInputDefault: {
    defaultMessage: "Value {index} default",
    id: "kvULP2fnaS",
    description: "Coalesce inline default input",
  },
  moveCoalesceInputUp: {
    defaultMessage: "Move value {index} up",
    id: "rBsLPnxGVI",
    description: "Move a Coalesce input earlier",
  },
  moveCoalesceInputDown: {
    defaultMessage: "Move value {index} down",
    id: "5Hth+Ot9Y5",
    description: "Move a Coalesce input later",
  },
  removeCoalesceInput: {
    defaultMessage: "Remove value {index}",
    id: "+YutChOmrJ",
    description: "Remove a Coalesce input",
  },
  addCoalesceInput: {
    defaultMessage: "Add value",
    id: "4qQ8w1wkBs",
    description: "Add a Coalesce input",
  },
  coalesceMissingValues: {
    defaultMessage: "Treat as missing",
    id: "qz5T3p0D5s",
    description: "Coalesce missing value policies heading",
  },
  coalesceTreatNullAsMissing: {
    defaultMessage: "Null",
    id: "UzoZZwyTmn",
    description: "Treat null as missing",
  },
  coalesceTreatEmptyStringAsMissing: {
    defaultMessage: "Empty strings",
    id: "Epdqy+744r",
    description: "Treat empty strings as missing",
  },
  coalesceTreatEmptyArrayAsMissing: {
    defaultMessage: "Empty arrays",
    id: "G/w7K4ugTL",
    description: "Treat empty arrays as missing",
  },
  coalesceTreatEmptyObjectAsMissing: {
    defaultMessage: "Empty objects",
    id: "kPeBr6eZSu",
    description: "Treat empty objects as missing",
  },
  selectPathPathDescription: {
    defaultMessage:
      "Use dots for object keys and brackets for array indexes, for example customer.orders[0].id.",
    id: "/9bgfNfWmW",
    description: "Help for Select Path path syntax",
  },
  selectPathMissingError: {
    defaultMessage: "Fail the step",
    id: "oRNiCCPUi7",
    description: "Select Path missing path error option",
  },
  selectPathMissingOptional: {
    defaultMessage: "Return an optional value",
    id: "aKysXi8qyT",
    description: "Select Path optional missing value option",
  },
  selectPathMissingDefault: {
    defaultMessage: "Use a default value",
    id: "dTqGntxrW3",
    description: "Select Path default missing value option",
  },
  createObjectFieldsEmpty: {
    defaultMessage: "Add a named field to construct an object.",
    id: "kO17DbZxuG",
    description: "Empty Create Object field list help",
  },
  createObjectFieldName: {
    defaultMessage: "Object field {index} name",
    id: "Ha0TLn977I",
    description: "Create Object field name input",
  },
  createObjectFieldType: {
    defaultMessage: "Object field {index} type",
    id: "rh2+BteZ5e",
    description: "Create Object field type selector",
  },
  createObjectFieldDefault: {
    defaultMessage: "Object field {index} default",
    id: "qOKUAtOaFb",
    description: "Create Object field default value input",
  },
  createObjectUseDefault: {
    defaultMessage: "Use inline default",
    id: "VoaTgvMGb7",
    description: "Create Object checkbox to store an inline default value",
  },
  addCreateObjectField: {
    defaultMessage: "Add object field",
    id: "KdJvt1B/0f",
    description: "Add a Create Object field",
  },
  removeCreateObjectField: {
    defaultMessage: "Remove object field {index}",
    id: "BHHt9+y7Na",
    description: "Remove a Create Object field",
  },
  moveCreateObjectFieldUp: {
    defaultMessage: "Move object field {index} up",
    id: "8bubQShwFP",
    description: "Move a Create Object field upward",
  },
  moveCreateObjectFieldDown: {
    defaultMessage: "Move object field {index} down",
    id: "nB3IXQfE4i",
    description: "Move a Create Object field downward",
  },
  mergeObjectsConflictReject: {
    defaultMessage: "Reject conflicts",
    id: "JlldqkR4C6",
    description: "Merge Objects policy that fails when keys overlap",
  },
  mergeObjectsConflictFirstWins: {
    defaultMessage: "First object wins",
    id: "GaqidMa6rb",
    description: "Merge Objects policy that keeps the earlier overlapping value",
  },
  mergeObjectsConflictLastWins: {
    defaultMessage: "Last object wins",
    id: "nWyqpLBFh/",
    description: "Merge Objects policy that keeps the later overlapping value",
  },
  mergeObjectsInputName: {
    defaultMessage: "Merge object {index} name",
    id: "f/XNJ63dud",
    description: "Merge Objects input name field",
  },
  addMergeObjectsInput: {
    defaultMessage: "Add object input",
    id: "3PWsvMVfTw",
    description: "Add a Merge Objects input",
  },
  removeMergeObjectsInput: {
    defaultMessage: "Remove merge object {index}",
    id: "PV2k2eiaiP",
    description: "Remove a Merge Objects input",
  },
  moveMergeObjectsInputUp: {
    defaultMessage: "Move merge object {index} up",
    id: "gO4ZluW8Rk",
    description: "Move a Merge Objects input upward",
  },
  moveMergeObjectsInputDown: {
    defaultMessage: "Move merge object {index} down",
    id: "gBrgYSI8np",
    description: "Move a Merge Objects input downward",
  },
  translationAsSourceHint: {
    defaultMessage:
      "The file is sent once every string is approved. Until then the step fails, and the run can be retried.",
    id: "9eLvYD6Mmc",
    description: "Help text above the settings of the use translation as source step",
  },
  translationAsSourceJobIdHint: {
    defaultMessage:
      "The finished task, from a Job changed trigger with Job kinds set to Proofread and New status set to Succeeded.",
    id: "X9/tMTQPl+",
    description: "Help text under the Job ID setting of the use translation as source step",
  },
  translationAsSourceDestinationHint: {
    defaultMessage: "Its source language must be one the task's project translates into.",
    id: "Qne7ssswyd",
    description:
      "Help text under the Send to project setting of the use translation as source step",
  },
  jobChangedEventCreated: {
    defaultMessage: "Job created",
    id: "OzxhHflCxK",
    description: "Checkbox on the job changed trigger for runs when a job is created",
  },
  jobChangedEventStatusChanged: {
    defaultMessage: "Status changed",
    id: "U9+1FmfAQd",
    description: "Checkbox on the job changed trigger for runs when a job changes status",
  },
  jobChangedEventAssigneeChanged: {
    defaultMessage: "Assignee changed",
    id: "YQQTccmttg",
    description: "Checkbox on the job changed trigger for runs when a job is reassigned",
  },
  jobChangedEventDueDateChanged: {
    defaultMessage: "Due date changed",
    id: "wPTA4YSzzl",
    description: "Checkbox on the job changed trigger for runs when a job's due date changes",
  },
  jobChangedEventUrgencyChanged: {
    defaultMessage: "Marked as urgent or not",
    id: "8I8ZXoUXME",
    description:
      "Checkbox on the job changed trigger for runs when a job or a file in it is marked as urgent, or no longer is",
  },
  jobChangedEventDetailsChanged: {
    defaultMessage: "Title or description changed",
    id: "9VyHOZMJ55",
    description:
      "Checkbox on the job changed trigger for runs when a job's title or description changes",
  },
  jobChangedFiltersHint: {
    defaultMessage: "Leave a group unticked to match all of it.",
    id: "7CQNMRs4uT",
    description:
      "Hint under the job changed trigger filters explaining that an empty group matches everything",
  },
  jobKindTranslation: {
    defaultMessage: "Translation",
    id: "sZQGYSlu1H",
    description: "Job kind option on the job changed trigger",
  },
  jobKindResearch: {
    defaultMessage: "Research",
    id: "reIlcT0QRC",
    description: "Job kind option on the job changed trigger",
  },
  jobKindReview: {
    defaultMessage: "Review",
    id: "O+emHrgUxr",
    description: "Job kind option on the job changed trigger",
  },
  jobKindPostEdit: {
    defaultMessage: "Post-edit",
    id: "OOGPf6At4J",
    description: "Job kind checkbox on the job changed trigger: a post-edit task for a person",
  },
  jobKindProofread: {
    defaultMessage: "Proofread",
    id: "T2vE02BwKa",
    description: "Job kind option on the job changed trigger",
  },
  jobKindSync: {
    defaultMessage: "Sync",
    id: "y2+HBcJTpS",
    description: "Job kind option on the job changed trigger",
  },
  jobKindAssetManagement: {
    defaultMessage: "Asset management",
    id: "sLTQn6B7e0",
    description: "Job kind option on the job changed trigger",
  },
  jobStatusQueued: {
    defaultMessage: "Queued",
    id: "79V3a1PcwL",
    description: "Job status option on the job changed trigger",
  },
  jobStatusRunning: {
    defaultMessage: "Running",
    id: "mJu4OMDjxt",
    description: "Job status option on the job changed trigger",
  },
  jobStatusSucceeded: {
    defaultMessage: "Succeeded",
    id: "rzBQEN3n2o",
    description: "Job status option on the job changed trigger",
  },
  jobStatusFailed: {
    defaultMessage: "Failed",
    id: "kGodH9H/M5",
    description: "Job status option on the job changed trigger",
  },
  jobStatusWaitingForReview: {
    defaultMessage: "Waiting for review",
    id: "0G2aUMQEkR",
    description: "Job status option on the job changed trigger",
  },
  jobStatusCancelled: {
    defaultMessage: "Cancelled",
    id: "Q1GxejEHOl",
    description: "Job status option on the job changed trigger",
  },
  duplicateNodes: {
    defaultMessage: "Duplicate",
    id: "xdd2UBxiby",
    description: "Shortcut label for duplicating the selected workflow steps",
  },
  backToPicker: {
    defaultMessage: "Back",
    id: "OJJq7qIvtH",
    description: "Button to leave node config and return to the picker",
  },
  configTitle: {
    defaultMessage: "Configure step",
    id: "t4mVRTnKLW",
    description: "Right panel heading when a node is selected",
  },
  stepSettingsTabs: {
    defaultMessage: "Step settings",
    id: "kzH21n29Rp",
    description:
      "Accessible name of the tabs that switch between the parts of a workflow step's settings",
  },
  ifStepFails: {
    defaultMessage: "If this step fails",
    id: "wBBk0AbwLo",
    description:
      "Heading of the collapsed part of a workflow step's settings that holds its error behaviour",
  },
  disconnectInput: {
    defaultMessage: "Disconnect",
    id: "kEhYEqOX8G",
    description: "Button that removes the data wire feeding a workflow step's setting",
  },
  removeBinding: {
    defaultMessage: "Remove",
    id: "cRhF5oMlHA",
    description: "Button that removes the stored binding feeding a workflow step's setting",
  },
  fixedValueSource: {
    defaultMessage: "Fixed value",
    id: "Dhw0m5NXT1",
    description:
      "Name of a stored literal binding shown as the source of a workflow step's setting",
  },
  templateSource: {
    defaultMessage: "Template",
    id: "2+el5hYSzQ",
    description:
      "Name of a stored template binding shown as the source of a workflow step's setting",
  },
  credentialSource: {
    defaultMessage: "Saved credential",
    id: "FWjftu2kiI",
    description:
      "Name of a stored credential binding shown as the source of a workflow step's setting",
  },
  configurationTab: {
    defaultMessage: "Configuration",
    id: "GxutMPC4gp",
    description: "Tab of a workflow step's settings that holds the step's own form",
  },
  outputsTab: {
    defaultMessage: "Outputs",
    id: "mqq6dTwRZM",
    description: "Visual workflow editor control",
  },
  testTab: {
    defaultMessage: "Test",
    id: "VjG0Zt9Hr8",
    description:
      "Tab of a workflow step's settings that holds the values the step uses in a test run",
  },
  testDataTriggerDescription: {
    defaultMessage:
      "The event this trigger passes on when you test the workflow. Real runs use the real event.",
    id: "kC1soSUZq7",
    description: "Explains the Test tab of a workflow trigger",
  },
  testDataActionDescription: {
    defaultMessage:
      "What this step returns in a test run while it uses its test data, in place of doing its work. Nothing is made up: a value left empty stops the test.",
    id: "kHvyGVv5TJ",
    description: "Explains the Test tab of a workflow step that calls out to another service",
  },
  testDataFillExamples: {
    defaultMessage: "Fill with examples",
    id: "kN6qwzFh/5",
    description:
      "Button on a workflow step's Test tab that writes example values into its empty fields",
  },
  testDataUseLastRun: {
    defaultMessage: "Use last run",
    id: "JVogogkuBP",
    description:
      "Button on a workflow step's Test tab that copies the step's output from the last run",
  },
  testDataClear: {
    defaultMessage: "Clear",
    id: "1U9PZ5VcN2",
    description: "Button on a workflow step's Test tab that removes all its test values",
  },
  testDataOptional: {
    defaultMessage: "optional",
    id: "Bb2iyK74xB",
    description: "Marks a test value a workflow step can do without",
  },
  testDataNeeded: {
    defaultMessage: "Needed for a test run.",
    id: "zRCtWtCl4W",
    description: "Under an empty required test value of a workflow step",
  },
  testDataReadByStep: {
    defaultMessage: "Another step reads this, so a test run needs it.",
    id: "NbAZVkN3TH",
    description: "Under an empty optional test value that another workflow step uses",
  },
  testDataNotSet: {
    defaultMessage: "Not set",
    id: "wQGnFQYS2q",
    description: "Placeholder of a true or false test value that has no value yet",
  },
  testDataChooseProject: {
    defaultMessage: "Choose a project",
    id: "zDoKlB01Q1",
    description: "Placeholder of the project picker on a workflow trigger's Test tab",
  },
  testDataJson: {
    defaultMessage: "All test data (JSON)",
    id: "T17lvAfQL0",
    description: "Label of the box that shows all of a workflow step's test values as JSON",
  },
  testDataInvalidJson: {
    defaultMessage: "Enter valid JSON.",
    id: "JQuMZXhBtU",
    description: "Under a test value of a workflow step whose JSON cannot be read",
  },
  testRunMissingData: {
    defaultMessage:
      "{count, plural, one {A test value is missing} other {# test values are missing}}",
    id: "c43lsobCtO",
    description: "Toast when a workflow test run is not started because test values are not set",
  },
  testRunMissingDataFirst: {
    defaultMessage: "Set {path} on the Test tab of {step}.",
    id: "ch9gwSSThi",
    description:
      "Under the missing test values toast: the first one to set. {path} is a field name, {step} a step's name",
  },
  testRunMissingDataShow: {
    defaultMessage: "Show",
    id: "mqYq/LYRBZ",
    description: "Action of the missing test values toast that opens the step's Test tab",
  },
  testRunCouldNotStart: {
    defaultMessage: "Couldn't start the test run.",
    id: "4he1etKKLy",
    description: "Toast when the request that starts a workflow test run fails",
  },
  testSettingsHint: {
    defaultMessage:
      "Each trigger and each step that calls out has a Test tab in its settings for the values a test run uses.",
    id: "0pyGkDDDgZ",
    description: "In the test settings popover of the workflow editor, where test values are set",
  },
  runCopiedToTestData: {
    defaultMessage: "{count, plural, one {Copied to # step} other {Copied to # steps}}",
    id: "iyJpa45O0c",
    description:
      "Shown for two seconds beside a button, after a past run's values were copied into the steps' test data",
  },
  runNotCopiedToTestData: {
    defaultMessage: "Couldn't use this run as test data",
    id: "kFF9dVmql4",
    description: "Under a past workflow run, when none of its values could be copied",
  },
  runNotCopiedToTestDataReason: {
    defaultMessage: "No step in this workflow has a result from this run. Choose another run.",
    id: "x9YlpHXJIV",
    description: "Why none of a past run's values were copied into the steps' test data",
  },
  useRunAsTestData: {
    defaultMessage: "Use as test data",
    id: "CQU1/0C8er",
    description: "Button on a past workflow run that copies its values into the steps' test data",
  },
  triggerType: {
    defaultMessage: "Trigger",
    id: "cSkIY27SIk",
    description: "Label for changing the selected visual workflow trigger type",
  },
  httpBodyNone: {
    defaultMessage: "None",
    id: "jtMuzhGEyo",
    description: "HTTP node body type none option",
  },
  httpBodyJson: {
    defaultMessage: "JSON",
    id: "n5goMj2vzm",
    description: "HTTP node body type json option",
  },
  httpBodyText: {
    defaultMessage: "Text",
    id: "8Xv6VRwnt8",
    description: "HTTP node body type text option",
  },
  httpAuthNone: {
    defaultMessage: "None",
    id: "LfRnarhSYl",
    description: "HTTP node auth none option",
  },
  httpAuthBearer: {
    defaultMessage: "Bearer token",
    id: "VaBWbObFr8",
    description: "HTTP node bearer auth option",
  },
  httpAuthApiKey: {
    defaultMessage: "API key",
    id: "JxY8wqGfw1",
    description: "HTTP node api key auth option",
  },
  httpAuthToken: {
    defaultMessage: "Credential ID",
    id: "LDHGi8vihl",
    description: "HTTP node auth token label",
  },
  httpAuthHeaderName: {
    defaultMessage: "Header name",
    id: "GYOEi48Bxv",
    description: "HTTP node api key header name label",
  },
  onErrorStop: {
    defaultMessage: "Stop workflow",
    id: "lPNvi3t9/d",
    description: "Stop workflow on node error",
  },
  onErrorContinue: {
    defaultMessage: "Continue workflow",
    id: "1GLSyoUT4Z",
    description: "Continue workflow on node error",
  },
  onErrorBranch: {
    defaultMessage: "Error branch",
    id: "UJFX+3Y3fz",
    description: "Route to error branch on node error",
  },
  stopCompleted: {
    defaultMessage: "Complete successfully",
    id: "pjmwxFyZ2z",
    description: "Successful Stop outcome",
  },
  stopCancelled: {
    defaultMessage: "Cancel intentionally",
    id: "3hgvf7DCgl",
    description: "Cancelled Stop outcome",
  },
  returnOutputsEmpty: {
    defaultMessage: "No outputs declared. The workflow will return successfully without data.",
    id: "PcwPy1ufB6",
    description: "Empty Return output list help",
  },
  returnOutputName: {
    defaultMessage: "Returned output {index}",
    id: "dKnZgBqrxq",
    description: "Return output name field",
  },
  returnOutputType: {
    defaultMessage: "Returned output {index} type",
    id: "L1do6DT9ul",
    description: "Return output type field",
  },
  addReturnOutput: {
    defaultMessage: "Add returned output",
    id: "Shn4LOznrH",
    description: "Add Return output button",
  },
  removeReturnOutput: {
    defaultMessage: "Remove returned output {index}",
    id: "EHt7HrHrIe",
    description: "Remove Return output button",
  },
  sequenceOutputsEmpty: {
    defaultMessage: "No outputs configured.",
    id: "9DlFb+wOTr",
    description: "Message shown when a Sequence has no outputs",
  },
  sequenceOutputLabel: {
    defaultMessage: "Output {index}",
    id: "zljXhBmvix",
    description: "Sequence execution output label",
  },
  addSequenceOutput: {
    defaultMessage: "Add output",
    id: "NVCqz7i9kK",
    description: "Add a Sequence execution output",
  },
  removeSequenceOutput: {
    defaultMessage: "Remove output {index}",
    id: "NJNmXs5MqR",
    description: "Remove a Sequence execution output",
  },
  moveSequenceOutputUp: {
    defaultMessage: "Move output {index} up",
    id: "OKuhgUJXOJ",
    description: "Move a Sequence output upward",
  },
  moveSequenceOutputDown: {
    defaultMessage: "Move output {index} down",
    id: "exjYr2VS99",
    description: "Move a Sequence output downward",
  },
  mergeModeAll: {
    defaultMessage: "All selected paths",
    id: "JmHjqkDgSi",
    description: "Wait for all selected Merge inputs",
  },
  mergeModeAny: {
    defaultMessage: "Any selected path",
    id: "CVYpUuUKdZ",
    description: "Continue after any selected Merge input",
  },
  mergeModeFirstSuccess: {
    defaultMessage: "First successful path",
    id: "r9FOHZyK+0",
    description: "Continue after the first successful Merge input",
  },
  mergeInputName: {
    defaultMessage: "Input {index}",
    id: "bL+wwPFNwO",
    description: "Merge execution input name placeholder",
  },
  addMergeInput: {
    defaultMessage: "Add input",
    id: "rKDq5xVpUS",
    description: "Add a Merge execution input",
  },
  removeMergeInput: {
    defaultMessage: "Remove input {index}",
    id: "FdmB8M+qZc",
    description: "Remove a Merge execution input",
  },
  moveMergeInputUp: {
    defaultMessage: "Move input {index} up",
    id: "V99Pmv6BsN",
    description: "Move a Merge input upward",
  },
  moveMergeInputDown: {
    defaultMessage: "Move input {index} down",
    id: "QugOsjCCw4",
    description: "Move a Merge input downward",
  },
  humanApprovalReviewerType: {
    defaultMessage: "Reviewer type",
    id: "+nKpOXtDzW",
    description: "Human Approval reviewer type field",
  },
  humanApprovalReviewerUser: {
    defaultMessage: "User",
    id: "BC+EYtp52c",
    description: "Human Approval user reviewer option",
  },
  humanApprovalReviewerTeam: {
    defaultMessage: "Team",
    id: "DgvKFCDcyk",
    description: "Human Approval team reviewer option",
  },
  humanApprovalReviewerId: {
    defaultMessage: "Reviewer or team ID",
    id: "yC1DFxWE4z",
    description: "Human Approval reviewer identifier field",
  },
  humanApprovalPrompt: {
    defaultMessage: "Approval request",
    id: "vW4Y6bvp8n",
    description: "Human Approval prompt field",
  },
  humanApprovalArtifactReference: {
    defaultMessage: "Artifact reference (optional)",
    id: "NCCUCBym5a",
    description: "Human Approval protected artifact reference field",
  },
  humanApprovalJobReference: {
    defaultMessage: "Job reference (optional)",
    id: "JHWc0sKhNb",
    description: "Human Approval job reference field",
  },
  humanApprovalDeadline: {
    defaultMessage: "Deadline",
    id: "sSzIe3av3r",
    description: "Human Approval deadline field",
  },
  humanApprovalDeadlineHint: {
    defaultMessage:
      "A fixed date and time. Leave it empty in a workflow that runs more than once, and set the hours below.",
    id: "PVA3iyttSq",
    description: "Hint under the Human Approval deadline field",
  },
  humanApprovalDueInHoursHint: {
    defaultMessage:
      "Counted from when the step asks for the approval, for example 48 for two days. Used when the deadline above is empty.",
    id: "5QWcD3fyOp",
    description: "Hint under the Due in (hours) setting of a Human Approval step",
  },
  waitModeDuration: {
    defaultMessage: "Duration",
    id: "CPWLg67zI3",
    description: "Wait for a duration mode",
  },
  waitModeTimestamp: {
    defaultMessage: "Until timestamp",
    id: "EgoeBfG+CV",
    description: "Wait until a timestamp mode",
  },
  waitModeCondition: {
    defaultMessage: "Until condition",
    id: "4B/yIypHTz",
    description: "Wait until a condition mode",
  },
  switchCaseValue: {
    defaultMessage: "Case {index}",
    id: "bE+/1fvD7l",
    description: "Placeholder for switch case value input",
  },
  addSwitchCase: {
    defaultMessage: "Add case",
    id: "n4hpRZLl37",
    description: "Button to add a switch case",
  },
  removeSwitchCase: {
    defaultMessage: "Remove case {index}",
    id: "FcPrCbZm2T",
    description: "Accessible label for removing a numbered switch case",
  },
  setFieldName: {
    defaultMessage: "Field name",
    id: "UWp9ixlYUw",
    description: "Set node field name placeholder",
  },
  setFieldValue: {
    defaultMessage: "Value",
    id: "B6FNmz1hFv",
    description: "Set node field value placeholder",
  },
  removeKeyValuePair: {
    defaultMessage: "Remove row {number}",
    id: "ei4R+ePmou",
    description:
      "Screen reader name of the trash button beside one row of the key-value editor. {number} is the position of the row.",
  },
  keyValueFieldName: {
    defaultMessage: "{list}: {field} {row, number}",
    id: "WJqvvSuNyt",
    description:
      "Name for screen readers of one field in a list of key and value pairs, such as Headers: Key 2",
  },
  keyValueKey: {
    defaultMessage: "Key",
    id: "Is9VBW0Pl3",
    description: "Key placeholder for key-value editor",
  },
  keyValueValue: {
    defaultMessage: "Value",
    id: "umK6yIapNV",
    description: "Value placeholder for key-value editor",
  },
  addKeyValuePair: {
    defaultMessage: "Add row",
    id: "fYm7crAvvb",
    description: "Button to add key-value row",
  },
  nodeOutputTitle: {
    defaultMessage: "Last output",
    id: "I4MDdItT7N",
    description: "Heading for inline node output inspector",
  },
  aiPromptHint: {
    defaultMessage:
      "The task for this run. Use earlier steps' fields to give it the data to work on.",
    id: "oPFY7EKKHF",
    description: "Help text under the AI agent step's prompt field",
  },
  aiInstructionsHint: {
    defaultMessage:
      "How the agent should work on every run: tone, format, rules and what to leave out.",
    id: "jYFDvRM8aI",
    description: "Help text under the AI agent step's instructions field",
  },
  aiInstructionsPlaceholder: {
    defaultMessage: "Reply in Markdown. Keep it under 200 words.",
    id: "sp2r08Jepe",
    description: "Placeholder example in the AI agent step's instructions field",
  },
  aiSkillsHint: {
    defaultMessage:
      "Ready-made procedures the agent follows. Adding one turns on the tools it needs.",
    id: "oIKSBKjR6W",
    description: "Help text under the AI agent step's skills heading",
  },
  aiToolsHint: {
    defaultMessage:
      "What the agent may use while it works. With no tools, it answers from the prompt alone.",
    id: "NUm8MTN9Iw",
    description: "Help text under the AI agent step's tools heading",
  },
  aiToolWebSearch: {
    defaultMessage: "Search the web",
    id: "9NjFRgZVd1",
    description: "AI agent tool: search the live web",
  },
  aiToolWebSearchHint: {
    defaultMessage: "Looks up current facts, news and competitors, with sources.",
    id: "2sXsEe65Vu",
    description: "Description of the web search tool for the AI agent step",
  },
  aiToolFetchUrl: {
    defaultMessage: "Read web pages",
    id: "nSlUOlCKOC",
    description: "AI agent tool: open and read a URL",
  },
  aiToolConflict: {
    defaultMessage:
      "Can't be on with {tool} in the same step, so repository content stays private.",
    id: "cKOhNhLylN",
    description:
      "Note under an AI agent step tool. {tool} is the name of the other tool that cannot be turned on at the same time",
  },
  aiToolFetchUrlHint: {
    defaultMessage: "Opens a public URL and reads its text.",
    id: "QVIM/OKT+p",
    description: "Description of the read web pages tool for the AI agent step",
  },
  aiToolGlossary: {
    defaultMessage: "Look up glossary terms",
    id: "FZH1zfg60K",
    description: "AI agent tool: search the workspace glossaries",
  },
  aiToolGlossaryHint: {
    defaultMessage: "Finds approved and forbidden terms in your glossaries.",
    id: "Gif0fYZhZx",
    description: "Description of the glossary tool for the AI agent step",
  },
  aiToolGuidelines: {
    defaultMessage: "Search guidelines",
    id: "TIo505tanl",
    description: "AI agent tool: search uploaded guideline documents",
  },
  aiToolGuidelinesHint: {
    defaultMessage: "Finds passages in your uploaded style guides and brand rules.",
    id: "oqOWFkZcTt",
    description: "Description of the guidelines tool for the AI agent step",
  },
  aiToolGithub: {
    defaultMessage: "Read a GitHub repository",
    id: "/n8sH/HNlJ",
    description: "AI agent tool: read a GitHub repository",
  },
  aiToolGithubHint: {
    defaultMessage: "Reads files and history in a repository. It changes nothing.",
    id: "U80C11QFD0",
    description: "Description of the GitHub repository tool for the AI agent step",
  },
  aiGithubRefHint: {
    defaultMessage: "Leave blank for the repository's default branch.",
    id: "OXiwf6EFzl",
    description: "Help text under the AI agent step's Git ref field",
  },
  aiGithubNotConnected: {
    defaultMessage: "Connect GitHub in Settings to let the agent read a repository.",
    id: "YaItCut3JK",
    description: "Shown in the AI agent step when GitHub is not connected",
  },
  aiSkillNeedsTool: {
    defaultMessage: "Turning this off also removes {skills}, which needs it.",
    id: "iNEanBEy7h",
    description: "Hint shown when a tool is required by an added skill",
  },
  aiModelSlot: {
    defaultMessage: "Chat model",
    id: "m0gQ9lgLTM",
    description: "Disabled AI node slot label for a chat model",
  },
  aiToolsSlot: {
    defaultMessage: "Tools",
    id: "4nvKEU8P6F",
    description: "Disabled AI node slot label for tools",
  },
  stubSlotHint: {
    defaultMessage: "Uses the workspace AI Engine.",
    id: "GOCzWjzueG",
    description: "Hint under disabled AI agent configuration slots",
  },
  noConfig: {
    defaultMessage:
      "This step has nothing to set up. Its outputs are on the Outputs tab, and its sample event on the Test tab.",
    id: "iUENcP8UXx",
    description: "Config panel empty copy for a manual trigger, which has no fields",
  },
  noSettings: {
    defaultMessage: "This step has nothing to set up. Its outputs are on the Outputs tab.",
    id: "KbaeWqdfEa",
    description: "Config panel empty copy for a step without fields",
  },
  editBindingAsText: {
    defaultMessage: "Edit as text",
    id: "X+6eLCg8p5",
    description:
      "Button that turns a stored fixed value or template of a workflow step's setting into the setting's own text",
  },
  testSettings: {
    defaultMessage: "Test settings",
    id: "mhtqPj5f5v",
    description:
      "Name of the button and popover beside Test workflow that holds the live test switch",
  },
  testRunFailed: {
    defaultMessage: "Workflow test run failed.",
    id: "z5dStQCLpf",
    description: "Toast when a server-backed visual workflow test run fails",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the workflow",
    id: "6+mpSMVi2J",
    description: "Toast when saving a visual workflow fails",
  },
  statusConflict: {
    defaultMessage: "This workflow was changed somewhere else. Reload to get the latest version.",
    id: "9Z4RmfuZsn",
    description:
      "Toast when publishing or pausing a visual workflow fails because another save happened first",
  },
  statusReload: {
    defaultMessage: "Reload",
    id: "94Z/BEkYHW",
    description: "Toast action that reloads the visual workflow after a conflicting save",
  },
  statusInvalidGraph: {
    defaultMessage: "Fix the issues in the workflow before publishing.",
    id: "b8ye1senrU",
    description: "Toast when publishing a visual workflow fails because its graph has issues",
  },
  statusInvalidTrigger: {
    defaultMessage:
      "Use a schedule, GitHub, source upload, job changed, or webhook trigger before activating.",
    id: "ZQ3jq911qr",
    description:
      "Toast when activating a visual workflow fails because its trigger only runs manually",
  },
  emailProviderResend: {
    defaultMessage: "Resend",
    id: "thK9pQi9Ut",
    description: "Resend option on notify email node",
  },
  emailProviderSendgrid: {
    defaultMessage: "SendGrid",
    id: "ycIxrY94pB",
    description: "SendGrid option on notify email node",
  },
  selectRepository: {
    defaultMessage: "Select a repository",
    id: "U6xvadCYhH",
    description: "Placeholder when no GitHub repository is selected",
  },
  githubRepositoryId: {
    defaultMessage: "GitHub repository ID",
    id: "a1/Cklodwn",
    description: "Label for GitHub installation repository id on trigger node",
  },
  githubEventPush: {
    defaultMessage: "Push",
    id: "h+QA+7BAPb",
    description: "GitHub push event checkbox label",
  },
  githubEventPullRequest: {
    defaultMessage: "Pull request",
    id: "qxdCTJo5wL",
    description: "GitHub pull request event checkbox label",
  },
  scheduleHourly: {
    defaultMessage: "Hourly",
    id: "fB8k9m+qMa",
    description: "Hourly schedule cadence option",
  },
  scheduleDaily: {
    defaultMessage: "Daily",
    id: "yoc2jz/v8a",
    description: "Daily schedule cadence option",
  },
  scheduleWeekly: {
    defaultMessage: "Weekly",
    id: "xM1UVGq/9v",
    description: "Weekly schedule cadence option",
  },
  scheduleHour: {
    defaultMessage: "Hour (in the schedule's time zone)",
    id: "+j42r84I4Z",
    description: "Label for schedule hour field; the hour is read in the time zone picked below it",
  },
  scheduleDayOfWeek: {
    defaultMessage: "Day of week",
    id: "2HD/xUOuDn",
    description: "Label for weekly schedule day field",
  },
  scheduleTimezone: {
    defaultMessage: "Timezone",
    id: "TQPbZg8LsO",
    description: "Label for schedule timezone field",
  },
  scheduleSunday: {
    defaultMessage: "Sunday",
    id: "IDmuYPzcIE",
    description: "Sunday option for weekly schedule",
  },
  scheduleMonday: {
    defaultMessage: "Monday",
    id: "vy+5ISEhNS",
    description: "Monday option for weekly schedule",
  },
  scheduleTuesday: {
    defaultMessage: "Tuesday",
    id: "aewkbG6Jn7",
    description: "Tuesday option for weekly schedule",
  },
  scheduleWednesday: {
    defaultMessage: "Wednesday",
    id: "QVQzu9FFdo",
    description: "Wednesday option for weekly schedule",
  },
  scheduleThursday: {
    defaultMessage: "Thursday",
    id: "oF3U8SKzm3",
    description: "Thursday option for weekly schedule",
  },
  scheduleFriday: {
    defaultMessage: "Friday",
    id: "JLv9f0uEE2",
    description: "Friday option for weekly schedule",
  },
  scheduleSaturday: {
    defaultMessage: "Saturday",
    id: "yN3IaRAmIM",
    description: "Saturday option for weekly schedule",
  },
  anyProject: {
    defaultMessage: "Any project",
    id: "SgSG4ibcXn",
    description: "Option that matches source uploads from every project",
  },
  sourceUploadProjectId: {
    defaultMessage: "Project ID (optional)",
    id: "ImtoSoLxJY",
    description: "Optional project filter for source upload trigger",
  },
  contentSyncGitLabNotConnected: {
    defaultMessage:
      "The workspace has no GitLab connection yet. An admin connects one under Integrations; a member's own GitLab.com sign-in is not used for syncs.",
    id: "V1PaomMYKB",
    description:
      "Hint under the GitLab project picker of the Content sync step when the workspace has no GitLab connection",
  },
  contentSyncBitbucketNotConnected: {
    defaultMessage: "Connect Bitbucket in Integrations to choose a repository.",
    id: "/NAL9lHNAV",
    description:
      "Hint under the content sync repository picker when the workspace hasn't connected Bitbucket",
  },
  contentSyncBranchPlaceholder: {
    defaultMessage: "Default branch",
    id: "b/d4N94nLn",
    description: "Placeholder of the branch setting when the repository's default branch is used",
  },
  contentSyncPathTemplatePlaceholder: {
    defaultMessage: "for example {example}",
    id: "PsfScgqwTN",
    description: "Placeholder of the path template setting, showing an example value",
  },
  contentSyncPathTemplateHelp: {
    defaultMessage:
      "Where each language's files sit under the repository folder, with {placeholder} for the language code: fr names your one French language, fr-FR names only fr-FR. The source language's files are imported; * matches within a folder and ** across folders.",
    id: "8bfWDHVAiv",
    description: "Help text under the path template setting",
  },
  localizationPickProject: {
    defaultMessage: "Choose a project",
    id: "oxzB/oMCuE",
    description: "Placeholder of the project picker that fills a step's project setting",
  },
  localizationProjectName: {
    defaultMessage: "Project: {name}",
    id: "RosMC3V8af",
    description: "Help text under a project setting naming the project its ID belongs to",
  },
  fileConvertFilenamePlaceholder: {
    defaultMessage: "Derived automatically",
    id: "6RB0hyF0cE",
    description: "Placeholder for the optional output filename of a file conversion",
  },
  fileConvertLocalePlaceholder: {
    defaultMessage: "Preserve source locale",
    id: "CIcsaiziRl",
    description: "Placeholder for the optional locale of a file conversion",
  },
  localizationTargetLocalesHint: {
    defaultMessage:
      "Separate locales with commas. Leave empty for every target locale of the project.",
    id: "o6AEWOMRJB",
    description: "Help text under the target locales setting",
  },
  createTranslationJobSourceString: {
    defaultMessage: "Text",
    id: "/dc/w9u9zm",
    description: "Text source option on the create translation job step",
  },
  createTranslationJobSourceFile: {
    defaultMessage: "Stored file",
    id: "h5QP7DKHn0",
    description: "Stored file source option on the create translation job step",
  },
  createTranslationJobTargetLocalesHint: {
    defaultMessage: "Separate one or more target locales with commas.",
    id: "fCJqBOlPJw",
    description: "Target locale help on the create translation job step",
  },
  createTranslationJobContextOverridesHint: {
    defaultMessage: "Optional bounded JSON object with translation context overrides.",
    id: "kk28w+hjbt",
    description: "Context override help on the create translation job step",
  },
  createTaskStepTranslate: {
    defaultMessage: "Translate",
    id: "iE7kZbhfQJ",
    description: "Assign task step option: a person translates from scratch",
  },
  createTaskStepEdit: {
    defaultMessage: "Post-edit",
    id: "JlYoa6li0M",
    description: "Assign task step option: a person edits machine or AI output",
  },
  createTaskStepProofread: {
    defaultMessage: "Proofread",
    id: "wEo1jzylG4",
    description: "Assign task step option: a person proofreads edited translations",
  },
  createTaskMode: {
    defaultMessage: "Who does it",
    id: "UC10ffBLTG",
    description:
      "Select on the assign task step: one named person, the first of a group to claim it, or one of a group picked automatically",
  },
  createTaskModeDirect: {
    defaultMessage: "One person",
    id: "YPbGgb/Wdr",
    description: "Assign task option: the task goes to one named assignee",
  },
  createTaskModeClaim: {
    defaultMessage: "First to claim it",
    id: "UioqQJc/Qf",
    description:
      "Assign task option: the task goes to a group of people and teams, and the first of them to claim it does it",
  },
  createTaskModeAuto: {
    defaultMessage: "Assign automatically",
    id: "dzxThkmGoE",
    description:
      "Assign task option: the platform gives the task to one of a group of people and teams when it opens",
  },
  createTaskAssignToHint: {
    defaultMessage:
      "People and teams this task is for. A row can come from an earlier step, such as Pick assignee.",
    id: "2I9GBBWcL5",
    description: "Help text under Assign to on the assign task step",
  },
  createTaskRowKind: {
    defaultMessage: "Type",
    id: "/fcP4ts5sx",
    description: "Select on an Assign to row: a person or a team",
  },
  createTaskRowPerson: {
    defaultMessage: "Person",
    id: "ixyryORAao",
    description: "Assign to row type, and the label of its person picker",
  },
  createTaskRowTeam: {
    defaultMessage: "Team",
    id: "1E9pdq0w6M",
    description: "Assign to row type, and the label of its team picker",
  },
  createTaskRowFromStep: {
    defaultMessage: "From an earlier step",
    id: "UpOuesxi6u",
    description:
      "Assign to row option that takes the person or team from an earlier workflow step, and the label of its text field",
  },
  createTaskRemoveRow: {
    defaultMessage: "Remove row {index}",
    id: "aKSua5gbBy",
    description: "Accessible label of the button that removes an Assign to row",
  },
  createTaskAddRow: {
    defaultMessage: "Add person or team",
    id: "kpVNA9lYXT",
    description: "Button that adds a row to Assign to on the assign task step",
  },
  createTaskAutoStrategy: {
    defaultMessage: "How to pick",
    id: "zDbIamgTWH",
    description: "Select on the assign task step: how the platform picks the person it assigns",
  },
  createTaskDifferentReviewerLabel: {
    defaultMessage: "Different reviewer",
    id: "jT40Rx6pvw",
    description:
      "Label of the select on the assign task step that keeps owners of earlier tasks in the chain from getting this one",
  },
  createTaskDifferentReviewerNone: {
    defaultMessage: "Off",
    id: "+3sr+SSzHb",
    description: "Different reviewer option: anyone in the audience may get the task",
  },
  createTaskDifferentReviewerPrevious: {
    defaultMessage: "Not whoever has the task before",
    id: "lQpLWJg1ir",
    description:
      "Different reviewer option: the owner of the task this one comes after may not get it",
  },
  createTaskDifferentReviewerAllEarlier: {
    defaultMessage: "Nobody who worked on an earlier step",
    id: "SFxOeazVYY",
    description:
      "Different reviewer option: the owners of every earlier task in the chain may not get it",
  },
  createTaskClaimRoles: {
    defaultMessage: "Only these roles",
    id: "7d+FYZBrtO",
    description: "Role picker that narrows who can claim a task on the assign task step",
  },
  createTaskClaimAnyRole: {
    defaultMessage: "Any role",
    id: "7HvgfxwU6I",
    description: "Placeholder in the role picker on the assign task step when no role is chosen",
  },
  createTaskExcludeHint: {
    defaultMessage: "People never given this task, for example whoever edited it before review.",
    id: "mwEHtisz4J",
    description: "Help text for the leave-out field on the assign task step",
  },
  createTaskClaimWithin: {
    defaultMessage: "Tell me if unclaimed after (hours)",
    id: "hbt1rzAtdo",
    description:
      "Number of hours after which the workflow's creator is told nobody claimed the task",
  },
  createTaskClaimWithinHint: {
    defaultMessage: "You are also told when an unclaimed task is due within a day.",
    id: "dclejqU3aF",
    description: "Help text for the unclaimed reminder field on the assign task step",
  },
  createTaskRoleAdmin: {
    defaultMessage: "Admin",
    id: "JrO/WQ0S+1",
    description: "Workspace role name in the assign task role picker",
  },
  createTaskRoleLocalizationManager: {
    defaultMessage: "Localization manager",
    id: "cuYhlIMqZF",
    description: "Workspace role name in the assign task role picker",
  },
  createTaskRoleDeveloper: {
    defaultMessage: "Developer",
    id: "HKTZw91/aR",
    description: "Workspace role name in the assign task role picker",
  },
  createTaskRoleReviewer: {
    defaultMessage: "Reviewer",
    id: "5i74xWBPzd",
    description: "Workspace role name in the assign task role picker",
  },
  createTaskRoleTranslator: {
    defaultMessage: "Translator",
    id: "7HdMbJhYHy",
    description: "Workspace role name in the assign task role picker",
  },
  createTaskUnassigned: {
    defaultMessage: "Unassigned",
    id: "z6CwBj1X+C",
    description: "Assign task option that leaves the task without an assignee",
  },
  createTaskAfterJobHint: {
    defaultMessage:
      "The job ID from an earlier Assign task or AI translate step. This task waits and opens when that job is marked done or finishes. If that job is cancelled, this task keeps waiting. Leave empty to open the task straight away.",
    id: "Dq8M5J+gji",
    description: "Help text for the Comes after setting of the Assign task workflow step",
  },
  taskDueAtHint: {
    defaultMessage:
      "A date such as 2026-05-01T17:00Z, a period from when the step runs such as +3d or +12h, or a value from an earlier step. Leave empty for no due date.",
    id: "r//PBG5Cpu",
    description:
      "Help text for the due date setting of the Assign task and Crowdin task workflow steps",
  },
  listFilesPathPrefixHint: {
    defaultMessage: "For example locales/en/. Up to 100 files are listed.",
    id: "ijFxeRDSFN",
    description: "Help text under the path setting of the list source files step",
  },
  listReviewWorkPathPrefixHint: {
    defaultMessage:
      "For example locales/en/. Up to 100 files and languages are listed; the rest come at the next run.",
    id: "wlp63zuJYJ",
    description: "Help text under the path setting of the list work to review step",
  },
  updateJobKeepAssignee: {
    defaultMessage: "Keep current assignee",
    id: "jA5QKi/1uK",
    description: "Update job option that leaves the job's assignee as it is",
  },
  updateJobDueAtHint: {
    defaultMessage:
      "A date such as 2026-05-01T17:00Z, a period from when the step runs such as +3d or +12h, or a value from an earlier step. Leave empty to keep the current due date.",
    id: "9x6oc8jVLH",
    description: "Help text for the due date setting of the Update job workflow step",
  },
  updateJobHint: {
    defaultMessage: "Set a new assignee, a new title, or both.",
    id: "iJtjQD5vxd",
    description: "Help text on the update job step",
  },
  pickAssigneeLocaleHint: {
    defaultMessage: "One locale, or several for a job in many locales.",
    id: "LAxJwBLxhc",
    description: "Help text under the pick assignee locale input",
  },
  pickAssigneeSizeHint: {
    defaultMessage: "A number of strings or words, usually from an earlier step.",
    id: "evEe+qGm1q",
    description: "Help text under the pick assignee size input",
  },
  pickAssigneeDueAtHint: {
    defaultMessage: "When the work is due, usually from an earlier step.",
    id: "KS8MsRJBMT",
    description: "Help text under the pick assignee due date input",
  },
  pickAssigneeExclude: {
    defaultMessage: "Leave out",
    id: "10TyBR58OA",
    description: "Label of the pick assignee input listing people who are never picked",
  },
  pickAssigneeExcludeHint: {
    defaultMessage:
      "People this step never picks, usually an earlier step's assignee, so one person does not review their own work.",
    id: "C+CHLWK1AO",
    description: "Help text under the pick assignee input listing people who are never picked",
  },
  pickAssigneeRuleNamePlaceholder: {
    defaultMessage: "French reviewers",
    id: "1rKbsS6oj6",
    description: "Example name for a pick assignee rule",
  },
  pickAssigneeRuleMinSize: {
    defaultMessage: "Min size",
    id: "4r4mzKbKI8",
    description: "Pick assignee rule condition: the smallest work the rule covers",
  },
  pickAssigneeRuleMaxSize: {
    defaultMessage: "Max size",
    id: "ElumubpTh/",
    description: "Pick assignee rule condition: the largest work the rule covers",
  },
  pickAssigneeRuleDueWithin: {
    defaultMessage: "Due within (hours)",
    id: "k3fkqe32vX",
    description: "Pick assignee rule condition: how soon the work is due",
  },
  pickAssigneeRuleDueWithinHint: {
    defaultMessage:
      "Matches work due within this many hours, or overdue. Work without a due date does not match.",
    id: "1r8n45NXR9",
    description: "Help text under a pick assignee rule's due date condition",
  },
  pickAssigneeAddRule: {
    defaultMessage: "Add rule",
    id: "+MVU0imCkb",
    description: "Button that adds a rule to the pick assignee rule table",
  },
  pickAssigneeRemoveRule: {
    defaultMessage: "Remove rule {number}",
    id: "w5MQavc77w",
    description: "Button that removes a pick assignee rule",
  },
  pickAssigneeMoveRuleUp: {
    defaultMessage: "Move rule {number} up",
    id: "xDzNX/iyQu",
    description: "Button that checks a pick assignee rule earlier",
  },
  pickAssigneeMoveRuleDown: {
    defaultMessage: "Move rule {number} down",
    id: "6kuZ6kPWkr",
    description: "Button that checks a pick assignee rule later",
  },
  pickAssigneeSearchPeople: {
    defaultMessage: "Search members",
    id: "ElbbeOt+Ym",
    description: "Placeholder of the pick assignee people search",
  },
  pickAssigneeNoPeople: {
    defaultMessage: "No matching members.",
    id: "bQ/4aoAdlV",
    description: "Shown when the pick assignee people search finds nobody",
  },
  pickAssigneePeopleSourceHint: {
    defaultMessage:
      "Crowdin people are listed by user ID, and least busy counts their open Crowdin tasks. Switching clears the people in every rule.",
    id: "A9OqXwnNJP",
    description: "Help text under the Pick assignee people source setting",
  },
  pickAssigneeCrowdinIds: {
    defaultMessage: "Comma-separated Crowdin user IDs, such as 12, 14.",
    id: "hLM5fvNoUn",
    description: "Help text for a list of Crowdin user IDs in the Pick assignee step",
  },
  webhookUrl: {
    defaultMessage: "Webhook URL",
    id: "ERM4Ah2Swk",
    description: "Label of the URL that starts a workflow with a webhook trigger",
  },
  webhookUrlHint: {
    defaultMessage:
      "Send a POST request to this URL. Its JSON body is the trigger's body field. Anyone with the URL can start the workflow, so keep it secret.",
    id: "+EERKzwOLN",
    description: "Help text under a workflow's webhook URL",
  },
  webhookUrlUnsaved: {
    defaultMessage: "Save the workflow to get its webhook URL.",
    id: "QeTm6cGbAa",
    description: "Shown instead of the webhook URL before the workflow is saved",
  },
  webhookUrlLoadFailed: {
    defaultMessage: "Couldn't load the webhook URL.",
    id: "AsB7EApHDX",
    description: "Shown when the webhook URL fails to load",
  },
  webhookCopy: {
    defaultMessage: "Copy webhook URL",
    id: "egYJEaDvf/",
    description: "Button that copies a workflow's webhook URL",
  },
  webhookRotate: {
    defaultMessage: "Reset URL",
    id: "JJe6JcgNwt",
    description: "Button that replaces a workflow's webhook URL with a new one",
  },
  webhookRotateHint: {
    defaultMessage: "The old URL keeps working until you publish the workflow again.",
    id: "mCaWPrAH2w",
    description: "Help text under the button that resets a workflow's webhook URL",
  },
  webhookIdempotencyHint: {
    defaultMessage:
      "Send an Idempotency-Key header to make sure a retried request starts only one run.",
    id: "34vtfR8v8B",
    description: "Help text about avoiding duplicate runs from a webhook",
  },
  checkProgressHint: {
    defaultMessage:
      "To wait for people to finish, put this step in a Wait step's condition, for example isApproved.",
    id: "3kHwpx5fUv",
    description: "Help text on the check progress step",
  },
  crowdinConnectionHint: {
    defaultMessage: "Runs with your Crowdin connection once you save the workflow.",
    id: "CuAE1UAURF",
    description: "Help text on Crowdin steps explaining whose Crowdin account they use",
  },
  crowdinLanguageIdsHint: {
    defaultMessage:
      "Separate IDs with commas, for example fr, de. Leave empty for every target language of the project.",
    id: "bLUZ8jecPz",
    description: "Help text under the Crowdin language IDs setting",
  },
  crowdinMethodTm: {
    defaultMessage: "Translation memory",
    id: "Iz/vRg7yYf",
    description: "Crowdin pre-translate method option",
  },
  crowdinMethodMt: {
    defaultMessage: "Machine translation",
    id: "KGh/pkMCst",
    description: "Crowdin pre-translate method option",
  },
  crowdinMethodAi: {
    defaultMessage: "AI prompt",
    id: "d6RsWnHN5O",
    description: "Crowdin pre-translate method option",
  },
  crowdinProgressHint: {
    defaultMessage:
      "To wait for Crowdin, put this step in a Wait step's condition, for example tasksDone or isApproved.",
    id: "2CRZfybkI6",
    description: "Help text on the Crowdin progress step",
  },
  tmsProviderPlaceholder: {
    defaultMessage: "Select a TMS",
    id: "HPkgS8UBu0",
    description: "Placeholder when no translation management system is picked on a TMS step",
  },
  tmsProviderHint: {
    defaultMessage: "Runs with your connection to this TMS once you save the workflow.",
    id: "dwxBiBzyzk",
    description: "Help text on TMS steps explaining whose account they use",
  },
  tmsProviderSmartling: {
    defaultMessage: "Smartling",
    id: "9PZ9rbH4uy",
    description: "Smartling option in the TMS picker",
  },
  tmsProviderPhrase: {
    defaultMessage: "Phrase",
    id: "wGJtB3lUrS",
    description: "Phrase option in the TMS picker",
  },
  tmsProviderLokalise: {
    defaultMessage: "Lokalise",
    id: "exQvUaaACO",
    description: "Lokalise option in the TMS picker",
  },
  tmsProjectIdHint: {
    defaultMessage: "Copy it from the address or the settings of the project in your TMS.",
    id: "6Mo3J1l5Fz",
    description: "Help text for the TMS project ID setting",
  },
  tmsLanguageIdsHint: {
    defaultMessage:
      "Separate codes with commas, for example fr, de. Leave empty for every target language of the TMS project.",
    id: "FegsSt764r",
    description: "Help text for the languages of the TMS job step",
  },
  tmsJobLanguageIdsHint: {
    defaultMessage:
      "Separate codes with commas, for example fr, de. Leave empty for every language of the jobs.",
    id: "erntgs3m1v",
    description: "Help text for the languages of the step that brings translations back",
  },
  tmsJobTitlePhraseHint: {
    defaultMessage:
      "Phrase names a job after its file and shows neither a title nor a description.",
    id: "yq4TGeGnjL",
    description: "Help text for the job title of the TMS job step when Phrase is picked",
  },
  tmsProgressHint: {
    defaultMessage:
      "Leave empty to look over every open job of the project. To wait for jobs, put jobsEnded in a Wait step's condition.",
    id: "HzMDxF0KHM",
    description: "Help text for the job IDs of the TMS progress step",
  },
  tmsImportModeReview: {
    defaultMessage: "Send changes to review",
    id: "sJ8iRRhEBL",
    description: "Option: translations brought back from a TMS go to review",
  },
  tmsImportModeApprove: {
    defaultMessage: "Approve changes",
    id: "RvcjP37TrK",
    description: "Option: translations brought back from a TMS are approved",
  },
  tmsImportModeHint: {
    defaultMessage: "Translations that are already approved are never replaced.",
    id: "SZ8smVkspP",
    description: "Help text for what happens to translations that were brought back from a TMS",
  },
  selectProject: {
    defaultMessage: "Select a project",
    id: "vFjxVFIzmT",
    description: "Placeholder when no project is selected for content sync",
  },
  selectProvider: {
    defaultMessage: "Select a source",
    id: "NkvC0geGcc",
    description: "Placeholder when no content sync provider is selected",
  },
  selectResource: {
    defaultMessage: "Select a resource",
    id: "rXuCG4x28U",
    description: "Placeholder when no repository or CMS space is selected",
  },
  providerGithub: {
    defaultMessage: "GitHub",
    id: "IC/L6/ETfl",
    description: "GitHub provider label on the content sync action",
  },
  providerGitlab: {
    defaultMessage: "GitLab",
    id: "V0L6vHYKYa",
    description: "GitLab provider label on the content sync action",
  },
  providerBitbucket: {
    defaultMessage: "Bitbucket",
    id: "VOHjKf9pLF",
    description: "Bitbucket provider label on the content sync action",
  },
  providerContentful: {
    defaultMessage: "Contentful",
    id: "bWR03+Qpir",
    description: "Contentful provider label on the content sync action",
  },
  providerIntercom: {
    defaultMessage: "Intercom",
    id: "X0ufvWkg5R",
    description: "Intercom provider label on the content sync action",
  },
  testRunModeLabel: {
    defaultMessage: "In a test run",
    id: "u0c5HG4JX/",
    description:
      "Label of the choice on a workflow step's Test tab between its test data and running it for real",
  },
  testRunModeMocked: {
    defaultMessage: "Use test data",
    id: "CkFkjy7fQ+",
    description: "Choice on a workflow step's Test tab: a test run uses the step's test data",
  },
  testRunModeReal: {
    defaultMessage: "Run for real",
    id: "xsPz0jjx3+",
    description:
      "Choice on a workflow step's Test tab: a test run calls out for real for this step",
  },
  testRunModeRealDescription: {
    defaultMessage:
      "Test runs call out for real for this step: requests are sent, content is generated and messages are delivered. Its test data is kept for when it uses test data again.",
    id: "iUhV4+Yq09",
    description: "On a workflow step's Test tab, when a test run runs the step for real",
  },
  testOutcomeLabel: {
    defaultMessage: "Outcome",
    id: "ElvzqUrelV",
    description:
      "Label of the choice on a workflow step's Test tab of whether the step succeeds or fails in a test run",
  },
  testOutcomeSucceeds: {
    defaultMessage: "Succeeds",
    id: "JuzH9vR7ay",
    description: "Outcome on a workflow step's Test tab: the step returns its test data",
  },
  testOutcomeFails: {
    defaultMessage: "Fails",
    id: "qo0d24Hw+8",
    description:
      "Outcome on a workflow step's Test tab: the step fails with an error in a test run",
  },
  testFailureCode: {
    defaultMessage: "Error code",
    id: "Q7NvaWMPza",
    description: "Box on a workflow step's Test tab for the code of the error the step fails with",
  },
  testFailureMessage: {
    defaultMessage: "Error message",
    id: "MK78Fh8i76",
    description:
      "Box on a workflow step's Test tab for the message of the error the step fails with",
  },
  testFailureStops: {
    defaultMessage: "On error is set to Stop, so the test run stops at this step.",
    id: "M9MtJAsUOq",
    description:
      "On a workflow step's Test tab, what a failure does when the step's On error setting is Stop",
  },
  testFailureContinues: {
    defaultMessage: "On error is set to Continue, so the test run goes on past this step.",
    id: "HtVUcSTMS/",
    description:
      "On a workflow step's Test tab, what a failure does when the step's On error setting is Continue",
  },
  testFailureBranches: {
    defaultMessage: "On error is set to Branch, so the test run takes this step's error path.",
    id: "OiJHVksWWK",
    description:
      "On a workflow step's Test tab, what a failure does when the step's On error setting is Branch",
  },
  testSettingsRealCount: {
    defaultMessage:
      "{count, plural, =0 {Every step uses its test data.} one {# step runs for real.} other {# steps run for real.}}",
    id: "FhxuAfxzUP",
    description:
      "In the test settings popover, how many steps a test run runs for real instead of using test data",
  },
  testSettingsUseTestDataEverywhere: {
    defaultMessage: "Use test data everywhere",
    id: "we+P5cHH+C",
    description:
      "Button in the test settings popover that sets every step to use its test data in test runs",
  },
  testSettingsRunEverythingForReal: {
    defaultMessage: "Run every step for real",
    id: "0dFZxKMyvL",
    description:
      "Button in the test settings popover that sets every step that calls out to run for real in test runs",
  },
  testSettingsAllRealNote: {
    defaultMessage:
      "When every step runs for real, a test run is a live run: Wait steps really wait. It never publishes.",
    id: "m3elLgug6H",
    description: "In the test settings popover, what a test run does when every step runs for real",
  },
  executionRealStepCount: {
    defaultMessage: "{count, plural, one {# step ran for real} other {# steps ran for real}}",
    id: "HVa66T0BGY",
    description: "In a workflow's run history, how many steps of a test run called out for real",
  },
  executionRanForReal: {
    defaultMessage: "Ran for real",
    id: "r/zdhHnzwh",
    description: "Mark beside a step in a test run's step list: the step called out for real",
  },
  runQaScopeHint: {
    defaultMessage:
      "Leave the file, languages and job empty to check the whole project. Narrow it to check only the work this run produced.",
    id: "DHnnbTgHql",
    description: "Hint above the Run QA step's optional scope settings",
  },
  runQaModeProject: {
    defaultMessage: "Stored project content",
    id: "TZiuVmX3Li",
    description: "Run QA input mode using stored project content",
  },
  runQaModeInline: {
    defaultMessage: "Source and translation",
    id: "P85yq+Sbxp",
    description: "Run QA input mode using an inline translation pair",
  },
  runQaSelectedChecksHint: {
    defaultMessage: "Leave every check clear to use all deterministic checks.",
    id: "Q6EZugWCl5",
    description: "Hint for the selected Translation QA checks",
  },
  runQaJobHint: {
    defaultMessage:
      "Checks this job's file and languages, such as the task that was just marked done. A file or languages set above take precedence.",
    id: "M7UxdPJ+uA",
    description: "Hint under the Run QA step's job setting",
  },
  taskDueInHoursHint: {
    defaultMessage: "Used when the due date above is empty, for example 48 for two days.",
    id: "6cEvqd8zKN",
    description: "Hint under the Due in (hours) setting",
  },
  translationModelOption: {
    defaultMessage: "{model} · {provider}",
    id: "Rj7lgPiXRv",
    description:
      "A model in the AI translate model picker. {model} is the model's name, such as Claude Sonnet 5; {provider} is its company, such as Anthropic",
  },
  translationModelEngine: {
    defaultMessage: "{engine} · Machine translation",
    id: "FNUVEfAYcf",
    description:
      "A machine translation engine in the AI translate model picker. {engine} is its product name, such as Lara",
  },
  translationModelWorkspaceDefault: {
    defaultMessage: "Workspace default ({model})",
    id: "t777vagH+l",
    description:
      "The first option of the AI translate model picker: use the workspace's default model, named in brackets",
  },
  translationModelHyperlocalise: {
    defaultMessage: "Hyperlocalise model",
    id: "591N1TWgL4",
    description: "Name of the model Hyperlocalise provides when the workspace has no model key",
  },
  translationModelHint: {
    defaultMessage: "Models come from the keys saved on the AI engine page.",
    id: "XC2yemH3ML",
    description: "Hint under the AI translate model picker when the workspace has model keys",
  },
  translationModelNoKeysHint: {
    defaultMessage: "Add your own model key on the AI engine page to pick another model.",
    id: "/zkSeTpsHc",
    description: "Hint under the AI translate model picker when the workspace has no model key",
  },
  translationModelKeyMissing: {
    defaultMessage:
      "The {provider} key was removed, so runs of this step will fail. Add the key back on the AI engine page, or pick another model.",
    id: "Jw3Gi+/gC4",
    description:
      "Warning under the AI translate model picker when the chosen model's provider no longer has a key. {provider} is a company such as Anthropic",
  },
  pickAssigneeFirstMatchHint: {
    defaultMessage:
      "Rules are checked from the top, and the first one that matches picks the people.",
    id: "Of0aXWl4vO",
    description: "Hint under the heading of the Pick assignee rule list",
  },
  pickAssigneePeopleWorkspaceShort: {
    defaultMessage: "Workspace",
    id: "o0hY5snMxf",
    description: "Switch option: Pick assignee chooses among workspace members",
  },
  pickAssigneePeopleCrowdinShort: {
    defaultMessage: "Crowdin",
    id: "0r+UlpiVyK",
    description: "Switch option: Pick assignee chooses among members of a Crowdin project",
  },
  pickAssigneeWhen: {
    defaultMessage: "When",
    id: "dvxgE7t/6r",
    description:
      "Start of a Pick assignee rule read as a sentence, before its conditions, such as: When French · Post-edit",
  },
  pickAssigneeGiveTo: {
    defaultMessage: "Give to",
    id: "pOc5aVf8Xb",
    description:
      "Part of a Pick assignee rule before the people it gives work to, and the label of that people picker",
  },
  pickAssigneeAnyWork: {
    defaultMessage: "Any work",
    id: "aJr8fROpL8",
    description: "A Pick assignee rule with no conditions, which matches all work",
  },
  pickAssigneeNobodyYet: {
    defaultMessage: "Add someone",
    id: "0QFOm4tJ8l",
    description: "Shown in a Pick assignee rule that lists nobody to give work to",
  },
  pickAssigneeEditRule: {
    defaultMessage: "Edit rule {number}",
    id: "dClinyXUcl",
    description: "Accessible name of the button that opens a Pick assignee rule for editing",
  },
  pickAssigneeDoneEditing: {
    defaultMessage: "Done",
    id: "+eA+5Vksp8",
    description: "Button that closes a Pick assignee rule after editing",
  },
  pickAssigneeAddCondition: {
    defaultMessage: "Add condition:",
    id: "Lk+TSYSzSV",
    description: "Label before buttons that add a condition to a Pick assignee rule",
  },
  pickAssigneeConditionLanguage: {
    defaultMessage: "Language",
    id: "nubkRotlhz",
    description: "Pick assignee rule condition: the languages the rule covers",
  },
  pickAssigneeConditionJobType: {
    defaultMessage: "Job type",
    id: "zT/bmgIKqw",
    description: "Pick assignee rule condition: the kinds of work the rule covers",
  },
  pickAssigneeConditionSize: {
    defaultMessage: "Size",
    id: "+Sqei0AfX1",
    description: "Pick assignee rule condition: how big the work is",
  },
  pickAssigneeConditionDueSoon: {
    defaultMessage: "Due soon",
    id: "aYWPIguuDf",
    description: "Pick assignee rule condition: the work is due within some hours",
  },
  pickAssigneeRemoveCondition: {
    defaultMessage: "Remove {condition}",
    id: "TFsFW5hVkk",
    description:
      "Accessible name of the button removing a condition from a Pick assignee rule. {condition} is such as Language",
  },
  pickAssigneeSizeBetween: {
    defaultMessage: "{min} to {max} strings",
    id: "o92FBRmzZ4",
    description: "A Pick assignee rule's size condition with a smallest and a largest size",
  },
  pickAssigneeSizeAtLeast: {
    defaultMessage: "At least {min} strings",
    id: "OgKjCjaCZy",
    description: "A Pick assignee rule's size condition with only a smallest size",
  },
  pickAssigneeSizeAtMost: {
    defaultMessage: "Up to {max} strings",
    id: "84KZCrfskL",
    description: "A Pick assignee rule's size condition with only a largest size",
  },
  pickAssigneeDueWithinSummary: {
    defaultMessage: "{hours, plural, one {Due within # hour} other {Due within # hours}}",
    id: "nn7p7k3j7J",
    description: "A Pick assignee rule's due date condition in a few words",
  },
  pickAssigneeRulePeopleRequired: {
    defaultMessage: "Choose at least one person, or this rule never gives anyone the work.",
    id: "8EkdWZQMfv",
    description: "Hint under the people of a Pick assignee rule that lists nobody",
  },
  pickAssigneeRuleNameOptional: {
    defaultMessage: "Name (optional)",
    id: "LKyA0dG5KX",
    description: "Pick assignee rule field: a label for the rule, shown in run results",
  },
  pickAssigneeEveryoneElseHint: {
    defaultMessage: "Work no rule matches goes to these people.",
    id: "rL3GEDge3g",
    description: "Hint under the Everyone else people of the Pick assignee step",
  },
  pickAssigneeEveryoneElseEmptyHint: {
    defaultMessage:
      "Nobody here: work no rule matches stops the workflow at this step, and its error branch can take over.",
    id: "ELa0f1e6vV",
    description:
      "Hint under the Everyone else people of the Pick assignee step when it lists nobody",
  },
  pickAssigneeStrategyLeastBusyShort: {
    defaultMessage: "Least busy",
    id: "k2+UIyKvLw",
    description: "Pick assignee strategy: the person with the fewest open tasks",
  },
  pickAssigneeStrategyRoundRobinShort: {
    defaultMessage: "Take turns",
    id: "lYLmLt89sa",
    description: "Pick assignee strategy: each person in turn across runs",
  },
  pickAssigneeStrategyFirstShort: {
    defaultMessage: "Always first",
    id: "YNvlBu7SPQ",
    description: "Pick assignee strategy: always the first person of the rule",
  },
  pickAssigneeStrategyLeastBusyDescription: {
    defaultMessage: "Gives the task to whoever has the fewest open tasks.",
    id: "y2Gj4gWcEj",
    description: "Explains the Least busy strategy of the Pick assignee step",
  },
  pickAssigneeStrategyRoundRobinDescription: {
    defaultMessage: "Gives each task to the next person in the list, starting over after the last.",
    id: "ct6ilY5lQX",
    description: "Explains the Take turns strategy of the Pick assignee step",
  },
  pickAssigneeStrategyFirstDescription: {
    defaultMessage: "Always gives the task to the first person in the list.",
    id: "3aczxJY1Lc",
    description: "Explains the Always first strategy of the Pick assignee step",
  },
  pickAssigneeWorkDetails: {
    defaultMessage: "Work details",
    id: "9s4616Cllw",
    description:
      "Collapsible section of the Pick assignee step holding the language, job type, size and due date of the work being routed",
  },
  pickAssigneeWorkDetailsEmpty: {
    defaultMessage: "Not set yet",
    id: "ao1z6PozEJ",
    description: "Summary of the Pick assignee work details when none is set",
  },
  pickAssigneeWorkDetailsHint: {
    defaultMessage: "What the rules are checked against. Earlier steps usually fill these in.",
    id: "LhwzVEAhB/",
    description: "Hint at the top of the Pick assignee work details",
  },
  pickAssigneeWorkLanguageFrom: {
    defaultMessage: "Language from {step}",
    id: "DMOa+ySF7J",
    description:
      "Pick assignee work details summary: the language comes from an earlier step, named",
  },
  pickAssigneeWorkLanguage: {
    defaultMessage: "Language {value}",
    id: "M8dPjtBLmw",
    description: "Pick assignee work details summary: the language is set to a value",
  },
  pickAssigneeWorkJobTypeFrom: {
    defaultMessage: "Job type from {step}",
    id: "52S1occZjF",
    description:
      "Pick assignee work details summary: the job type comes from an earlier step, named",
  },
  pickAssigneeWorkJobType: {
    defaultMessage: "Job type {value}",
    id: "E8NdblNZqr",
    description: "Pick assignee work details summary: the job type is set, such as Post-edit",
  },
  pickAssigneeJobTypeNotSet: {
    defaultMessage: "Not set",
    id: "uuXUK3CnfB",
    description:
      "Option of the Pick assignee job type picker: no job type, so only rules without a job type condition match",
  },
  pickAssigneeJobTypeSelectHint: {
    defaultMessage: "Rules with a job type condition only match work of that type.",
    id: "jzeVm2VSD7",
    description: "Hint under the Pick assignee job type picker",
  },
  pickAssigneeLocaleInvalid: {
    defaultMessage: "{value} isn't a language code. Use one such as fr or de-DE.",
    id: "L3Y+RACw3s",
    description:
      "Error under the Pick assignee rule languages when a typed entry is not a language code",
  },
  pickAssigneeLocalesRegionHint: {
    defaultMessage:
      "Press Enter after each code. A language such as fr also matches fr-FR and fr-CA.",
    id: "vNgoNM2Hav",
    description: "Hint under the Pick assignee rule languages",
  },
  pickAssigneeAddLocale: {
    defaultMessage: "Add a language",
    id: "Z+lU+IDNMA",
    description:
      "Accessible name of the box where a language code is typed into a Pick assignee rule",
  },
  pickAssigneeRemoveLocale: {
    defaultMessage: "Remove {locale}",
    id: "zjC42pHmLh",
    description: "Accessible name of the button removing a language from a Pick assignee rule",
  },
  pickAssigneeWorkFromEarlier: {
    defaultMessage: "Filled in by an earlier step",
    id: "b7qe1P2XlR",
    description:
      "Pick assignee work details summary when a setting is filled in by an earlier step",
  },
  translationModelWorkspaceDefaultUnknown: {
    defaultMessage: "Workspace default",
    id: "LfFRM9ATj1",
    description:
      "The first option of the AI translate model picker when the person cannot see which model the workspace uses",
  },
  commitOrChangePlaceholder: {
    defaultMessage: "Commit SHA or prepared change ID",
    id: "Cvv3s1tAjU",
    description: "Placeholder of the field for a commit or a prepared change",
  },
  contractNoFields: {
    defaultMessage: "None",
    id: "uddyG7sUNw",
    description: "Shown when a workflow has no input or output fields",
  },
  runModeLive: {
    defaultMessage: "live",
    id: "2El07LhKHm",
    description: "Run mode of a workflow run that did real work, not a test",
  },
  contractFieldOptional: {
    defaultMessage: "{type} · optional",
    id: "p2k1al6Y/F",
    description: "Type of a workflow field that can be left empty",
  },
  contractFieldRequired: {
    defaultMessage: "{type} · required",
    id: "vQPeCl00ud",
    description: "Type of a workflow field that must be filled in",
  },
  publishFailed: {
    defaultMessage: "Couldn't publish the workflow",
    id: "jjhpc3qm/4",
    description:
      "Title of the notice under the workflow editor header when turning a workflow on, or saving one that is on, fails to publish it",
  },
  pauseFailed: {
    defaultMessage: "Couldn't pause the workflow",
    id: "4i4TD/XO/+",
    description:
      "Title of the notice under the workflow editor header when turning a workflow off fails",
  },
});
