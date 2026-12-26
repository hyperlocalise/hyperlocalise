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

import {
  ApiKeyConnectionsRow,
  type ApiKeyConnectionsProps,
} from "./pasting-keys/api-key-connections-row";
import { semrushConnectionPanelMessages as messages } from "./semrush-connection-panel.messages";

/** Connects Semrush, for SEO and traffic data. */
export function SemrushConnectionPanel(props: ApiKeyConnectionsProps) {
  return <ApiKeyConnectionsRow {...props} messages={messages} />;
}
