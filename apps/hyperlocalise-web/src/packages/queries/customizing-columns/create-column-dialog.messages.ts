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

export const issueSheetCreateColumnDialogMessages = defineMessages({
  title: {
    defaultMessage: "Add column",
    id: "gNW+QJkXyT",
    description: "Title of the dialog that adds a column to a project's queries",
  },
  description: {
    defaultMessage: "Adds a column to the queries of this project.",
    id: "zobyWelBO/",
    description: "Read out to screen readers when the Add column dialog opens",
  },
  name: {
    defaultMessage: "Column name",
    id: "9C+pPOtv2f",
    description: "Accessible label of the name of a new column",
  },
  namePlaceholder: {
    defaultMessage: "Column name, such as Sprint",
    id: "Ehws592ZFn",
    description: "Placeholder of the name of a new column",
  },
  nameMissing: {
    defaultMessage: "Give the column a name.",
    id: "xZHBkcDGKy",
    description: "Error below the name of a new column when it is empty",
  },
  type: {
    defaultMessage: "Type",
    id: "pNhsU7g4rx",
    description: "Label of what a new column holds: text, choices or a person",
  },
  textHelp: {
    defaultMessage: "A short line of text.",
    id: "+mctPsZ/yM",
    description: "Below the type of a new column when it is Text",
  },
  longTextHelp: {
    defaultMessage: "Text of several lines.",
    id: "n0dng6NAdI",
    description: "Below the type of a new column when it is Long text",
  },
  selectHelp: {
    defaultMessage: "One of a few choices.",
    id: "Nrc+DcXo/j",
    description: "Below the type of a new column when it is Select",
  },
  userHelp: {
    defaultMessage: "A person of the workspace.",
    id: "yufKL2A/xz",
    description: "Below the type of a new column when it is a person",
  },
  person: {
    defaultMessage: "Person",
    id: "5DfO3v1WiA",
    description: "Type of a new column that holds someone of the workspace",
  },
  choices: {
    defaultMessage: "Choices",
    id: "kGxJQUTvGJ",
    description: "Label of the choices of a new select column",
  },
  choicesPlaceholder: {
    defaultMessage: "Backlog, Sprint 24, Blocked",
    id: "/h9vLoLoR8",
    description: "Placeholder: examples of the choices of a new select column",
  },
  choicesHelp: {
    defaultMessage: "Separate them with commas.",
    id: "2agWzrwo8g",
    description: "Below the choices of a new select column",
  },
  choicesMissing: {
    defaultMessage: "Add at least one choice.",
    id: "MRWA+0/pX8",
    description: "Error below the choices of a new select column when there are none",
  },
  icon: {
    defaultMessage: "Icon",
    id: "uERrxloZBH",
    description: "Label of the icon of a new column",
  },
  submit: {
    defaultMessage: "Add column",
    id: "9lr1KKZS2j",
    description: "Button that adds a new column to a project's queries",
  },
  createFailed: {
    defaultMessage: "Couldn't add the column",
    id: "8I2nF1fKnr",
    description: "Title of the notice when a new column was not saved",
  },
});
