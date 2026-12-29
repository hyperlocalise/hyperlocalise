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
import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { PageShell } from "@/components/ui/page-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { automationPageSkeletonMessages as messages } from "./automation-page-skeleton.messages";

/** How many rows the parts of an automation usually have: when it runs, what it does, its tools. */
const SECTION_ROWS = [1, 2, 3];

/** The page of an automation while it loads: its name and buttons, and its settings. */
export function AutomationPageSkeleton() {
  return (
    <PageShell aria-busy="true">
      <VisuallyHidden tagName="div" role="status">
        <FormattedMessage {...messages.loading} />
      </VisuallyHidden>
      <Row spacing="2u" alignX="spaceBetween" alignY="center">
        <Skeleton shape="round" height={6} width={64} maxWidth="1/2" />
        <Row spacing="1u" width="auto">
          <Skeleton shape="control" height={9} width={24} fixed />
          <Skeleton shape="control" size={9} fixed />
        </Row>
      </Row>
      <Rows spacing="4u">
        {SECTION_ROWS.map((rows) => (
          <Rows key={rows} spacing="1.5u">
            <Skeleton shape="round" height={4} width={28} />
            <Box background="surface" borderRadius="panel">
              <LoadingRows
                label={null}
                rows={rows}
                density="two-lines"
                icon
                value
                frame="outline"
              />
            </Box>
          </Rows>
        ))}
      </Rows>
    </PageShell>
  );
}
