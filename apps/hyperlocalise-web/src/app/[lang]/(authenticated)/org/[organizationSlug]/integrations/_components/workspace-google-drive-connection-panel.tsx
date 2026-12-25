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

import { useIntl } from "react-intl";

import { GOOGLE_DRIVE_PIPES_SLUG } from "@/lib/google-drive/constants";
import { GoogleDriveConnectionPanel } from "@/packages/integrations/connecting-google-drive/google-drive-connection-panel";
import { googleDriveConnectionPanelMessages as messages } from "@/packages/integrations/connecting-google-drive/google-drive-connection-panel.messages";

import { useConnectedService } from "./use-connected-service";
import {
  signInUrl,
  useServiceConnection,
  type ServiceConnectionPanelProps,
} from "./use-service-connection";
import { useSignInWindow } from "./use-sign-in-window";
import { WorkspaceGoogleDriveFolderManagement } from "./workspace-google-drive-folder-management";

export function WorkspaceGoogleDriveConnectionPanel(props: ServiceConnectionPanelProps) {
  const { organizationSlug, disabled } = props;
  const intl = useIntl();
  const { panel, client, refresh } = useServiceConnection({
    ...props,
    provider: GOOGLE_DRIVE_PIPES_SLUG,
    disconnectFailed: intl.formatMessage(messages.disconnectFailed),
  });
  const service = useConnectedService(GOOGLE_DRIVE_PIPES_SLUG, panel.connection.isConnected);
  const signIn = useSignInWindow(GOOGLE_DRIVE_PIPES_SLUG, async () => {
    await refresh();
    panel.onExpandedChange(true);
  });

  return (
    <GoogleDriveConnectionPanel
      {...panel}
      service={service}
      folders={
        <WorkspaceGoogleDriveFolderManagement
          organizationSlug={organizationSlug}
          disabled={disabled}
        />
      }
      onConnect={() =>
        signIn(() =>
          signInUrl(
            client,
            organizationSlug,
            GOOGLE_DRIVE_PIPES_SLUG,
            intl.formatMessage(messages.authorizeUrlFailedToast),
          ),
        )
      }
    />
  );
}
