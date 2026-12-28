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
"use client";

import type { ReactNode } from "react";
import { type MessageDescriptor, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Title, TypographyP } from "@/components/ui/typography";

/** A titled part of the overview. */
export function DetailSection({
  title,
  description,
  children,
}: {
  title: MessageDescriptor;
  description?: ReactNode;
  children: ReactNode;
}) {
  const intl = useIntl();
  const titleText = intl.formatMessage(title);
  return (
    <Box tagName="section" display="grid" spacing="1.5u" aria-label={titleText}>
      <Box display="grid" spacing="0.5u">
        <Title tagName="h3" typographyRole="group-title">
          {titleText}
        </Title>
        {description ? (
          <TypographyP size="small" tone="subtle">
            {description}
          </TypographyP>
        ) : null}
      </Box>
      {children}
    </Box>
  );
}
