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

export const aiEnginePageMessages = defineMessages({
  viewOnly: {
    defaultMessage: "Ask an admin or localization manager to change the models or API keys.",
    id: "osY+O//MNj",
    description:
      "Follows 'View only.' above the AI Engine settings, for people who can't change them",
  },
  evals: {
    defaultMessage: "Evals",
    id: "rUWc+so89e",
    description: "Name of the feature that compares AI models",
  },
  evalsHint: {
    defaultMessage: "Compare two models or prompts on translations your team has approved.",
    id: "LwVwkeQF+P",
    description: "What evals are for, on the AI Engine page",
  },
  openEvals: {
    defaultMessage: "Open evals",
    id: "thkrN0RVvr",
    description: "Button that leads from the AI Engine page to the list of evals",
  },
});
