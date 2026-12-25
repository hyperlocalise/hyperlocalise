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
    defaultMessage: "Preselected when someone creates a job.",
    id: "NewYbzhrpZ",
    description: "Description of the project settings section for the default job template",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the default job template.",
    id: "DfGI/vhg8X",
    description: "Error shown when the project's default job template fails to save",
  },
});
