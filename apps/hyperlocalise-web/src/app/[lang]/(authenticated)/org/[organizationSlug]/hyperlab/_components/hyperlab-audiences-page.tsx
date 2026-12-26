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

import { HyperlabPageShell } from "@/packages/hyperlab/showing-pages/page-shell";
import { audiencePageMessages } from "@/packages/hyperlab/building-audiences/audience-page.messages";

import { HyperlabAudienceLibrary } from "./hyperlab-library";

export function HyperlabAudiencesPage(props: { organizationSlug: string; canWrite: boolean }) {
  const intl = useIntl();
  return (
    <HyperlabPageShell
      testId="page-hyperlab-audiences"
      title={intl.formatMessage(audiencePageMessages.audiencesTitle)}
    >
      <HyperlabAudienceLibrary {...props} />
    </HyperlabPageShell>
  );
}
