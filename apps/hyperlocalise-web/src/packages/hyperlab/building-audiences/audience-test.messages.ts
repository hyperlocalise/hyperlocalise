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

export const audienceTestMessages = defineMessages({
  testTitle: {
    defaultMessage: "Test a visitor",
    id: "5Wnn0hCwjl",
    description: "Heading of the audience preview",
  },
  testDescription: {
    defaultMessage:
      "Enter sample values to see whether a visitor matches. Leave a field empty when your app does not send it.",
    id: "7EDnM4RHIQ",
    description: "Description of the audience preview",
  },
  testRun: {
    defaultMessage: "Run test",
    id: "9Fc7lvcSdd",
    description: "Runs the audience preview",
  },
  testMatch: {
    defaultMessage: "Matches this audience",
    id: "t/5p4Bm7Mg",
    description: "Audience preview result",
  },
  testInvalid: {
    defaultMessage: "Complete the rules first.",
    id: "yrypEH/dQD",
    description: "Shown when the audience preview cannot run because a rule is incomplete",
  },
  testNoMatch: {
    defaultMessage: "Does not match this audience",
    id: "CIdSvtZY3G",
    description: "Audience preview result",
  },
  testNoRules: {
    defaultMessage: "There are no rules, so every visitor matches.",
    id: "+ByR8VXLCW",
    description: "Audience preview result without rules",
  },
  testPassed: {
    defaultMessage: "Passed: {rules}",
    id: "jEHUKEzI94",
    description: "Audience rules a sample visitor passed",
  },
  testFailed: {
    defaultMessage: "Not passed: {rules}",
    id: "r1EFFVz9BO",
    description: "Audience rules a sample visitor did not pass",
  },
  testNote: {
    defaultMessage: "This preview uses sample values. It does not start or change an experiment.",
    id: "+H7Vt8UG2w",
    description: "Note below the audience preview",
  },
});
