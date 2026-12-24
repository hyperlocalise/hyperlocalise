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
import { type ReactNode, useId } from "react";

import { Box } from "./layout/box";
import { Column } from "./layout/column";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { Text, Title } from "./typography";

const LEVELS = {
  page: {
    contentSpacing: "2u",
    role: undefined,
    tagName: "section",
    titleSpacing: "0.5u",
    titleTagName: "h2",
    typographyRole: "section-title",
  },
  group: {
    contentSpacing: "1u",
    // A page with many groups would otherwise fill the list of landmarks.
    role: "group",
    tagName: "div",
    titleSpacing: "0.25u",
    titleTagName: "h3",
    typographyRole: "group-title",
  },
} as const;

export type SectionLevel = keyof typeof LEVELS;

export type SectionProps = {
  title: ReactNode;
  description?: ReactNode;
  /** What people can do with the whole section, or a badge that says what state it is in. */
  actions?: ReactNode;
  /** `page` for a part of a page, `group` for a part of a section or form. */
  level?: SectionLevel;
  children?: ReactNode;
};

/**
 * Part of a page or form, with its title. It sets the size of the title and the space around it, so
 * features only choose the `level`. For a framed group, use `Card`.
 */
export function Section({ title, description, actions, level = "page", children }: SectionProps) {
  const titleId = useId();
  const { contentSpacing, role, tagName, titleSpacing, titleTagName, typographyRole } =
    LEVELS[level];

  return (
    <Rows tagName={tagName} role={role} aria-labelledby={titleId} spacing={contentSpacing}>
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="start"
        wrap="wrap"
        constrainChildren={false}
        collapseBelow="small"
      >
        {/* Actions too wide to sit beside this much title go below it. */}
        <Column width="fluid" minWidth="16rem">
          <Rows spacing={titleSpacing}>
            <Title
              id={titleId}
              tagName={titleTagName}
              typographyRole={typographyRole}
              breakBehavior="word"
            >
              {title}
            </Title>
            {description ? (
              <Text size="small" tone="subtle" wrapStyle="pretty">
                {description}
              </Text>
            ) : null}
          </Rows>
        </Column>
        {actions ? (
          <Box display="flex" flexWrap="wrap" alignY="center" spacing="1u">
            {actions}
          </Box>
        ) : null}
      </Row>
      {children}
    </Rows>
  );
}
