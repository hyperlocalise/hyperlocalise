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
import type { MessageDescriptor } from "react-intl";

import { releaseDistributionsTabMessages as tabMessages } from "./release-distributions-tab.messages";
import type { OtaDistributionFormat } from "./releases-overview-model";

export const DISTRIBUTION_FORMAT_MESSAGES = {
  json: tabMessages.formatJson,
  android_xml: tabMessages.formatAndroid,
  ios_strings: tabMessages.formatIos,
} as const satisfies Record<OtaDistributionFormat, MessageDescriptor>;
