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
import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadingValue } from "@/components/ui/loading-shapes";
import { Title, TypographyP } from "@/components/ui/typography";

import { projectFilesHeaderMessages as messages } from "./project-files-header.messages";

/** The title above a project's files, how many there are, and what changes the list. */
export function ProjectFilesHeader({
  status = "loaded",
  count,
  hasMore = false,
  mark,
  actions,
}: {
  status?: "loading" | "failed" | "loaded";
  count: number;
  /** The project has more files than `count`, which are not loaded yet. */
  hasMore?: boolean;
  /** Says what was just done to the list, beside its title. */
  mark?: ReactNode;
  /** Menus for the language and the branch, for example. */
  actions?: ReactNode;
}) {
  return (
    <Box
      tagName="header"
      display="flex"
      flexSize="fixed"
      alignY="center"
      alignX="spaceBetween"
      spacing="1.5u"
      border="bottom"
      paddingX="2u"
      paddingY="1u"
    >
      <Rows spacing="0.25u" minWidth="0">
        <Row spacing="1u" spacingY="0" alignY="center" wrap="wrap" constrainChildren={false}>
          <Title tagName="h2" typographyRole="group-title">
            <FormattedMessage {...messages.projectFilesTitle} />
          </Title>
          {mark}
        </Row>
        <TypographyP size="small" tone="subtle">
          {status === "loading" ? (
            <LoadingValue label={<FormattedMessage {...messages.loading} />} width="sm" />
          ) : status === "failed" ? (
            <FormattedMessage {...messages.couldNotLoad} />
          ) : (
            <FormattedMessage
              {...(hasMore ? messages.fileCountMore : messages.fileCount)}
              values={{ count }}
            />
          )}
        </TypographyP>
      </Rows>
      {actions ? (
        <Box
          display="flex"
          flexSize="fixed"
          flexWrap="wrap"
          alignY="center"
          alignX="end"
          spacing="1u"
        >
          {actions}
        </Box>
      ) : null}
    </Box>
  );
}
