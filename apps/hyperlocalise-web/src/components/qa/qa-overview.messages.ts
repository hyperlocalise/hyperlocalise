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

export const qaOverviewMessages = defineMessages({
  changeSincePrevious: {
    defaultMessage: "{change} vs previous scan",
    id: "20xz2v3+tc",
    description:
      "QA metric card change compared with the previous completed scan, for example +3 vs previous scan",
  },
  noChange: {
    defaultMessage: "Same as previous scan",
    id: "RsVaeettZj",
    description:
      "QA metric card note when the count did not change since the previous completed scan",
  },
  overviewLabel: {
    defaultMessage: "QA overview",
    id: "JoynZtXibd",
    description: "QA overview section label",
  },
  errorsMetric: {
    defaultMessage: "Errors",
    id: "RduxbsDn4x",
    description: "QA overview metric label for errors",
  },
  warningsMetric: {
    defaultMessage: "Warnings",
    id: "+tIoU7x2PF",
    description: "QA overview metric label for warnings",
  },
  segmentsMetric: {
    defaultMessage: "Translations checked",
    id: "gTlvQnnMVi",
    description: "QA overview metric label for translations checked",
  },
});
