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
import { Grid } from "@/components/ui/layout/grid";
import { useIntl } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";

import { jobDetailSkeletonMessages as messages } from "./job-detail-skeleton.messages";

function PropertyRowSkeleton() {
  return (
    <Box paddingY="1u">
      <Grid columns={["7.5rem", "fill"]} spacing="1.5u" alignY="start">
        <Skeleton height={5} width={20} />
        <Skeleton height={5} width="full" maxWidth={40} />
      </Grid>
    </Box>
  );
}

/** The job page while its job loads. */
export function JobDetailSkeleton() {
  const intl = useIntl();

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
      aria-label={intl.formatMessage(messages.loadingJobAriaLabel)}
    >
      <Row spacing="2u" alignY="start" alignX="spaceBetween" collapseBelow="small">
        <Rows spacing="2u" minWidth="0">
          <Skeleton height={4} width={14} />
          <Skeleton height={8} width="full" maxWidth={112} />
          <Row spacing="3u" spacingY="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            <Skeleton height={5} width={32} />
            <Skeleton height={5} width={28} />
            <Skeleton height={5} width={36} />
          </Row>
        </Rows>
        <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
          <Skeleton height={8} width={32} />
          <Skeleton height={8} width={24} />
        </Row>
      </Row>

      <Grid columns={{ base: 1, extraLarge: ["fill", "20rem"] }} spacing="3u">
        <Rows spacing="3u" minWidth="0">
          <Box
            tagName="section"
            borderRadius="medium"
            border="standard"
            background="surface"
            padding="2u"
          >
            <Skeleton height={5} width={24} />
            <Box paddingTop="2u">
              <Skeleton height={20} width="full" />
            </Box>
          </Box>
          <Box
            tagName="section"
            borderRadius="medium"
            border="standard"
            background="surface"
            padding="2u"
          >
            <Skeleton height={5} width={28} />
            <Box paddingTop="2u">
              <Skeleton height={10} width="full" />
            </Box>
            <Box paddingTop="1.5u">
              <Skeleton height={48} width="full" />
            </Box>
          </Box>
          <Rows tagName="section" spacing="1.5u">
            <Skeleton height={5} width={24} />
            <Rows spacing="1.5u">
              <Skeleton height={16} width="full" />
              <Skeleton height={16} width="full" />
            </Rows>
          </Rows>
        </Rows>
        <Rows tagName="aside" spacing="3u" minWidth="0">
          <section className="flex flex-col gap-5 rounded-lg border border-border bg-card p-5 xl:sticky xl:top-5">
            <Skeleton height={5} width={24} />
            <Box>
              {Array.from({ length: 5 }).map((_, index) => (
                <PropertyRowSkeleton key={index} />
              ))}
            </Box>
          </section>
        </Rows>
      </Grid>
    </Box>
  );
}
