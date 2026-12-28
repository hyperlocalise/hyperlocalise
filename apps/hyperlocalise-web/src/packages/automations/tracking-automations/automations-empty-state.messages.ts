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

export const automationsEmptyStateMessages = defineMessages({
  emptyTitle: {
    defaultMessage: "Put your localisation work on autopilot",
    id: "xCczpLAZTo",
    description: "Title of the automations page when the workspace has no automations",
  },
  emptyDescription: {
    defaultMessage: "An automation runs when something happens and does the work for you.",
    id: "PAUs1XBHgW",
    description: "Text under the title of the automations page when there are no automations",
  },
  conceptWhen: {
    defaultMessage: "When",
    id: "U4uH7q/yor",
    description: "First part of the automation explainer: what starts an automation",
  },
  conceptWhenExample: {
    defaultMessage: "A pull request opens, a file is uploaded, every Monday",
    id: "e5VJtY23cB",
    description: "Examples of what starts an automation, in the automation explainer",
  },
  conceptDo: {
    defaultMessage: "Do",
    id: "Zc38cqbqcd",
    description: "Second part of the automation explainer: the work an automation does",
  },
  conceptDoExample: {
    defaultMessage: "Review, translate, check quality, write a report",
    id: "RxGgbJ88Yv",
    description: "Examples of the work an automation does, in the automation explainer",
  },
  conceptUsing: {
    defaultMessage: "Using",
    id: "6bhIe+GhSd",
    description: "Third part of the automation explainer: the tools an automation uses",
  },
  conceptUsingExample: {
    defaultMessage: "GitHub, Slack, Contentful, email and more",
    id: "c803NwvdUl",
    description: "Examples of the tools an automation uses, in the automation explainer",
  },
});
