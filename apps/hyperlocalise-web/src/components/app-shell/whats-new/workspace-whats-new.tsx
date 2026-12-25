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
import { MegaphoneIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, type ReactElement } from "react";
import { FormattedMessage } from "react-intl";

import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { StatusDot } from "@/components/ui/status-dot";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { announcingUpdatesMessages as messages } from "@/packages/workspace/announcing-updates/announcing-updates.messages";
import type { UpdateLinkRenderer } from "@/packages/workspace/announcing-updates/whats-new-list";
import { WhatsNewDialog } from "@/packages/workspace/announcing-updates/whats-new-dialog";
import { WhatsNewPopover } from "@/packages/workspace/announcing-updates/whats-new-popover";
import { HYPERLOCALISE_DOCS_ORIGIN } from "@/packages/workspace/connecting-agents/developer-resource-urls";

import { useRememberOpenedPages, useWhatsNew } from "./use-whats-new";

const releaseNotesLink: ReactElement = (
  <a
    href={`${HYPERLOCALISE_DOCS_ORIGIN}/platform/release-notes`}
    target="_blank"
    rel="noopener noreferrer"
  />
);

const renderLink: UpdateLinkRenderer = ({ children, ...link }) => <Link {...link}>{children}</Link>;

/** What's new in the bottom bar. */
export function WorkspaceWhatsNew({ organizationSlug }: { organizationSlug: string }) {
  const { audience, updates, hasUnread, markSeen } = useWhatsNew(organizationSlug);
  useRememberOpenedPages();

  return (
    <WhatsNewPopover
      audience={audience}
      updates={updates}
      hasUnread={hasUnread}
      releaseNotesLink={releaseNotesLink}
      renderLink={renderLink}
      onOpen={markSeen}
    />
  );
}

/** What's new in a vendor's account menu, since vendors have no bottom bar. */
export function VendorWhatsNewItem({
  organizationSlug,
  onOpen,
}: {
  organizationSlug: string;
  onOpen: () => void;
}) {
  const { hasUnread } = useWhatsNew(organizationSlug);

  return (
    <DropdownMenuItem onClick={onOpen}>
      <MegaphoneIcon className="size-4" />
      <FormattedMessage {...messages.title} />
      {hasUnread ? (
        <>
          <StatusDot tone="primary" />
          <VisuallyHidden>
            <FormattedMessage {...messages.hasUnread} />
          </VisuallyHidden>
        </>
      ) : null}
    </DropdownMenuItem>
  );
}

/** The list that the item in a vendor's account menu opens. */
export function VendorWhatsNewDialog({
  organizationSlug,
  open,
  onOpenChange,
}: {
  organizationSlug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { audience, updates, markSeen } = useWhatsNew(organizationSlug);

  useEffect(() => {
    if (open) markSeen();
    // Opening the list is what marks it as seen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <WhatsNewDialog
      open={open}
      onOpenChange={onOpenChange}
      audience={audience}
      updates={updates}
      releaseNotesLink={releaseNotesLink}
      renderLink={renderLink}
    />
  );
}
