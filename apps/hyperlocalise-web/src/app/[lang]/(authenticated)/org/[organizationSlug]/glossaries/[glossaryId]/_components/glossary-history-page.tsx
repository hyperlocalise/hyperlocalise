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
import { Box } from "@/components/ui/layout/box";
import { PageHeader } from "@/components/ui/page-header";
import { FormattedMessage } from "react-intl";

import { WorkspaceGlossaryActivityFeed } from "./workspace-glossary-activity-feed";
import { glossaryHistoryPageMessages as messages } from "./glossary-history-page.messages";

/**
 * The activity feed on a page of its own. Glossary pages show it as their Activity tab; this
 * address also works for managers after the glossary is deleted.
 */
export function GlossaryHistoryPage({
  organizationSlug,
  glossaryId,
}: {
  organizationSlug: string;
  glossaryId: string;
}) {
  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="page"
      display="flex"
      flexDirection="column"
      spacing="3u"
    >
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.title} />}
        description={<FormattedMessage {...messages.description} />}
      />
      <WorkspaceGlossaryActivityFeed organizationSlug={organizationSlug} glossaryId={glossaryId} />
    </Box>
  );
}
