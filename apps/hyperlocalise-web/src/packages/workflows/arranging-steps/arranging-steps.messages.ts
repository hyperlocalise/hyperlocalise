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

export const arrangingStepsMessages = defineMessages({
  addFirstStep: {
    defaultMessage: "Add first step",
    id: "Rrb6+4lhHy",
    description: "Empty canvas button that opens the node picker",
  },
  loadSample: {
    defaultMessage: "Load sample",
    id: "q+y5ruUFmA",
    description: "Empty canvas button that loads the Lead ping demo graph",
  },
  yesHandle: {
    defaultMessage: "yes",
    id: "ROUovJ6ey1",
    description: "Label on the Yes output handle of a Decide node",
  },
  noHandle: {
    defaultMessage: "no",
    id: "yi8hqViSiQ",
    description: "Label on the No output handle of a Decide node",
  },
  uncertainHandle: {
    defaultMessage: "uncertain",
    id: "LqZQR90AqD",
    description:
      "Label on the Uncertain output handle of a Decide node, taken when the answer is below the confidence threshold",
  },
  addNode: {
    defaultMessage: "Add node",
    id: "H541+RZh2a",
    description: "Accessible label for the plus control that opens the node picker",
  },
  addNodeFromHandle: {
    defaultMessage: "Add node from {handle}",
    id: "8UCB2eKoiL",
    description: "Accessible label for a per-output quick-add control on a node handle",
  },
  insertOnWire: {
    defaultMessage: "Insert a step on this wire",
    id: "opXOXg+I3A",
    description: "Accessible label for the plus control in the middle of a workflow wire",
  },
  deleteStep: {
    defaultMessage: "Delete step",
    id: "d/T+F7hGuw",
    description: "Button that removes the selected node from the visual workflow canvas",
  },
  errorHandle: {
    defaultMessage: "error",
    id: "nYOxYYV5jF",
    description: "Label on error output handle",
  },
  jsonSuccessHandle: {
    defaultMessage: "success",
    id: "pHz3Uy2BNF",
    description: "Label on the success output handle of a JSON parse, stringify, or validate node",
  },
  invalidHandle: {
    defaultMessage: "invalid",
    id: "z3fkYQNXlF",
    description: "Label on the invalid output handle of a JSON parse or schema validate node",
  },
  eachHandle: {
    defaultMessage: "Each item",
    id: "7eZfUxSh+m",
    description: "Workflow loop body connection",
  },
  doneHandle: {
    defaultMessage: "Done",
    id: "zZIbqHg71N",
    description: "Workflow loop completion connection",
  },
  completedHandle: {
    defaultMessage: "Completed",
    id: "w2tot+OYiM",
    description: "Wait completion output",
  },
  approvedHandle: {
    defaultMessage: "Approved",
    id: "wxMPaxWGqe",
    description: "Human Approval approved execution branch",
  },
  rejectedHandle: {
    defaultMessage: "Rejected",
    id: "AaJTPoHaG4",
    description: "Human Approval rejected execution branch",
  },
  changesRequestedHandle: {
    defaultMessage: "Changes requested",
    id: "hfibk5yUP6",
    description: "Human Approval changes requested execution branch",
  },
  timedOutHandle: {
    defaultMessage: "Timed out",
    id: "1XJEkWqFT6",
    description: "Wait timeout output",
  },
  attemptHandle: {
    defaultMessage: "Attempt",
    id: "akMqVdhYbU",
    description: "Retry body connection",
  },
  succeededHandle: {
    defaultMessage: "Succeeded",
    id: "r9cem/tyVw",
    description: "Retry success exit",
  },
  exhaustedHandle: {
    defaultMessage: "Exhausted",
    id: "gJ4nnkkpNU",
    description: "Retry exhaustion exit",
  },
  tryHandle: {
    defaultMessage: "Try",
    id: "rpDF9CZYBO",
    description: "Try / Catch protected region connection",
  },
  successHandle: {
    defaultMessage: "Success",
    id: "J3yZ0R6Av/",
    description: "Try / Catch success exit",
  },
  catchHandle: {
    defaultMessage: "Catch",
    id: "RwXMampnc5",
    description: "Try / Catch handled failure exit",
  },
  finallyHandle: {
    defaultMessage: "Finally",
    id: "0T2mAMiIVh",
    description: "Try / Catch final exit",
  },
  switchCaseHandle: {
    defaultMessage: "Case {index}",
    id: "04QgRuZsOk",
    description: "Label for numbered switch output handle",
  },
  switchDefaultHandle: {
    defaultMessage: "default",
    id: "F9TbntyBsV",
    description: "Label for switch default output handle",
  },
  testWorkflow: {
    defaultMessage: "Test workflow",
    id: "7A2BIhpV5s",
    description: "Bottom-center button that runs the fake workflow animation",
  },
  testingWorkflow: {
    defaultMessage: "Testing…",
    id: "yDT7YBlKvk",
    description: "Label on the test button while the fake run is in progress",
  },
  stepHasIssue: {
    defaultMessage: "This step has a problem",
    id: "22szuz+pVL",
    description: "Label of the warning mark on a canvas step that a validation issue is about",
  },
  trueHandle: {
    defaultMessage: "true",
    id: "76uDSBNqg0",
    description: "Label on the if-node true output handle",
  },
  falseHandle: {
    defaultMessage: "false",
    id: "kXUdWEZuUt",
    description: "Label on the if-node false output handle",
  },
  stepRunsForReal: {
    defaultMessage: "Runs for real in test runs",
    id: "YkGSzDTzNH",
    description:
      "Label of the mark on a canvas step that a test run runs for real, not on its test data",
  },
  stepToolbar: {
    defaultMessage: "Step actions",
    id: "LiPBg3SL4O",
    description: "Accessible name of the toolbar above the selected step on the workflow canvas",
  },
  duplicateStep: {
    defaultMessage: "Duplicate step",
    id: "b2PS+IZkKG",
    description: "Toolbar button that copies the selected workflow step beside itself",
  },
  wireToolbar: {
    defaultMessage: "Wire actions",
    id: "5ceCmWpjs6",
    description: "Accessible name of the toolbar on the selected wire of the workflow canvas",
  },
  removeWire: {
    defaultMessage: "Remove wire",
    id: "uWxE7kssLH",
    description: "Toolbar button that removes the selected wire between two workflow steps",
  },
  canvasOverview: {
    defaultMessage: "Workflow overview",
    id: "X2ueTrHn1p",
    description:
      "Accessible name of the small map of the whole workflow in the corner of a large canvas",
  },
  executionInput: {
    defaultMessage: "Execution input",
    id: "5AUtIWhIQ7",
    description: "Screen reader name of the point where a workflow step is started from",
  },
  dataInput: {
    defaultMessage: "Data input: {name}, {type}",
    id: "K3LUBWZH0E",
    description: "Screen reader name of a data input of a workflow step",
  },
  dataInputOptional: {
    defaultMessage: "Data input: {name}, {type}, optional",
    id: "xOWt+brR1O",
    description: "Screen reader name of an optional data input of a workflow step",
  },
  dataOutput: {
    defaultMessage: "Data output: {name}, {type}",
    id: "6G5y2uQC7I",
    description: "Screen reader name of a data output of a workflow step",
  },
  dataOutputOptional: {
    defaultMessage: "Data output: {name}, {type}, optional",
    id: "HFJEYQo3UJ",
    description: "Screen reader name of an optional data output of a workflow step",
  },
  optionalType: {
    defaultMessage: "{type} (optional)",
    id: "zSS1ZXjmSU",
    description: "Type of an optional input or output of a workflow step, in its tooltip",
  },
  mergeInput: {
    defaultMessage: "Merge input: {name}",
    id: "d+bONYYZMb",
    description: "Screen reader name of an input of a workflow step that joins branches",
  },
  connectFailed: {
    defaultMessage: "Couldn't connect these steps",
    id: "bgBxfM3T8M",
    description:
      "Title of the notice beside a step when the line dropped on it is not allowed. The reason follows.",
  },
});
