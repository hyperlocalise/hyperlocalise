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

import { useKeptHeight } from "../kept-room";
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
  id,
  isLoading,
  isError,
  isEmpty,
  emptyMessage,
  errorMessage,
  loadingLabel,
  children,
}: {
  /** Names the feed of this workspace, to keep its height for the next visit. */
  id: string;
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

  const { lastHeight, measure } = useKeptHeight(id, Boolean(isLoading));

  if (isLoading) {
    return (
      // oxlint-disable-next-line hyperlocalise/no-raw-html -- a measured height, which Box has no size for
      <div className="overflow-hidden" style={{ height: lastHeight || undefined }}>
        <Rows role="status" spacing="1.5u" aria-busy="true" aria-label={loadingLabel}>
          <Skeleton height={14} width="full" />
          <Skeleton height={14} width="full" />
          <Skeleton height={14} width="full" />
        </Rows>
      </div>
    );
  }

  if (isError || isEmpty) {
    return (
      // oxlint-disable-next-line hyperlocalise/no-raw-html -- measured by its ref
      <div ref={isError ? undefined : measure}>
        <Box entrance={entrance} border="standard" borderRadius="panel" paddingX="2u" paddingY="2u">
          <TypographyP size="small" tone="subtle">
            {isError ? errorMessage : emptyMessage}
          </TypographyP>
        </Box>
      </div>
    );
  }

  return (
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- measured by its ref
    <div ref={measure}>
      <Box entrance={entrance}>
        <Rows spacing="1.5u">{children}</Rows>
      </Box>
    </div>
  );
}
