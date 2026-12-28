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
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

/** A quiet link in a query's side panel, with an arrow when it opens in a new tab. */
export function IssuePanelLink({
  href,
  newTab,
  children,
}: {
  href: string;
  newTab: boolean;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="inline-flex items-center gap-1 hover:text-foreground hover:underline"
    >
      {children}
      {newTab ? <ArrowSquareOutIcon aria-hidden className="size-icon rtl:-scale-x-100" /> : null}
    </a>
  );
}
