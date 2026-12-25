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

export const testingStepsMessages = defineMessages({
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
});
