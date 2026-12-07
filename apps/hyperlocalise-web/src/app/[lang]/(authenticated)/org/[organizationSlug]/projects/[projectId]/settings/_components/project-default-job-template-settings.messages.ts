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

export const projectDefaultJobTemplateSettingsMessages = defineMessages({
  title: {
    defaultMessage: "Job template",
    id: "qB8GoOAptj",
    description: "Heading of the project settings section for the default job template",
  },
  description: {
    defaultMessage:
      "The create-job dialog picks this job template first. Jobs created any other way are not changed.",
    id: "FJu61ros36",
    description: "Description of the project settings section for the default job template",
  },
  saved: {
    defaultMessage: "Default job template saved.",
    id: "lEzBBtwy5y",
    description: "Toast shown after the project's default job template is saved",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the default job template.",
    id: "DfGI/vhg8X",
    description: "Error shown when the project's default job template fails to save",
  },
});
