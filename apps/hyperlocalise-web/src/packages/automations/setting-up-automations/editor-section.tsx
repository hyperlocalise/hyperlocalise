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
import type { ReactNode } from "react";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Title } from "@/components/ui/typography";
import { OptionalMark } from "@/components/ui/optional-mark";
import { UnsavedMark } from "@/components/ui/unsaved-mark";

/** A part of the automation, under its title. */
export function EditorSection({
  title,
  titleAside,
  titleEnd,
  optional = false,
  unsaved = false,
  children,
}: {
  title: string;
  /** Shown after the title, wrapping onto further lines when it is long. */
  titleAside?: ReactNode;
  /** Kept at the right end of the title's own line, whatever wraps beside it. */
  titleEnd?: ReactNode;
  /** Says "Optional" after the title, when the section can stay empty. */
  optional?: boolean;
  /** Says "Not saved" after the title, once something in the section was changed. */
  unsaved?: boolean;
  children: ReactNode;
}) {
  return (
    <Rows tagName="section" spacing="1u">
      {titleAside === undefined && titleEnd === undefined ? (
        <Row spacing="1u" alignY="center" constrainChildren={false}>
          <Box paddingX="1u">
            <Title tagName="h2" typographyRole="label-title" tone="subtle">
              {title}
            </Title>
          </Box>
          {optional ? <OptionalMark /> : null}
          {unsaved ? <UnsavedMark /> : null}
        </Row>
      ) : (
        <Box display="flex" alignY="start" spacing="1.5u" paddingX="1u">
          {/* As tall as a suggestion chip, so the content below stays put when one appears. */}
          <Box
            display="flex"
            flexSize="grow"
            minWidth="0"
            minHeight="control"
            flexWrap="wrap"
            alignY="center"
            spacing="1u"
          >
            <Title tagName="h2" typographyRole="label-title" tone="subtle">
              {title}
            </Title>
            {optional ? <OptionalMark /> : null}
            {unsaved ? <UnsavedMark /> : null}
            {titleAside}
          </Box>
          {titleEnd ? (
            <Box display="flex" flexSize="fixed" minHeight="control" alignY="center">
              {titleEnd}
            </Box>
          ) : null}
        </Box>
      )}
      {children}
    </Rows>
  );
}
