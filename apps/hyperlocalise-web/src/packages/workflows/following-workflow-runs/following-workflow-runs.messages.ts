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

export const followingWorkflowRunsMessages = defineMessages({
  executionChildRuns: {
    defaultMessage: "Child workflow executions",
    id: "TIDKg7QM0N",
    description: "Heading for child workflow runs launched by the selected parent run",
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
  runModeLive: {
    defaultMessage: "live",
    id: "2El07LhKHm",
    description: "Run mode of a workflow run that did real work, not a test",
  },
});
