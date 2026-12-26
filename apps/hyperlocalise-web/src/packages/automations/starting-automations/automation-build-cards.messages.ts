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

export const automationBuildCardsMessages = defineMessages({
  agentTitle: {
    defaultMessage: "Agent",
    id: "OIHkvCAmyV",
    description: "Name of the kind of automation where an AI agent works out the steps",
  },
  agentDescription: {
    defaultMessage:
      "Tell it the goal in plain words. The agent works out the steps each time it runs.",
    id: "66nvTZUeaB",
    description: "What an agent automation is, on the card that starts one",
  },
  agentBestFor: {
    defaultMessage: "Best for reviews, translation, syncs and reports.",
    id: "2G8CF0pUmv",
    description: "What an agent automation suits, on the card that starts one",
  },
  recommended: {
    defaultMessage: "Recommended",
    id: "fS6BudEiI9",
    description: "Badge on the agent card: the kind of automation most people should start with",
  },
  workflowTitle: {
    defaultMessage: "Workflow",
    id: "ETjkOXJ/Xf",
    description: "Name of the kind of automation whose steps are drawn on a canvas",
  },
  workflowDescription: {
    defaultMessage: "Draw each step on a canvas, with branches, waits and approvals.",
    id: "3OnfnSk5HX",
    description: "What a workflow is, on the card that starts one",
  },
  workflowBestFor: {
    defaultMessage: "Best for fixed processes that must run the same way every time.",
    id: "G3dMj2jl8m",
    description: "What a workflow suits, on the card that starts one",
  },
  workflowUpgrade: {
    defaultMessage: "Upgrade",
    id: "bDQcC/JF79",
    description: "Badge on the workflow card when the plan does not include workflows",
  },
});
