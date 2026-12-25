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

export const automationsCreatePageViewMessages = defineMessages({
  pageTitle: {
    defaultMessage: "New automation",
    id: "3ZKOZGi/Qc",
    description: "Heading of the page where a new automation is started",
  },
  describeTitle: {
    defaultMessage: "What should happen?",
    id: "7DEQtGFLQ1",
    description: "Heading above the box where a person describes the automation they want",
  },
  describeDescription: {
    defaultMessage:
      "Describe it in your own words and the assistant sets it up. Nothing is saved until you create it.",
    id: "RK3LMOlZP5",
    description: "Text under the heading of the box where a person describes the automation",
  },
  buildTitle: {
    defaultMessage: "Or build it yourself",
    id: "4BZnk5LZmG",
    description: "Heading above the choice between an agent and a workflow, after the prompt box",
  },
  buildTitleAlone: {
    defaultMessage: "Build it yourself",
    id: "+4152IDY/y",
    description: "Heading above the choice between an agent and a workflow, without a prompt box",
  },
  workflowCreateFailed: {
    defaultMessage: "Couldn't create a workflow.",
    id: "8WSUooxD9U",
    description: "Toast when creating a new workflow from the new automation page fails",
  },
});
