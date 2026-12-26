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

export const checkingWorkflowsMessages = defineMessages({
  invalidTryCatchRegion: {
    defaultMessage: "Connect a valid, bounded Try region.",
    id: "HafJerv4wF",
    description: "Validation issue for an invalid Try / Catch region",
  },
  overlappingTryCatchRegion: {
    defaultMessage: "Try / Catch regions cannot overlap ambiguously.",
    id: "aB/GAdDVH3",
    description: "Validation issue for overlapping Try / Catch regions",
  },
  nestedRetry: {
    defaultMessage: "Nested retry regions are not supported.",
    id: "E+E8CAWOEz",
    description: "Validation issue for nested retry",
  },
  invalidRetry: {
    defaultMessage:
      "Wire the steps to retry from Attempt, and carry on from Succeeded or Exhausted.",
    id: "FA90V8BUuU",
    description: "Validation issue for invalid retry graph",
  },
  retryForEachNesting: {
    defaultMessage: "Retry and For each cannot wrap each other.",
    id: "7pn2UnpCsA",
    description: "Validation issue for retry/for each nesting",
  },
  triggerProjectRequired: {
    defaultMessage:
      "Choose the project: Use translation as source would otherwise send finished tasks from every project. To mean that, tick Send tasks from any project on each Use translation as source step.",
    id: "OuhJgSgMVm",
    description:
      "Validation issue on a Job changed trigger with no project in a workflow that has a Use translation as source step",
  },
  translationAsSourceSameProject: {
    defaultMessage: "Choose another project: this is the Job changed trigger's project.",
    id: "LWzKak1wim",
    description:
      "Validation issue when Use translation as source would send files back to the trigger's project",
  },
  nonIdempotentRetry: {
    defaultMessage: "Acknowledge duplicate risk or add idempotency for actions in the retry body.",
    id: "/8/pZ5ze7R",
    description: "Validation issue for non-idempotent retry body",
  },
  invalidRetryPolicy: {
    defaultMessage: "Retry policy values are out of range.",
    id: "bHCCUqEOmY",
    description: "Validation issue for retry policy config",
  },
  testRunNeedsAttention: {
    defaultMessage: "The test run needs your attention",
    id: "zXwjGkjrpL",
    description: "Above the test button, when a test run stopped and a person has to look at it",
  },
  testRunCancelled: {
    defaultMessage: "The test run was cancelled",
    id: "QDvpPMencU",
    description: "Above the test button, when a test run was cancelled",
  },
  testRunShow: {
    defaultMessage: "See run",
    id: "dgt4unu+4f",
    description: "Button beside the result of a test run that opens the run",
  },
  missingTrigger: {
    defaultMessage: "Add a trigger to start the workflow.",
    id: "R4/gdgFOXs",
    description: "Validation message when the canvas has no trigger node",
  },
  multipleTriggers: {
    defaultMessage: "Use a single trigger in each workflow.",
    id: "QYO84wfpXR",
    description: "Validation message when more than one trigger is on the canvas",
  },
  orphanNode: {
    defaultMessage: "Connect every step to the workflow.",
    id: "Mepjj5xstx",
    description: "Validation message when a node has no incoming edge",
  },
  invalidEdge: {
    defaultMessage: "Remove edges that point to missing steps.",
    id: "UvtZVrIkJR",
    description: "Validation message when an edge references a missing node",
  },
  invalidTriggerConfig: {
    defaultMessage: "Fix the trigger configuration before activating this workflow.",
    id: "7j13INCpbH",
    description: "Validation message when trigger config is invalid for activation",
  },
  nestedForEach: {
    defaultMessage: "Nested For Each loops are not supported yet.",
    id: "pyS8Vyq98T",
    description: "Validation message when a for-each loop contains another for-each loop",
  },
  invalidNodeConfig: {
    defaultMessage: "Fix the step configuration before saving this workflow.",
    id: "2963Vncu1b",
    description: "Validation message when a non-trigger node config is invalid",
  },
  issueFieldRequired: {
    defaultMessage: "{field} is required.",
    id: "1J0yKtBoRi",
    description:
      "Validation message when a setting or input of a step is empty. {field} is the setting's label as its settings panel shows it, such as Slack channel",
  },
  issuePickAssigneeNobody: {
    defaultMessage: "Choose who gets the work: add people to a rule, or to Everyone else.",
    id: "HLdveHtNAe",
    description:
      "Validation message on a Pick assignee step when no rule and no fallback lists anyone to give the work to",
  },
  issueFieldInvalid: {
    defaultMessage: "{field} is not valid.",
    id: "W92uIyyvgq",
    description:
      "Validation message when a setting or input of a step has a value that cannot be used. {field} is the setting's label as its settings panel shows it, such as Timezone",
  },
  issueFieldUnreadableReference: {
    defaultMessage:
      "{field} reads a value that a run cannot find. Choose it from the fields of earlier steps instead.",
    id: "TR+YEQamo/",
    description:
      "Validation message when a setting of a workflow step holds a reference in double curly brackets that does not point at the trigger or an earlier step. {field} is the setting's label as its settings panel shows it, such as Project",
  },
  issuePosition: {
    defaultMessage: "Issue {current} of {total}",
    id: "2fPK5TW6va",
    description:
      "Which of the workflow's validation issues is shown, above the issue. {current} and {total} are numbers",
  },
  previousIssue: {
    defaultMessage: "Previous issue",
    id: "GSFsE42qE6",
    description: "Button that shows the previous validation issue of a visual workflow",
  },
  nextIssue: {
    defaultMessage: "Next issue",
    id: "We3SJU9IT4",
    description: "Button that shows the next validation issue of a visual workflow",
  },
  showStepOnCanvas: {
    defaultMessage: "Show on canvas",
    id: "1oDvFz2774",
    description:
      "Button beside a validation issue that selects its step and moves the canvas to it",
  },
  issueLiteralCredential: {
    defaultMessage:
      "Use a saved credential for secret values instead of typing them into the step.",
    id: "mCqI44HE9m",
    description:
      "Validation message when an HTTP step holds a token or secret header as plain text",
  },
  confirmRealTestTitle: {
    defaultMessage: "Run {count, plural, one {# step} other {# steps}} for real?",
    id: "VElAUDjdAE",
    description: "Title of the dialog before a test run in which some steps call out for real",
  },
  confirmRealTestDescription: {
    defaultMessage:
      "These steps call out for real in this test run. What they do happens and cannot be undone.",
    id: "HmXZYnVvj0",
    description: "In the dialog before a test run with steps that run for real",
  },
  confirmRealTestFedBy: {
    defaultMessage: "Uses test data from {steps}",
    id: "XZ5ZBfMizx",
    description:
      "In the dialog before a test run, under a step that runs for real: the mocked steps whose test data it reads",
  },
  confirmRealTestRun: {
    defaultMessage: "Run test",
    id: "GcIOfZ18Z9",
    description: "Button that starts a test run in which some steps call out for real",
  },
  confirmRealTestCancel: {
    defaultMessage: "Cancel",
    id: "4fBLqa8Qde",
    description:
      "Button that closes the dialog before a test run with steps that run for real, without running",
  },
  setupChecklistTitle: {
    defaultMessage: "Finish setting up",
    id: "bUpxVj2Eqt",
    description:
      "Heading of the checklist of steps that still need settings before the workflow can be published",
  },
  setupChecklistHint: {
    defaultMessage:
      "{count, plural, one {One step needs a setting before you can publish.} other {# steps need settings before you can publish.}} Select one to set it.",
    id: "7DSpENM0fR",
    description: "Text under the Finish setting up heading of the workflow editor",
  },
});
