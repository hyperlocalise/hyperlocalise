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
import { createContext, type ReactNode, useContext, useState } from "react";
import { createPortal } from "react-dom";

import { Row } from "@/components/ui/layout/row";
import { PageHeader } from "@/components/ui/page-header";

import { DomainTile } from "./domain-tile";

/** The place at the end of the title. `null` until it is on the page, `undefined` without a header. */
const DomainHeaderEndContext = createContext<HTMLElement | null | undefined>(undefined);

/** The top of a domain's pages: its name and status, and room for what the page below can do. */
export function DomainPageHeader({
  domainKey,
  badge,
  children,
}: {
  domainKey: string;
  /** Beside the name: a `DomainStatusBadge`. */
  badge?: ReactNode;
  /** The page. What it puts in `DomainHeaderEnd` shows at the end of the title. */
  children?: ReactNode;
}) {
  const [end, setEnd] = useState<HTMLElement | null>(null);
  return (
    <DomainHeaderEndContext value={end}>
      <PageHeader
        titleVisibility="visible"
        title={
          <Row tagName="span" spacing="1u" alignY="center" width="auto">
            <DomainTile domainKey={domainKey} large />
            {domainKey}
          </Row>
        }
        badge={badge}
        controls={<div ref={setEnd} className="contents" />}
      />
      {children}
    </DomainHeaderEndContext>
  );
}

/** Puts something at the end of the domain's title, such as when it was measured. */
export function DomainHeaderEnd({ children }: { children: ReactNode }) {
  const end = useContext(DomainHeaderEndContext);
  if (end === undefined) return children;
  return end ? createPortal(children, end) : null;
}
