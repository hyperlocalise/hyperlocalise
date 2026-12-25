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
import { ArrowsClockwiseIcon, ShieldCheckIcon } from "@phosphor-icons/react";

import type { ShownUpdate } from "./product-update";

const words = (defaultMessage: string) => ({ id: defaultMessage, defaultMessage });

/** Two months of updates, two of them not seen yet. */
export const shownUpdatesFixture: readonly ShownUpdate[] = [
  {
    id: "sync-services",
    publishedAt: "2026-12-26",
    icon: ArrowsClockwiseIcon,
    tone: "category-1",
    title: words("Sync your help center, CMS and marketing emails"),
    text: words("Bring in content from Zendesk, Notion and more, and send translations back."),
    href: "/org/acme/projects/website/sync",
    action: words("Open Sync"),
    unread: true,
  },
  {
    id: "deliver-after-reviews",
    publishedAt: "2026-12-26",
    icon: ShieldCheckIcon,
    tone: "category-2",
    title: words("Deliver only after reviews"),
    text: words("Hold a translation back until one or two people have approved it."),
    href: "/org/acme/projects/website/settings",
    action: words("Open project settings"),
    unread: true,
  },
  {
    id: "vendor-teams",
    publishedAt: "2026-11-20",
    icon: ShieldCheckIcon,
    tone: "category-5",
    title: words("Vendor teams"),
    text: words("People from an agency see only the tasks you give them."),
    href: "/org/acme/settings/teams",
    action: words("Open Teams"),
    unread: false,
  },
];
