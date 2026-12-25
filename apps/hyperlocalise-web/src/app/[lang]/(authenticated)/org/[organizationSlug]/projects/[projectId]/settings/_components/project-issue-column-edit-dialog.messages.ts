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

export const projectIssueColumnEditDialogMessages = defineMessages({
  title: {
    defaultMessage: "Edit column",
    id: "bCk8n8mrhR",
    description: "Title of the dialog that changes a column of a project's queries",
  },
  description: {
    defaultMessage: "Changes a column of the queries of this project.",
    id: "2TdM879fbl",
    description: "Read out to screen readers when the Edit column dialog opens",
  },
  name: {
    defaultMessage: "Column name",
    id: "MUPn4+JTcl",
    description: "Accessible label of the name of a query column",
  },
  nameMissing: {
    defaultMessage: "Give the column a name.",
    id: "QmkmVLXh1h",
    description: "Error below the name of a query column when it is empty",
  },
  icon: {
    defaultMessage: "Icon",
    id: "5+2UAv2Di1",
    description: "Label of the icon of a query column",
  },
  choices: {
    defaultMessage: "Choices",
    id: "xBbx1kmIdu",
    description: "Label of the list of choices of a select column",
  },
  choice: {
    defaultMessage: "Choice {number, number}",
    id: "S7dcKlGnd1",
    description: "Accessible label of the field with the name of one choice of a select column",
  },
  addChoice: {
    defaultMessage: "Add choice",
    id: "C5kYqnginz",
    description: "Button that adds a line for a new choice of a select column",
  },
  removeChoice: {
    defaultMessage: "Remove {choice}",
    id: "g5+PbCUjEi",
    description: "Accessible label of the button that removes a choice of a select column",
  },
  choicesMissing: {
    defaultMessage: "Add at least one choice.",
    id: "ri3coMGdcR",
    description: "Error below the choices of a select column when there are none",
  },
  choiceNameMissing: {
    defaultMessage: "Give each choice a name, or remove it.",
    id: "GGWcVyh8oQ",
    description: "Error below the choices of a select column when one has no name",
  },
  choiceRepeated: {
    defaultMessage: "Two choices have the same name.",
    id: "IY52287pCT",
    description: "Error below the choices of a select column when a name is used twice",
  },
  removed: {
    defaultMessage: "Queries lose these choices: {choices}.",
    id: "+574U2Y1oc",
    description:
      "Warning before saving a select column from which choices were removed. choices is a list of their names",
  },
  save: {
    defaultMessage: "Save",
    id: "/8WlFOyqPO",
    description: "Button that saves the changes to a query column",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the column",
    id: "OXsXVVDABt",
    description: "Title of the notice when the changes to a query column were not saved",
  },
});
