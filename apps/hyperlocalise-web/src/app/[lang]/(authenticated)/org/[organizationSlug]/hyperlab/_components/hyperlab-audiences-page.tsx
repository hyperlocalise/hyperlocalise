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
import { useIntl } from "react-intl";

import { HyperlabWorkspaceProvider } from "../store/hyperlab-workspace-context";
import { hyperlabMessages as messages } from "./hyperlab.messages";
import { HyperlabAudienceLibrary } from "./hyperlab-library";
import { HyperlabPageShell } from "./hyperlab-page-shell";

export function HyperlabAudiencesPage(props: { organizationSlug: string; canWrite: boolean }) {
  const intl = useIntl();
  return (
    <HyperlabWorkspaceProvider>
      <HyperlabPageShell
        testId="page-hyperlab-audiences"
        title={intl.formatMessage(messages.audiencesTitle)}
      >
        <HyperlabAudienceLibrary {...props} />
      </HyperlabPageShell>
    </HyperlabWorkspaceProvider>
  );
}
