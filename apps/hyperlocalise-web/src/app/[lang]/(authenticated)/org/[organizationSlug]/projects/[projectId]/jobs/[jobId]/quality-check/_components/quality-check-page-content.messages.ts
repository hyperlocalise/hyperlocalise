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

export const qualityCheckPageMessages = defineMessages({
  loadFailed: {
    defaultMessage: "Couldn't load the quality check",
    id: "JMgbCuQNfE",
    description: "Title of the notice shown when a quality check could not be read",
  },
  title: {
    defaultMessage: "Quality check",
    id: "RmmaiFP/LP",
    description: "Title of the page with the result of a quality check of a finished task",
  },
  backToTask: {
    defaultMessage: "Back to the task",
    id: "Jxf51/BGtM",
    description: "Link from the result of a quality check to the task whose strings were checked",
  },
  notFinished: {
    defaultMessage: "The result shows here when the reviewer finishes.",
    id: "8VFkb/s+bX",
    description: "Shown to people who open a quality check that someone else is still doing",
  },
});
