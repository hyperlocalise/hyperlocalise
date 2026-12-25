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
import { GlobeIcon } from "@phosphor-icons/react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";

/** Stands in for a page, a list or a table of a domain that has nothing to show, and says why. */
export function DomainResearchEmpty({
  firstUse = false,
  isPage = false,
  size,
  title,
  description,
  action,
}: {
  /** Nothing was added yet, as opposed to a setup problem or a result with no rows. */
  firstUse?: boolean;
  /** Stands in for the whole page, so its title is the title of the page. */
  isPage?: boolean;
  /** `compact` stands in for a table under figures and headings that are already large. */
  size?: "default" | "compact";
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Empty frame="dashed" size={size}>
      <EmptyHeader>
        {firstUse ? (
          <EmptyScene scene="globe" />
        ) : (
          <EmptyMedia variant="icon">
            <GlobeIcon />
          </EmptyMedia>
        )}
        <EmptyTitle
          tagName={isPage ? "h1" : undefined}
          typographyRole={isPage ? "page-title" : undefined}
        >
          {title}
        </EmptyTitle>
        {description ? <EmptyDescription>{description}</EmptyDescription> : null}
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  );
}
