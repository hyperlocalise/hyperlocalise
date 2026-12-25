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
"use client";

import { defineMessages } from "react-intl";

export const budgetsTabMessages = defineMessages({
  setBudget: {
    id: "KSOza/lu/U",
    defaultMessage: "Set a budget",
    description: "Button that opens the dialog for setting a project's budget",
  },
  projectColumn: {
    id: "awb3jIA7pt",
    defaultMessage: "Project",
    description: "Column heading: the project",
  },
  budgetColumn: {
    id: "ODLGR9d3/S",
    defaultMessage: "Budget",
    description: "Column heading: the project's budget",
  },
  spentColumn: {
    id: "79o/n4x4B7",
    defaultMessage: "Spent (all time)",
    description: "Column heading: what has been spent",
  },
  toComeColumn: {
    id: "RqR/dOB4Ym",
    defaultMessage: "Still to come",
    description: "Column heading: what unfinished paid work will cost",
  },
  forecastColumn: {
    id: "aIt1FmuvOJ",
    defaultMessage: "Forecast",
    description: "Column heading: spent plus still to come",
  },
  remainingColumn: {
    id: "2dc0ntrChe",
    defaultMessage: "Remaining (before still to come)",
    description: "Column heading: budget minus spent",
  },
  statusColumn: {
    id: "qN/95c8DJx",
    defaultMessage: "Forecast against budget",
    description: "Column heading: how the forecast compares with the budget",
  },
  status_on_track: {
    id: "MNoHFshFuW",
    defaultMessage: "On track",
    description: "Budget status: within budget",
  },
  status_over_80: {
    id: "LGF7eaOQOM",
    defaultMessage: "Over 80%",
    description: "Budget status: more than 80% of the budget is spent",
  },
  status_forecast_over: {
    id: "odj8/u+uCN",
    defaultMessage: "Forecast over",
    description: "Budget status: the forecast is more than the budget",
  },
  status_over_budget: {
    id: "Et/MF505z2",
    defaultMessage: "Over budget",
    description: "Budget status: more than the budget is spent",
  },
  notPriced: {
    id: "6DgBNntVln",
    defaultMessage: "Not priced",
    description: "Still to come cell when unfinished work has no rate at all",
  },
  incomplete: {
    id: "9FyMwA//m0",
    defaultMessage:
      "Some unfinished work has no rate, no time estimate or no match band, so still to come is not exact.",
    description: "Note on a budget whose still to come is incomplete",
  },
  estimateSource: {
    id: "zjd2RDg8w7",
    defaultMessage:
      "Still to come and forecast are estimated from the rates of unfinished paid work in open tasks",
    description:
      "Under the budgets table: where the columns Still to come and Forecast come from. Both carry the sign for an estimate",
  },
  note: {
    id: "o4dO1MQn5L",
    defaultMessage: "Spent includes people's work and billed AI.",
    description: "Note under the budgets table",
  },
  tableLabel: {
    id: "5ULYE1CQiU",
    defaultMessage: "Budgets",
    description: "Accessible name of the budgets table",
  },
  noBudgets: {
    id: "HN+oNJx2Mo",
    defaultMessage: "No project has a budget yet.",
    description: "Shown when no project has a budget",
  },
});
