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
import type { RenderInboxItemLink } from "./inbox-selection";

/** Stands in for the app's link: it tells the list, and stays on the page. */
export const renderInboxItemLink: RenderInboxItemLink = (
  item,
  { onNavigate, children, ...props },
) => (
  <a
    {...props}
    href={`/inbox/${item.kind}/${item.id}`}
    onClick={(event) => {
      event.preventDefault();
      onNavigate();
    }}
  >
    {children}
  </a>
);
