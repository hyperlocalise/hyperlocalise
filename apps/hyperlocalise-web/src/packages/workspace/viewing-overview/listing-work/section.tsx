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
import { useState, type ReactNode } from "react";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";

import type { OverviewLinkRenderer } from "../overview-links";

export function OverviewSectionLabel({ children }: { children: string }) {
  return (
    <TypographyP size="small" weight="medium" tone="subtle" capitalization="uppercase">
      {children}
    </TypographyP>
  );
}

export function OverviewSectionHeader({
  label,
  href,
  hrefLabel,
  renderLink,
}: {
  label: string;
  href: string;
  hrefLabel: string;
  renderLink: OverviewLinkRenderer;
}) {
  return (
    <Row spacing="1.5u" alignX="spaceBetween" alignY="center">
      <OverviewSectionLabel>{label}</OverviewSectionLabel>
      {renderLink({
        href,
        className: "text-sm font-medium text-foreground hover:underline",
        children: hrefLabel,
      })}
    </Row>
  );
}

export function OverviewFeed({
  isLoading,
  isError,
  isEmpty,
  emptyMessage,
  errorMessage,
  loadingLabel,
  children,
}: {
  isLoading?: boolean;
  isError?: boolean;
  isEmpty?: boolean;
  emptyMessage: string;
  errorMessage: string;
  loadingLabel: string;
  children: ReactNode;
}) {
  // Fade in only when content replaces a skeleton, not when cached data renders straight away.
  const [revealOnLoad] = useState(Boolean(isLoading));
  const entrance = revealOnLoad ? "fade" : undefined;

  if (isLoading) {
    return (
      <Rows role="status" spacing="1.5u" aria-busy="true" aria-label={loadingLabel}>
        <Skeleton height={14} width="full" />
        <Skeleton height={14} width="full" />
        <Skeleton height={14} width="full" />
      </Rows>
    );
  }

  if (isError || isEmpty) {
    return (
      <Box entrance={entrance} border="standard" borderRadius="panel" paddingX="2u" paddingY="2u">
        <TypographyP size="small" tone="subtle">
          {isError ? errorMessage : emptyMessage}
        </TypographyP>
      </Box>
    );
  }

  return (
    <Box entrance={entrance}>
      <Rows spacing="1.5u">{children}</Rows>
    </Box>
  );
}
