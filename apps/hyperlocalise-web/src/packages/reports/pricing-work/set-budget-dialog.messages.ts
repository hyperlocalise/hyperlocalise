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

export const setBudgetDialogMessages = defineMessages({
  amount: {
    id: "wy28ovfnvf",
    defaultMessage: "Budget (USD)",
    description: "Label of the budget amount",
  },
  amountHelp: {
    defaultMessage: "One amount for all time.",
    id: "N5o/Npw6GW",
    description: "Under the budget amount in the Set a budget dialog",
  },
  amountInvalid: {
    id: "Zuqyt5ss4U",
    defaultMessage: "Enter an amount in US dollars, such as 5000.",
    description: "Error when the amount is not valid",
  },
  chooseProject: {
    id: "YoNT/y/382",
    defaultMessage: "Choose a project",
    description: "Placeholder of the project field in the set budget dialog",
  },
  dialogDescription: {
    id: "X1J9bDJSAW",
    defaultMessage:
      "A project's budget is one amount for all time. Its rate card prices the project's unfinished work.",
    description: "Description of the set budget dialog",
  },
  dialogTitle: {
    id: "HR8aWYGkGj",
    defaultMessage: "Set a budget",
    description: "Title of the set budget dialog",
  },
  noRateCard: {
    id: "SxEDSz5VQ5",
    defaultMessage: "No rate card",
    description: "Option for a budget without a rate card",
  },
  project: {
    id: "gYDO1KiuKU",
    defaultMessage: "Project",
    description: "Label of the project field",
  },
  projectRequired: {
    id: "gwUFWWEPWF",
    defaultMessage: "Choose a project.",
    description: "Error when no project is chosen",
  },
  rateCard: {
    id: "HHF7adln4z",
    defaultMessage: "Rate card",
    description: "Label of the rate card field",
  },
  rateCardHelp: {
    defaultMessage: "Prices the project's unfinished work.",
    id: "9VUZUOcLRL",
    description: "Under the rate card in the Set a budget dialog",
  },
  save: {
    id: "wWqBHmfrNT",
    defaultMessage: "Save budget",
    description: "Button that saves the budget",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the budget",
    id: "cpGPaB7ZYv",
    description: "Title of the notice when a project's budget could not be saved",
  },
  searchProjects: {
    defaultMessage: "Search projects…",
    id: "AwdN/7/1lJ",
    description: "Search field above the list of projects in the Set a budget dialog",
  },
});
