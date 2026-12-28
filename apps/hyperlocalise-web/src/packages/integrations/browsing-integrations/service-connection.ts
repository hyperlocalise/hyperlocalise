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
import type { ReactNode } from "react";

import type { AccountSyncs } from "./connection-state";

/** A product we connect to, as its row shows it. */
export type ConnectedService = { name: string; detail: string; logo: ReactNode };

/** How the workspace's connection to a product is doing. */
export type ServiceConnection = {
  isLoading: boolean;
  isError: boolean;
  isConnected: boolean;
  /** The product stopped accepting the connection. */
  needsReauthorization: boolean;
  /** The end of the saved key, for products that use one. */
  apiKeyLast4: string | null;
};

/** What the panel of every product needs. */
export type ConnectionPanelProps = {
  service: ConnectedService;
  connection: ServiceConnection;
  /** How the syncs that use the account are doing. */
  syncs?: AccountSyncs | null;
  /** False shows the connection without a way to change it. */
  canManage: boolean;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
};
