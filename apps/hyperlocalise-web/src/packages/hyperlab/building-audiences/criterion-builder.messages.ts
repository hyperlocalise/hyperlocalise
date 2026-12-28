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

export const criterionBuilderMessages = defineMessages({
  matchAll: {
    defaultMessage: "Match all rules",
    id: "oiLDAv4P0Y",
    description: "AND combiner for audience rules",
  },
  matchAny: {
    defaultMessage: "Match any rule",
    id: "MkqKhlkKrU",
    description: "OR combiner for audience rules",
  },
  matchModeLabel: {
    defaultMessage: "How rules combine",
    id: "CPPeiPgMQ5",
    description:
      "Accessible name of the select that chooses whether an audience needs all rules or any rule",
  },
  addRule: {
    defaultMessage: "Add rule",
    id: "kNmR4YupCp",
    description: "Button to add an audience rule",
  },
  noRules: {
    defaultMessage: "No rules yet. Add one so this audience matches the right visitors.",
    id: "QJRO0AEOO2",
    description: "Empty state inside the audience rule builder",
  },
  customAttribute: {
    defaultMessage: "Something else",
    id: "FJ2ymqjEF1",
    description: "Option to type a custom audience attribute",
  },
  ruleAttributeLabel: {
    defaultMessage: "Visitor detail",
    id: "ESCNKuncv0",
    description: "Label for the audience rule attribute",
  },
  ruleMatchLabel: {
    defaultMessage: "Match",
    id: "s5RugBAR2H",
    description: "Label for the audience rule match operator",
  },
  ruleValueLabel: {
    defaultMessage: "Value",
    id: "J/R20j7EMz",
    description: "Label for the audience rule value",
  },
  ruleValueHint: {
    defaultMessage: "For several values, separate them with commas.",
    id: "uHGxQOzsqu",
    description: "Hint for multi-value audience rules",
  },
  removeRule: {
    defaultMessage: "Remove",
    id: "KCFYEP2kSl",
    description: "Button to remove an audience rule",
  },
  nestedRulesHint: {
    defaultMessage:
      "This audience also has advanced conditions. Those stay in place when you save.",
    id: "m1Ls3vxDvB",
    description: "Hint that nested audience criteria are preserved",
  },
  ruleNumberProblem: {
    defaultMessage: "Enter a number. This condition compares numbers only.",
    id: "RxiQoD37h0",
    description: "Error for an audience rule that needs a number",
  },
  ruleValueProblem: {
    defaultMessage: "Enter a value.",
    id: "imdqdhiXeB",
    description: "Error for an audience rule without a value",
  },
  ruleNameProblem: {
    defaultMessage: "Enter the name of a visitor detail.",
    id: "4jAtfW8Yk0",
    description: "Error for an audience rule without an attribute name",
  },
});
