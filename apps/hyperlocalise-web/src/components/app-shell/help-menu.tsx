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
import { CaretUpIcon, HeadsetIcon, QuestionIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusDot } from "@/components/ui/status-dot";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { SUPPORT_EMAIL } from "@/lib/support-contact";
import { announcingUpdatesMessages } from "@/packages/workspace/announcing-updates/announcing-updates.messages";

import { helpMenuMessages as messages } from "./help-menu.messages";
import { useRememberOpenedPages, useWhatsNew } from "./whats-new/use-whats-new";
import { WhatsNewItem, WorkspaceWhatsNewDialog } from "./whats-new/workspace-whats-new";

/** What's new and support, as items for a menu. */
export function HelpMenuItems({
  organizationSlug,
  onOpenWhatsNew,
}: {
  organizationSlug: string;
  onOpenWhatsNew: () => void;
}) {
  return (
    <>
      <WhatsNewItem organizationSlug={organizationSlug} onOpen={onOpenWhatsNew} />
      <DropdownMenuItem render={<a href={`mailto:${SUPPORT_EMAIL}`} />}>
        <HeadsetIcon className="size-4" />
        <FormattedMessage {...messages.emailSupport} />
      </DropdownMenuItem>
    </>
  );
}

/** Help in the bottom bar. On phones its items are in the account menu. */
export function HelpMenu({ organizationSlug }: { organizationSlug: string }) {
  const { hasUnread } = useWhatsNew(organizationSlug);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  useRememberOpenedPages();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="quiet" size="compact">
              <QuestionIcon data-icon="inline-start" />
              <FormattedMessage {...messages.help} />
              {hasUnread ? (
                <>
                  <StatusDot tone="primary" />{" "}
                  <VisuallyHidden>
                    <FormattedMessage {...announcingUpdatesMessages.hasUnread} />
                  </VisuallyHidden>
                </>
              ) : null}
              <CaretUpIcon aria-hidden className="size-3" />
            </Button>
          }
        />
        <DropdownMenuContent side="top" align="end">
          <HelpMenuItems
            organizationSlug={organizationSlug}
            onOpenWhatsNew={() => setWhatsNewOpen(true)}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      <WorkspaceWhatsNewDialog
        organizationSlug={organizationSlug}
        open={whatsNewOpen}
        onOpenChange={setWhatsNewOpen}
      />
    </>
  );
}
