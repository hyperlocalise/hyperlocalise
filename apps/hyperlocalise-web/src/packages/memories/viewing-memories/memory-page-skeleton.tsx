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
import { LoadingRows, LoadingValue } from "@/components/ui/loading-shapes";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";

import { memoryPageSkeletonMessages as messages } from "./memory-page-skeleton.messages";

/** The page of a translation memory while it loads: its header, and its entries. */
export function MemoryPageSkeleton() {
  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="page"
      display="flex"
      flexDirection="column"
      spacing="3u"
      aria-busy="true"
    >
      <PageHeader
        titleVisibility="visible"
        title={<LoadingValue label={<FormattedMessage {...messages.loading} />} width="lg" />}
        meta={<Skeleton shape="round" height={3} width={56} />}
        actions={<Skeleton shape="control" height={8} width={28} />}
      />
      <Box tagName="section" display="grid" spacing="2u">
        <Box display="grid" spacing="1u">
          <Skeleton shape="round" height={4} width={24} />
          <Skeleton shape="round" height={3} width={20} />
        </Box>
        <Row spacing="1u" alignX="spaceBetween" alignY="center">
          <Skeleton shape="control" height={8} width={64} maxWidth="1/2" />
          <Skeleton shape="control" height={8} width={24} fixed />
        </Row>
        <LoadingRows
          label={<FormattedMessage {...messages.loadingEntries} />}
          rows={10}
          value
          frame="outline"
        />
      </Box>
    </Box>
  );
}
