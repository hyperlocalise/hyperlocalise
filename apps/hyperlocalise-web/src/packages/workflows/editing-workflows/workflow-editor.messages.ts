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

export const workflowEditorMessages = defineMessages({
  untitledName: {
    defaultMessage: "Untitled workflow",
    id: "dfVzkj5hWL",
    description: "Default name for a new visual workflow mock",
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
});
