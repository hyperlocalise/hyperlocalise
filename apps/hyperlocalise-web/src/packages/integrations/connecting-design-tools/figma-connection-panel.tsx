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

import { useFailureNotice } from "@/components/ui/failure-notice";

import {
  TokenConnectionsRow,
  type TokenConnectionsProps,
} from "./choosing-api-keys/token-connections-row";
import { figmaConnectionPanelMessages as messages } from "./figma-connection-panel.messages";

/** Connects the Figma plugin. */
export function FigmaConnectionPanel(props: TokenConnectionsProps) {
  const failure = useFailureNotice();
  return <TokenConnectionsRow {...props} messages={messages} failure={failure} />;
}
