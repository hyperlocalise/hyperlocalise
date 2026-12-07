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

export const decideNodeFieldsMessages = defineMessages({
  inputsLabel: {
    defaultMessage: "Inputs",
    id: "HiwlF1TTQ0",
    description: "Label of the Decide step's list of inputs the model reads",
  },
  inputsHelp: {
    defaultMessage:
      "What the model reads, in order. Each input has a name the questions can refer to.",
    id: "lO+pomIx4z",
    description: "Help under the Decide step's inputs list",
  },
  inputName: {
    defaultMessage: "Input {index} name",
    id: "kxo5VyugLb",
    description: "Accessible label of an input's name box on the Decide step",
  },
  inputType: {
    defaultMessage: "Input {index} type",
    id: "7XY7ep7znt",
    description: "Accessible label of an input's type picker on the Decide step",
  },
  inputTypeText: {
    defaultMessage: "Text",
    id: "iOd69CYZaQ",
    description: "Decide input type: text or JSON from an earlier step",
  },
  inputTypeMedia: {
    defaultMessage: "Image or video",
    id: "n4zRbWoZc3",
    description: "Decide input type: a stored image or video file",
  },
  inputTextPlaceholder: {
    defaultMessage: "Text, or a field of an earlier step",
    id: "8f1+j2eSB7",
    description: "Placeholder of a Decide text input's value",
  },
  inputMediaPlaceholder: {
    defaultMessage: "Stored file, such as a File read step's file",
    id: "bkBJlgEhJ6",
    description: "Placeholder of a Decide image or video input's value",
  },
  inputMediaHelp: {
    defaultMessage:
      "PNG, JPEG, WebP or GIF up to 5 MB, or MP4, WebM or MOV up to 20 MB. Image and video inputs must be turned on for the workspace.",
    id: "YNAC9ntvt2",
    description: "Help under a Decide image or video input",
  },
  addInput: {
    defaultMessage: "Add input",
    id: "ljsOVZeA0o",
    description: "Button that adds an input to the Decide step",
  },
  removeInput: {
    defaultMessage: "Remove input {index}",
    id: "PmuIv5ZbA3",
    description: "Accessible label of the button that removes a Decide input",
  },
  questionsLabel: {
    defaultMessage: "Questions",
    id: "IztpA9+7qn",
    description: "Label of the Decide step's list of questions",
  },
  questionId: {
    defaultMessage: "Answer name",
    id: "zsaTBIUrr3",
    description: "Label of a Decide question's id, used in answers.<id>",
  },
  questionIdHelp: {
    defaultMessage: "Later steps read this answer as answers.{id}.",
    id: "BFpnCLNbSC",
    description: "Help under a Decide question's answer name",
  },
  questionType: {
    defaultMessage: "Question type",
    id: "UTpk7qdA4V",
    description: "Label of a Decide question's type picker",
  },
  typeBoolean: {
    defaultMessage: "Yes/No",
    id: "Zk9gPRADrN",
    description: "Decide question type: yes or no",
  },
  typeChoice: {
    defaultMessage: "Choice",
    id: "Rm82WtPFx1",
    description: "Decide question type: pick one of several options",
  },
  typeScore: {
    defaultMessage: "Score",
    id: "gBw3bHnZ0M",
    description: "Decide question type: pick a level on an ordered scale",
  },
  questionInstructions: {
    defaultMessage: "Instructions",
    id: "te+FnCYnYo",
    description: "Label of a Decide question's instructions",
  },
  questionInstructionsPlaceholder: {
    defaultMessage: "What should the model decide? Refer to inputs by name.",
    id: "6PCPWsyj7U",
    description: "Placeholder of a Decide question's instructions",
  },
  trueCriteria: {
    defaultMessage: "Counts as Yes",
    id: "Zw+/Vzu6nP",
    description: "Label of what counts as Yes for a Decide Yes/No question",
  },
  falseCriteria: {
    defaultMessage: "Counts as No",
    id: "OykRIAGaMo",
    description: "Label of what counts as No for a Decide Yes/No question",
  },
  yesThreshold: {
    defaultMessage: "Yes needs at least",
    id: "6oRycZVSw3",
    description: "Label of the least probability for the Yes output",
  },
  noThreshold: {
    defaultMessage: "No needs at least",
    id: "KsaY/BD7Su",
    description: "Label of the least probability for the No output",
  },
  thresholdHelp: {
    defaultMessage:
      "A probability from 0 to 1. Answers below it go to Uncertain. Leave blank to take every answer.",
    id: "hiYjZcJoYi",
    description: "Help under Decide confidence threshold boxes",
  },
  booleanThresholdHelp: {
    defaultMessage:
      "A probability from 0.5 to 1. Answers below it go to Uncertain. Leave blank for 0.5.",
    id: "1Zkgee35U4",
    description: "Help under Decide Yes/No threshold boxes",
  },
  optionsLabel: {
    defaultMessage: "Options",
    id: "+H2O/wOUUr",
    description: "Label of a Decide Choice question's options",
  },
  optionId: {
    defaultMessage: "Option {index} name",
    id: "7/qXuV5mKe",
    description: "Accessible label of a Decide option's name, which is also its output",
  },
  optionDescription: {
    defaultMessage: "Option {index} description",
    id: "hMB0vwds+j",
    description: "Accessible label of a Decide option's description",
  },
  optionThreshold: {
    defaultMessage: "Option {index} least probability",
    id: "3icMeiN0TS",
    description: "Accessible label of a Decide option's confidence threshold",
  },
  addOption: {
    defaultMessage: "Add option",
    id: "bQqxHbCCOe",
    description: "Button that adds an option to a Decide Choice question",
  },
  removeOption: {
    defaultMessage: "Remove option {index}",
    id: "3u6jxIcDTW",
    description: "Accessible label of the button that removes a Decide option",
  },
  levelsLabel: {
    defaultMessage: "Levels, lowest first",
    id: "sfNdbTpqeZ",
    description: "Label of a Decide Score question's ordered levels",
  },
  levelDescription: {
    defaultMessage: "Score {score}",
    id: "WAergGK8Py",
    description: "Accessible label of a Decide score level's description; score counts from 0",
  },
  addLevel: {
    defaultMessage: "Add level",
    id: "cGAQmHVPcC",
    description: "Button that adds a level to a Decide Score question",
  },
  removeLevel: {
    defaultMessage: "Remove score {score}",
    id: "qF58/Q9Nco",
    description: "Accessible label of the button that removes a Decide score level",
  },
  addQuestion: {
    defaultMessage: "Add question",
    id: "ioSqZ8CYlo",
    description: "Button that adds a question to the Decide step",
  },
  removeQuestion: {
    defaultMessage: "Remove question {index}",
    id: "QVSLWHhz95",
    description: "Accessible label of the button that removes a Decide question",
  },
  branchOnLabel: {
    defaultMessage: "Branch on",
    id: "/R6vSjjHTl",
    description: "Label of the picker for the Decide question that chooses the output",
  },
  branchNone: {
    defaultMessage: "Don't branch",
    id: "p/NxNMSRFI",
    description: "Branch on option: the Decide step has one output",
  },
  branchHelp: {
    defaultMessage:
      "Each answer of this question gets its own output, plus Uncertain for answers below the threshold.",
    id: "iu7w0O9PGK",
    description: "Help under the Decide Branch on picker",
  },
});
