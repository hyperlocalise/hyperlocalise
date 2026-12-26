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

export const startSampleDialogMessages = defineMessages({
  title: {
    defaultMessage: "Check a sample",
    id: "96cQ+Vo/iK",
    description: "Title of the dialog that gives part of a finished task to a reviewer",
  },
  description: {
    defaultMessage: "Chooses strings at random and gives them to a reviewer.",
    id: "QGp7+obHyx",
    description: "Read out by screen readers when the Check a sample dialog opens",
  },
  submit: {
    defaultMessage: "Create task",
    id: "fYVJiPzyAI",
    description: "Button that gives the sample to the reviewer as a task",
  },
  failed: {
    defaultMessage: "Couldn't create the task",
    id: "2FQ1IFYECp",
    description: "Title of the notice shown when a quality sample could not be made",
  },
  language: {
    defaultMessage: "Language",
    id: "QE8ct1PDB0",
    description: "Label: which language the sample is of",
  },
  size: {
    defaultMessage: "Random strings",
    id: "f7fhfxyz6L",
    description: "Label: how much of the task the random part of the sample is",
  },
  sizeHelp: {
    defaultMessage:
      "{strings, plural, one {# string} other {# strings}} with {words, number} words in all. This part gives the score.",
    id: "YF15Ba8qSZ",
    description: "What the chosen percentage of a task comes to",
  },
  risky: {
    defaultMessage: "Risky strings",
    id: "arempouNe3",
    description: "Label: strings that the AI estimate says are likely wrong",
  },
  riskyOption: {
    defaultMessage:
      "{count, plural, one {Also check the riskiest one} other {Also check the # riskiest}}",
    id: "MkQ9cjx8rB",
    description: "Checkbox in the Check a sample dialog. # is a number of strings",
  },
  riskyHelp: {
    defaultMessage:
      "The ones with the lowest AI quality estimate. They're reported apart and never change the score.",
    id: "z49jM6hJ6H",
    description: "Explains the checkbox that adds risky strings to a quality sample",
  },
  noRisky: {
    defaultMessage: "None yet. They need a QA scan with quality estimates.",
    id: "lLUROWKoKO",
    description: "Shown instead of the checkbox when no string has an AI quality estimate",
  },
  reviewer: {
    defaultMessage: "Reviewer",
    id: "RbKUg7mMzd",
    description: "Label: who checks the sample",
  },
  chooseReviewer: {
    defaultMessage: "Choose a person",
    id: "LV4nuLpG5P",
    description: "Shown in the Reviewer field while nobody is chosen",
  },
  findPerson: {
    defaultMessage: "Find a person",
    id: "FXgZ6BL1sQ",
    description: "Search field in the Reviewer menu",
  },
  translatorLeftOut: {
    defaultMessage: "{name} translated this and isn't in the list.",
    id: "DV1dub314a",
    description: "Help under the Reviewer field. People don't check their own work",
  },
  nobody: {
    defaultMessage: "Nobody else in this project can review.",
    id: "jUKakfUYcY",
    description: "Shown in the Check a sample dialog when there is no possible reviewer",
  },
  total: {
    defaultMessage: "{strings, plural, one {# string} other {# strings}} to check",
    id: "lXKeSwow1V",
    description: "Beside the Create task button: the random and risky strings together",
  },
});
