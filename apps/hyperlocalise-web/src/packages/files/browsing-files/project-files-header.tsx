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
import type { ReactNode } from "react";
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadingValue } from "@/components/ui/loading-shapes";
import { Meter } from "@/components/ui/meter";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusMark, type StatusKind } from "@/components/ui/status-badge";
import { Text, Title } from "@/components/ui/typography";

import { projectFilesHeaderMessages as messages } from "./project-files-header.messages";
import type { FilesWork } from "./files-work";

/** How many files a project has and how much of them is done, above the list. */
export function ProjectFilesHeader({
  isLoading = false,
  count,
  hasMore = false,
  mark,
  work,
}: {
  isLoading?: boolean;
  count: number;
  /** The project has more files than `count`, which are not loaded yet. */
  hasMore?: boolean;
  /** Says what was just done to the list, beside its title. */
  mark?: ReactNode;
  /** The strings of all files. Null when there is nothing to count, "loading" until it is known. */
  work: FilesWork | "loading" | null;
}) {
  const isWorkLoading = work === "loading";
  const known = isWorkLoading ? null : work;
  return (
    <Rows spacing="1u" tagName="header">
      <Row spacing="2u" spacingY="1u" alignY="center" alignX="spaceBetween" collapseBelow="small">
        <Row spacing="1u" alignY="center" width="auto">
          <Title tagName="h2" typographyRole="group-title">
            {isLoading ? (
              <LoadingValue label={<FormattedMessage {...messages.loading} />} width="sm" />
            ) : (
              <FormattedMessage
                {...(hasMore ? messages.fileCountMore : messages.fileCount)}
                values={{ count }}
              />
            )}
          </Title>
          {mark}
        </Row>
        {work ? (
          <Box flexSize="fixed">
            <Grid columns={{ base: 3, small: ["auto", "auto", "auto"] }} spacing="2u">
              <Count
                status={known && known.left === known.total ? "queued" : "running"}
                message={messages.left}
                count={known?.left}
              />
              <Count status="waiting" message={messages.toReview} count={known?.toReview} />
              <Count status="done" message={messages.approved} count={known?.approved} />
            </Grid>
          </Box>
        ) : null}
      </Row>
      {work ? (
        // The counts above say the same, so screen readers skip the bar.
        <Meter
          size="large"
          max={known?.total ?? 1}
          segments={[
            { value: known?.approved ?? 0, tone: "positive" },
            { value: known?.toReview ?? 0, tone: "warning" },
          ]}
        />
      ) : null}
    </Rows>
  );
}

/**
 * A number and what it counts. On a phone they are two lines each, so three of them fit however long
 * the numbers get. Without a number yet, its place is kept.
 */
function Count({
  status,
  message,
  count,
}: {
  status: StatusKind;
  message: MessageDescriptor;
  count: number | undefined;
}) {
  return (
    <Row tagName="span" spacing="0.5u" alignY="start" width="auto">
      <Row tagName="span" spacing="0" alignY="center" width="auto">
        <StatusMark status={status} size="small" />
        {/* As high as the first line beside it, so the mark is in its middle. */}
        <Text tagName="span" size="small">
          {"\u200b"}
        </Text>
      </Row>
      <Row tagName="span" spacing="0.5u" spacingY="0" width="auto" collapseBelow="small">
        <FormattedMessage
          {...message}
          values={{
            count: count ?? 0,
            n: (number) => (
              <Row key="number" tagName="span" spacing="0" alignY="center" width="auto">
                <Text tagName="span" size="small" weight="medium" numeric="tabular">
                  {/* An empty line is as high as a number. */}
                  {count === undefined ? "\u200b" : number}
                </Text>
                {count === undefined ? <Skeleton shape="round" height={3} width={8} fixed /> : null}
              </Row>
            ),
            l: (label) => (
              <Text key="label" tagName="span" size="small">
                {label}
              </Text>
            ),
          }}
        />
      </Row>
    </Row>
  );
}
