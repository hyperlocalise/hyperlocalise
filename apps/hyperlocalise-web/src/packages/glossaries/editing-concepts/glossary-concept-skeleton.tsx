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
import { Row } from "@/components/ui/layout/row";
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
      <Skeleton shape="round" height={4} width={32} />
      <Box
        tagName="section"
        display="grid"
        spacing="3u"
        borderRadius="medium"
        border="standard"
        padding="2u"
      >
        <Box display="grid" spacing="1u">
          <Skeleton height={8} width={64} maxWidth="full" />
          <Skeleton height={4} width={40} />
        </Box>
        <div className="grid min-h-[36rem] gap-5 lg:grid-cols-[minmax(13rem,0.6fr)_minmax(0,1.8fr)]">
          <div className="grid content-start gap-4 border-b border-border pb-5 lg:border-e lg:border-b-0 lg:pe-5 lg:pb-0">
            <Skeleton height={4} width={24} />
            <Skeleton height={9} width="full" />
            <Skeleton height={4} width={20} />
            <Skeleton height={9} width="full" />
            <Skeleton height={4} width={24} />
            <Skeleton height={28} width="full" />
            <Skeleton height={4} width={28} />
            <Skeleton height={24} width="full" />
          </div>
          <div className="grid content-start gap-4">
            <Row spacing="1.5u" alignX="spaceBetween" alignY="center" width="auto">
              <Skeleton height={9} width="full" maxWidth={96} />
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
          </div>
        </div>
        <Box display="flex" alignX="spaceBetween" border="top" paddingTop="2u">
          <Skeleton height={9} width={28} />
          <Row spacing="1u" width="auto">
            <Skeleton height={9} width={20} />
            <Skeleton height={9} width={20} />
          </Row>
        </Box>
      </Box>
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
