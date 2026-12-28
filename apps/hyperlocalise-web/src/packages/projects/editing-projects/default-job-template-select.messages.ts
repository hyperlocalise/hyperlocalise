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

export const defaultJobTemplateSelectMessages = defineMessages({
  label: {
    defaultMessage: "Default job template",
    id: "eH/FP69BsJ",
    description:
      "Label for the select that picks the job template new jobs in a project start with",
  },
  none: {
    defaultMessage: "None",
    id: "Xra01wUwZA",
    description: "Option in the default job template select for no default job template",
  },
  unavailable: {
    defaultMessage: "Archived or deleted job template",
    id: "tpga2V9TmF",
    description:
      "Option shown in the default job template select when the saved job template is no longer active",
  },
  loadFailed: {
    defaultMessage: "Couldn't load job templates.",
    id: "wvDy49rzMO",
    description:
      "Error shown when the job templates for the default job template select fail to load",
  },
});
