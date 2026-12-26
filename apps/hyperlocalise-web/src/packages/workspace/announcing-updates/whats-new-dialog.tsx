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
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import type { ReactElement } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Box } from "@/components/ui/layout/box";

import {
  announcingUpdatesMessages as messages,
  audienceMessages,
} from "./announcing-updates.messages";
import type { ShownUpdate, UpdateAudience } from "./product-update";
import { WhatsNewList, type UpdateLinkRenderer } from "./whats-new-list";

/** The same list in a dialog, where a menu opens it instead of a button in the bottom bar. */
export function WhatsNewDialog({
  open,
  onOpenChange,
  audience,
  updates,
  releaseNotesLink,
  renderLink,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  audience: UpdateAudience;
  updates: readonly ShownUpdate[];
  /** The link to every release note, without its text. */
  releaseNotesLink: ReactElement;
  renderLink: UpdateLinkRenderer;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Only something to read, with a link below it. */}
      {/* oxlint-disable-next-line hyperlocalise/dialog-shape */}
      <DialogContent size="lg" scroll="body" padding="0" spacing="0" closeCorner="snug">
        <DialogHeader inset="compact" divider>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...audienceMessages[audience]} />
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {/* Lines the rows up with the title. */}
          <Box paddingX="0.5u">
            <WhatsNewList
              updates={updates}
              renderLink={renderLink}
              onOpenUpdate={() => onOpenChange(false)}
            />
          </Box>
        </DialogBody>
        <DialogFooter inset="compact" divider layout="row" align="spaceBetween">
          <Button variant="quiet" size="compact" flushStart render={releaseNotesLink}>
            <ArrowSquareOutIcon data-icon="inline-start" />
            <FormattedMessage {...messages.allReleaseNotes} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
