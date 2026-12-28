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
import type { IntlShape } from "react-intl";

import type { MqmDimension, MqmSeverity, MqmSubcategory } from "./mqm";
import {
  qaMqmDimensionMessages as dimensionMessages,
  qaMqmSeverityMessages as severityMessages,
  qaMqmSubcategoryMessages as subcategoryMessages,
} from "./mqm-label.messages";

export function mqmDimensionLabel(dimension: MqmDimension, intl: IntlShape) {
  return intl.formatMessage(dimensionMessages[dimension]);
}

export function mqmDimensionHelp(dimension: MqmDimension, intl: IntlShape) {
  return intl.formatMessage(dimensionMessages[`${dimension}Help`]);
}

export function mqmSubcategoryLabel(subcategory: MqmSubcategory, intl: IntlShape) {
  return intl.formatMessage(subcategoryMessages[subcategory]);
}

export function mqmSeverityLabel(severity: MqmSeverity, intl: IntlShape) {
  return intl.formatMessage(severityMessages[severity]);
}

/** Text colour of an MQM severity, matching the findings list's error and warning colours. */
export function mqmSeverityTextClass(severity: MqmSeverity) {
  if (severity === "critical" || severity === "major") return "text-destructive";
  if (severity === "minor") return "text-warning";
  return "text-muted-foreground";
}
