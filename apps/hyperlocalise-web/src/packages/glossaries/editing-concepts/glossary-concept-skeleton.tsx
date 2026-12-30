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
import { Grid } from "@/components/ui/layout/grid";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";

/** The page of a concept while it loads. */
export function GlossaryConceptSkeleton() {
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
      <Skeleton height={8} width={64} maxWidth="full" />
      <Columns spacing="4u" collapseBelow="large">
        <Column width="fluid">
          <Rows spacing="2u">
            <Row spacing="1.5u" alignX="spaceBetween" alignY="center" width="auto">
              <Skeleton height={9} width="full" />
              <Skeleton height={9} width={28} />
            </Row>
            {Array.from({ length: 2 }).map((_, index) => (
              <Box key={index} overflow="hidden" borderRadius="medium" border="standard">
                <Box
                  display="flex"
                  alignY="center"
                  alignX="spaceBetween"
                  border="bottom"
                  paddingX="1.5u"
                  paddingY="1.5u"
                >
                  <Skeleton height={4} width={32} />
                  <Skeleton height={7} width={20} />
                </Box>
                <Box display="grid" spacing="1.5u" padding="1.5u">
                  {Array.from({ length: 2 }).map((__, rowIndex) => (
                    <Grid key={rowIndex} columns={5} spacing="1.5u">
                      <Skeleton height={7} width="full" />
                      <Skeleton height={7} width="full" />
                      <Skeleton height={7} width="full" />
                      <Skeleton height={7} width="full" />
                      <TermStatusSkeleton />
                    </Grid>
                  ))}
                </Box>
              </Box>
            ))}
          </Rows>
        </Column>
        <Column width="19rem">
          <Rows spacing="2u">
            <Skeleton height={4} width={20} />
            <Skeleton height={9} width="full" />
            <Skeleton height={4} width={24} />
            <Skeleton height={28} width="full" />
            <Skeleton height={4} width={28} />
            <Skeleton height={24} width="full" />
          </Rows>
        </Column>
      </Columns>
    </Box>
  );
}

function TermStatusSkeleton() {
  return (
    <span
      className="inline-flex h-7 w-full items-center gap-1.5 rounded-md border border-border-faint bg-muted-faint px-2"
      aria-hidden="true"
    >
      <Skeleton shape="round" size={3} />
      <Skeleton height={2.5} width={20} />
    </span>
  );
}
