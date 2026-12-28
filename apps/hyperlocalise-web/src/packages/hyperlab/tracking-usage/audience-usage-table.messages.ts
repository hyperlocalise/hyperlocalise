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

export const audienceUsageTableMessages = defineMessages({
  columnExperiment: {
    defaultMessage: "Experiment",
    id: "WW+CeJvhdG",
    description: "Column with the name of an experiment",
  },
  columnVariants: {
    defaultMessage: "Applies to",
    id: "Z2d+Xg/yRu",
    description: "Column with the variants that use an audience",
  },
  columnProject: {
    defaultMessage: "Project",
    id: "Gzi/nANiPD",
    description: "Column with the projects of an experiment",
  },
  columnStatus: {
    defaultMessage: "Status",
    id: "SeVdq9X3/y",
    description: "Column with the status of an experiment",
  },
  wholeExperiment: {
    defaultMessage: "Every variant",
    id: "NwDByuus/s",
    description: "Shown when an experiment uses an audience for all variants",
  },
});
