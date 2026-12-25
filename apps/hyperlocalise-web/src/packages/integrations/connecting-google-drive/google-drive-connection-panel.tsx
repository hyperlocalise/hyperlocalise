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

import type { ReactNode } from "react";

import {
  SignedInConnectionRow,
  type SignedInConnectionProps,
} from "@/packages/integrations/browsing-integrations/signed-in-connection-row";

import { googleDriveConnectionPanelMessages } from "./google-drive-connection-panel.messages";

/** Google Drive, and which of its folders the workspace may use. */
export function GoogleDriveConnectionPanel({
  folders,
  ...props
}: SignedInConnectionProps & {
  /** A `GoogleDriveFolderManagement`, shown while Google Drive is connected. */
  folders: ReactNode;
}) {
  return (
    <SignedInConnectionRow
      {...props}
      messages={googleDriveConnectionPanelMessages}
      iconMuted={!props.connection.isConnected}
    >
      {props.connection.isConnected ? folders : null}
    </SignedInConnectionRow>
  );
}
